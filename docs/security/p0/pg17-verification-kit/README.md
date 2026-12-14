# PostgreSQL 17 Isolated Verification Kit

**LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION**

Because Termux (`aarch64-unknown-linux-android`) provides only `PostgreSQL 18.7`, live PostgreSQL `17.x` parity remains **`BLOCKED` (`COMPAT-PG17`)** until executed in a supported container/Linux/WSL2 environment.

## Prerequisites & Compatibility
- **Docker Engine / Docker Desktop** (`linux/amd64` or `linux/arm64`; base image `postgres:17-bookworm` supports both).
- **Minimum Container Resources:** `2` vCPUs, `2 GB` RAM (`4 GB` recommended if also running `tsc`/`next build`), `1 GB` `/tmp` `tmpfs` for `initdb`.
- **Locked Dependencies:** Mount repo read-only (`:ro`), copy to `/tmp/run`, and use existing `node_modules` or run `npm ci --ignore-scripts` (strictly locked `package-lock.json`, no network needed once image layers are cached).
- **Zero Production Connections:** Container runs with `--network=none` and empty DB/cloud env vars.

## Linux / macOS / WSL2 Execution & Evidence Export
```bash
mkdir -p ./pg17-evidence-out
docker build -f docs/security/p0/pg17-verification-kit/Dockerfile.pg17 -t wastepay-pg17-verify:local .
docker run --rm --network=none --memory=2g --cpus=2 \
  -v "$PWD:/workspace:ro" \
  -v "$PWD/pg17-evidence-out:/out:rw" \
  --tmpfs /tmp:rw,exec,size=1g \
  wastepay-pg17-verify:local \
  bash -c "cp -a /workspace /tmp/run && cd /tmp/run && bash docs/security/p0/pg17-verification-kit/run-pg17-verification.sh /out/pg17-evidence"
# Disposable cleanup (targets ONLY kit image & local output dir when done):
docker image rm -f wastepay-pg17-verify:local
```

## Windows PowerShell Execution
```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\docs\security\p0\pg17-verification-kit\verify-pg17.ps1
```
Exports `pg17-evidence-out\pg17-evidence.json` and `pg17-evidence-out\pg17-evidence.log`, then removes the disposable `wastepay-pg17-verify:local` image.
