# LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
# Windows PowerShell runner for isolated disposable PostgreSQL 17 parity verification.
$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..")).Path
$EvidenceDir = Join-Path $RepoRoot "pg17-evidence-out"
$ImageTag = "wastepay-pg17-verify:local"

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker Desktop (with WSL2 Linux containers) is required on Windows to run PG 17 verification."
}

New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null

Write-Host "=== 1. Building air-gapped PostgreSQL 17 verification image ==="
docker build -f (Join-Path $PSScriptRoot "Dockerfile.pg17") -t $ImageTag $RepoRoot
if ($LASTEXITCODE -ne 0) { throw "Docker build failed." }

Write-Host "=== 2. Running isolated PG 17 verification (--network=none, synthetic data only) ==="
$ContainerCmd = @"
cp -a /workspace /tmp/run && cd /tmp/run &&
npm ci --ignore-scripts >/dev/null 2>&1 || true &&
bash docs/security/p0/pg17-verification-kit/run-pg17-verification.sh /out/pg17-evidence
"@
docker run --rm --network=none --memory=2g --cpus=2 `
  -v "${RepoRoot}:/workspace:ro" `
  -v "${EvidenceDir}:/out:rw" `
  --tmpfs /tmp:rw,exec,size=1g `
  $ImageTag bash -c $ContainerCmd
$RunExit = $LASTEXITCODE

Write-Host "=== 3. Cleaning up disposable container image ==="
docker image rm -f $ImageTag | Out-Null

if ($RunExit -ne 0) { throw "PostgreSQL 17 verification failed (exit $RunExit). Evidence saved under $EvidenceDir" }
Write-Host "PG 17 verification completed. Evidence exported to: $EvidenceDir"
