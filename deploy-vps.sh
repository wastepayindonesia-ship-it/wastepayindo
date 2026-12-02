#!/usr/bin/env bash
set -euo pipefail

VPS_HOST="${VPS_HOST:-103.126.117.220}"
VPS_USER="${VPS_USER:-upsheru}"
VPS_SSH_KEY="${VPS_SSH_KEY:-$HOME/.ssh/biznet_upsheru.pem}"
APP_DIR="/home/${VPS_USER}/wastepay"

if [ ! -f "$VPS_SSH_KEY" ]; then
  echo "❌ SSH key tidak ditemukan di: $VPS_SSH_KEY"
  exit 1
fi

SSH_OPTS=(
  -i "$VPS_SSH_KEY"
  -o StrictHostKeyChecking=accept-new
  -o ServerAliveInterval=15
  -o ServerAliveCountMax=10
)

echo "🚀 Memulai sinkronisasi dan deploy ke VPS Biznet ($VPS_HOST)..."

# 1. Pastikan commit lokal sudah ter-push
git push origin master

# 2. Sinkronisasi file konfigurasi utama
scp "${SSH_OPTS[@]}" Dockerfile .dockerignore docker-compose.yml next.config.ts "$VPS_USER@$VPS_HOST:$APP_DIR/"

# 3. Pull, migrasi pre-boot idempoten, & zero-downtime rebuild di VPS
ssh "${SSH_OPTS[@]}" "$VPS_USER@$VPS_HOST" bash -s <<EOF
set -euo pipefail
cd "$APP_DIR"
git fetch origin master
git reset --hard FETCH_HEAD
mkdir -p public/uploads
chmod 755 public/uploads

docker compose build
docker compose run -T --rm --no-deps wastepay node scripts/deploy-multi-tenant-migrate.mjs
docker compose up -d --no-build

for i in \$(seq 1 20); do
  if curl -fsS http://127.0.0.1:3000/api/health >/dev/null; then
    echo "✅ Healthcheck OK!"
    break
  fi
  if [ "\$i" -eq 20 ]; then
    echo "❌ Healthcheck gagal setelah deploy!"
    docker compose logs --tail=40 wastepay
    exit 1
  fi
  sleep 2
done

docker image prune -f
EOF

echo "✅ Deploy selesai! Cek aplikasi melalui https://upsheru.com dan https://o2whero.com"
