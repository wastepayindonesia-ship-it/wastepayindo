param(
  [switch]$NoPause
)

$ErrorActionPreference = "Stop"

$VpsHost = "103.126.117.220"
$VpsUser = "upsheru"
$SshKey = Join-Path $env:USERPROFILE ".ssh\biznet_upsheru.pem"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$Stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$BackupDir = Join-Path $RepoRoot "backups\$Stamp"

if (-not (Test-Path $SshKey)) {
  throw "SSH key tidak ditemukan: $SshKey"
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  WastePay 1-Click Local Backup ($Stamp)" -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "Target folder : $BackupDir"
Write-Host "Source VPS    : ${VpsUser}@${VpsHost}"
Write-Host ""

$RemoteScript = @'
set -euo pipefail
mkdir -p /home/upsheru/backups
set -a
. /home/upsheru/wastepay/.env
set +a

BACKUP_CONN="${DIRECT_DATABASE_URL:-$DATABASE_URL}"
TARGET_URL=$(echo "$BACKUP_CONN" | sed -E 's/([?&])schema=[^&]*(&|$)/\1/g' | sed -E 's/([?&])pgbouncer=[^&]*(&|$)/\1/g' | sed -E 's/[?&]$//')

echo "[1/2] Dumping PostgreSQL 17 database..."
pg_dump "$TARGET_URL" --schema=public --no-owner --no-privileges --clean --if-exists \
  | zstd -19 -f -o /home/upsheru/backups/wastepay_live_latest.sql.zst.tmp
mv -f /home/upsheru/backups/wastepay_live_latest.sql.zst.tmp /home/upsheru/backups/wastepay_live_latest.sql.zst

echo "[2/2] Archiving .env, Caddyfile, and public/uploads..."
tar -czf /home/upsheru/backups/vps_config_uploads_latest.tar.gz.tmp \
  -C /home/upsheru/wastepay .env public/uploads \
  -C / etc/caddy/Caddyfile
mv -f /home/upsheru/backups/vps_config_uploads_latest.tar.gz.tmp /home/upsheru/backups/vps_config_uploads_latest.tar.gz

ls -lh /home/upsheru/backups/wastepay_live_latest.sql.zst /home/upsheru/backups/vps_config_uploads_latest.tar.gz
'@

$RemoteScriptUnix = $RemoteScript -replace "`r`n", "`n"
$RemoteScriptUnix | ssh -i $SshKey -o StrictHostKeyChecking=accept-new "${VpsUser}@${VpsHost}" "tr -d '\r' | bash -s"
if ($LASTEXITCODE -ne 0) {
  Remove-Item -Path $BackupDir -Recurse -Force -ErrorAction SilentlyContinue
  throw "Gagal membuat backup di VPS (exit code: $LASTEXITCODE)"
}

Write-Host ""
Write-Host "[3/3] Mengunduh file backup ke komputer..." -ForegroundColor Yellow

$DbOut = Join-Path $BackupDir "wastepay_live_$Stamp.sql.zst"
$CfgOut = Join-Path $BackupDir "vps_config_uploads_$Stamp.tar.gz"

scp -i $SshKey -o StrictHostKeyChecking=accept-new "${VpsUser}@${VpsHost}:/home/upsheru/backups/wastepay_live_latest.sql.zst" $DbOut
if ($LASTEXITCODE -ne 0) { throw "Gagal mengunduh backup database." }

scp -i $SshKey -o StrictHostKeyChecking=accept-new "${VpsUser}@${VpsHost}:/home/upsheru/backups/vps_config_uploads_latest.tar.gz" $CfgOut
if ($LASTEXITCODE -ne 0) { throw "Gagal mengunduh arsip konfigurasi/uploads." }

$DbSize = (Get-Item $DbOut).Length
$CfgSize = (Get-Item $CfgOut).Length
if ($DbSize -le 0 -or $CfgSize -le 0) {
  throw "File backup kosong (DB=$DbSize bytes, Cfg=$CfgSize bytes)."
}

Write-Host ""
Write-Host "BACKUP SELESAI!" -ForegroundColor Green
Write-Host "Folder : $BackupDir"
Write-Host "  - $(Split-Path -Leaf $DbOut) ($([math]::Round($DbSize / 1MB, 2)) MB)"
Write-Host "  - $(Split-Path -Leaf $CfgOut) ($CfgSize bytes)"

if (-not $NoPause) {
  Write-Host ""
  Read-Host "Tekan Enter untuk menutup"
}
