# WASTEPAY_PG17_COMPATIBILITY_REPORT.md

**PostgreSQL 17 Production Parity & Reproducible Isolated Verification Package**

---

## 1. Production Target Version & Local Environment Inspection
- **Production Target Version Evidence (Existing Approved Documentation):**
  - `b59f88d:.github/workflows/db-backup.yml:17`: installs `postgresql-client-17` for production backups.
  - `b59f88d:docs/security/p0/cutover/02_READONLY_SECURITY.DRAFT.sql:6`: enforces `server_version_num >= 170000` (`PostgreSQL 17+`).
  - `b59f88d:WASTEPAY_P0_RLS_EXECUTION_REPORT.md:143`: explicitly identifies *"PostgreSQL 18.7 vs produksi 17"*.
- **Local Termux Environment Audit (`aarch64-unknown-linux-android`):**
  - `postgres --version`: `postgres (PostgreSQL) 18.7` (`/data/data/com.termux/files/usr/bin/postgres`).
  - `initdb` and `pg_ctl` are PG 18.7 only; `docker`, `podman`, and `proot-distro` are absent; Termux `apt` provides only PG 18.7.
  - Remote GitHub Actions / VPS execution is prohibited (`Workflow activations: 0`, `Git push: 0`).
- **PostgreSQL 17 Compatibility Status:** **`BLOCKED`** — Static SQL inspection and PostgreSQL `18.7` execution do **not** substitute for live PostgreSQL `17.x` runtime verification.

---

## 2. Reproducible Isolated PostgreSQL 17 Verification Package

Located at [docs/security/p0/pg17-verification-kit/](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/):
1. [Dockerfile.pg17](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/Dockerfile.pg17): `FROM postgres:17-bookworm` + Node.js 22, pre-installs locked Linux Debian dependencies into `/opt/wastepay-deps` during build (`npm ci --ignore-scripts`), and clears all remote/production database environment variables.
2. [run-pg17-verification.sh](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/run-pg17-verification.sh):
   - Verifies `postgres --version` matches `17.` (tested locally on PG 18.7 -> deterministically exits **`3`** refusing substitution).
   - Drops `root` to `postgres` via `gosu` inside container so disposable `initdb`/`pg_ctl` succeeds cleanly, and links `/opt/wastepay-deps/node_modules` so `--network=none` does not depend on Termux/Windows host native binaries.
   - Strips `DATABASE_URL`, `DIRECT_URL`, `DATABASE_RUNTIME_URL`, `DATABASE_MIGRATION_URL`, `DATABASE_IDENTITY_URL`, `DATABASE_ADMIN_URL`, `DATABASE_CORE_URL`, `DATABASE_WORKER_URL`, `VERCEL_TOKEN`, and `SUPABASE_SERVICE_ROLE_KEY`.
   - Executes `managed-application-policy.test.ts`, `p0-full-schema.integration.test.ts`, and `managed-readonly-db-attestation.integration.test.ts` (covering canonical schema init, pre-remediation exploit reproduction, SQL scripts `00`–`06`, `26`+ adversarial scenarios, positive-path role checks, `p0-managed-readonly-v3` receipt validation, `90_CONTAINMENT_ROLLBACK.sql`, and post-rollback fail-closed check) and writes evidence `.log` + `.json`.
3. [docker-compose.pg17.yml](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/docker-compose.pg17.yml) & [verify-pg17.ps1](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/verify-pg17.ps1) & [README.md](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/README.md): air-gapped `--network=none` container execution instructions for Linux/macOS/WSL2 and Windows PowerShell.

---

## 3. PostgreSQL 18.7 vs. PostgreSQL 17 Comparison Matrix

| Verification Step | PostgreSQL 18.7 (Local Disposable Observed) | PostgreSQL 17.x (Production Target Parity) |
|---|---|---|
| Canonical schema initialization (68 `wastepay_data` tables) | **PASS** (`p0-full-schema` + `managed-readonly-db-attestation`) | **BLOCKED** (run `pg17-verification-kit` on PG 17 host/container) |
| Pre-remediation exploit reproduction (`P0-01`..`P0-03`) | **PASS** (leaked rows, `default_transaction_read_only=off` write, `SET ROLE` 42501 reproduced) | **BLOCKED** |
| SQL remediation scripts `00`–`06` (`POSTFLIGHT_OK`) | **PASS** (incl. Phase 7 `pg_default_acl` postflight check) | **BLOCKED** |
| All `26`+ adversarial scenarios + Phase 7 `IND-01`..`IND-10` vectors | **PASS** (`8/8` tests in live PG integration suite) | **BLOCKED** |
| Positive-path role checks (`runtime`, `identity`, `core`, `customer`, `kasir`, `ops`, `driver`) | **PASS** | **BLOCKED** |
| Receipt validation & `managed-readonly-v3` attestation | **PASS** | **BLOCKED** |
| Containment rollback `90_CONTAINMENT_ROLLBACK.sql` | **PASS** (all 9 groups revoked; `0` `tenant_isolation_policy`) | **BLOCKED** |
| Post-rollback fail-closed application pool validation | **PASS** (`createPgPool` rejects `'Restricted database attestation failed'`) | **BLOCKED** |
| `pg_get_expr()` ruleutils formatting across `180` allowlisted policies | **PASS** on PG 18.7 | **BLOCKED** (must be empirically confirmed on PG 17 `ruleutils.c`) |
