# WASTEPAY_PG17_COMPATIBILITY_REPORT.md

**PostgreSQL 17 Production Parity & Reproducible Verification Package**

---

## 1. Production Target Version Evidence & Local Environment Finding
- **Target Deployment Version:** Historical repo engineering references (`b59f88d:.github/workflows/db-backup.yml:17`, `b59f88d:02_READONLY_SECURITY.DRAFT.sql` `server_version_num >= 170000`, `b59f88d:WASTEPAY_P0_RLS_EXECUTION_REPORT.md:143`) establish **PostgreSQL 17** as the hosted production target (versus `PostgreSQL 18.7` locally on Termux).
- **Local Tooling Audit (`aarch64-unknown-linux-android`):**
  - `postgres --version`: `postgres (PostgreSQL) 18.7` (`/data/data/com.termux/files/usr/bin/postgres`).
  - PostgreSQL `17.x` server binaries, `docker`, `podman`, `proot-distro`, and `apt` are absent locally.
  - Remote GitHub Actions / VPS execution is prohibited in Phase 7 (`Workflow activations: 0`, `Git push: 0`).
- **Parity Status:** **`BLOCKED`** — PostgreSQL 17 runtime execution cannot be verified locally on Termux, and static SQL inspection or PostgreSQL `18.7` execution does **not** substitute for live PostgreSQL `17.x` verification.

---

## 2. Reproducible Isolated PostgreSQL 17 Verification Package

Created [docs/security/p0/pg17-verification-kit/](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/) containing:
1. [Dockerfile.pg17](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/Dockerfile.pg17) (`FROM postgres:17-bookworm` + Node 22, explicitly zeroing `DATABASE_URL`/`DIRECT_URL`/runtime credentials)
2. [run-pg17-verification.sh](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/run-pg17-verification.sh) (enforces `postgres --version` matches `17.`, strips remote credentials, runs `p0-full-schema.integration.test.ts` + `managed-readonly-db-attestation.integration.test.ts` covering canonical schema initialization, pre-remediation exploit reproduction, SQL scripts `00`–`06`, `26`+ adversarial scenarios, positive-path role checks, `p0-managed-readonly-v3` receipt validation, `90_CONTAINMENT_ROLLBACK.sql`, and post-rollback fail-closed check)
3. [README.md](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/README.md) (air-gapped `--network=none` container execution guide)

---

## 3. PostgreSQL 18.7 vs. PostgreSQL 17 Verification Comparison

| Verification Phase | PostgreSQL 18.7 (Local Disposable) | PostgreSQL 17.x (Target Parity) |
|---|---|---|
| Canonical schema init (68 tables) | **PASS** | **BLOCKED** (requires Docker/Linux PG 17 run) |
| Pre-remediation exploit reproduction | **PASS** (reproduced `P0-01`..`P0-03`) | **BLOCKED** |
| SQL remediation scripts `00`–`06` | **PASS** (`POSTFLIGHT_OK`) | **BLOCKED** |
| Adversarial scenarios (`26`+ vectors & Phase 7 `IND-01`..`06`) | **PASS** (`6/6` integration suite) | **BLOCKED** |
| Positive-path role checks (`runtime`, `identity`, `core`, `customer`, `kasir`, `ops`, `driver`) | **PASS** | **BLOCKED** |
| Receipt & `managed-readonly-v3` attestation | **PASS** | **BLOCKED** |
| Containment rollback `90` & post-rollback fail-closed pool check | **PASS** | **BLOCKED** |
| `pg_auth_members` `INHERIT FALSE, SET TRUE` behavior | **PASS** (`PG 16+` semantics verified on 18.7) | **BLOCKED** (PG 17 runtime unexecuted) |
| `pg_get_expr` ruleutils formatting on `180` allowlisted policies | **PASS** on PG 18.7 | **BLOCKED** (must be empirically confirmed on PG 17.x!) |
