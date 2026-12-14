# WASTEPAY_PHASE7_REMAINING_BLOCKERS.md

**Unresolved Phase 7 Blockers Preventing Staging / Production `GO`**

1. **`BLOCKED` — PostgreSQL 17 Parity Execution (`COMPAT-PG17`):**
   - Local Termux provides only `PostgreSQL 18.7`. Live execution of [pg17-verification-kit](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/README.md) against an isolated `PostgreSQL 17.x` engine is mandatory before staging or production approval.
2. **`OPEN / BLOCKED` — `MT-ADMIN` Release Gate (`12/12` Groups `OPEN`, Exit Code `1`):**
   - Zero independent T4 reviewer evidence exists in [MT_ADMIN_EVIDENCE.json](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/MT_ADMIN_EVIDENCE.json); `node scripts/check-mt-admin-gate.mjs` exits `1`.
   - PR-controlled CI workflow risk (`.github/workflows/mt-admin-gate.yml` reading PR-mutable gate script and JSON) remains unchanged locally per scope bounds and requires protected branch / external signed status controls.
3. **`BLOCKED` — Provider-Owned Global & Schema `pg_default_acl` (`P0-05`):**
   - Hosted `postgres`/`supabase_admin` default ACL inspection/remediation cannot run from non-superuser roles without project owner / provider intervention ([WASTEPAY_PROVIDER_ACL_RESOLUTION_PLAN.md](file:///data/data/com.termux/files/home/wastepay-preview-clean/WASTEPAY_PROVIDER_ACL_RESOLUTION_PLAN.md)).
4. **`OPEN / INCOMPLETE` — Remaining Historical & Missing Regression Coverage:**
   - Out of `86` `b59f88d` suites: `43` recovered (`31` prior + `12` Phase 7 synthetic) leaving `36` `EXCLUDED` (mostly WhatsApp/phone parser fixtures matching `audit-publication.py` regexes or pre-hardening `b59f88d` behavior), `4` `SUPERSEDED`, `1` `BLOCKED` (`rls-postgres.integration.test.ts`), `2` `NOT COMPARABLE`, plus `5` never-committed `package.json` `test:mt-admin` paths.
5. **`BLOCKED` — Bounded `pg-pool` TOCTOU & Hosted Pooler Compatibility:**
   - `pg-pool` runs `verify` only on new physical connections (`isNew=true`, bounded to `25` uses / `60s` under `managed-readonly-v3`); transaction poolers (port `6543`) may ignore startup `options`, requiring role-level `ALTER ROLE ... SET statement_timeout` & session `search_path` verification against real Supavisor/PgBouncer staging.
6. **`LOCKED` — Hosted Cutover, Principal Provisioning & Mutation Workflows:**
   - All 6 hosted principals, database migrations, `p0-managed-readonly-v3` hosted receipt, payment mutations, driver completion, cashier actions, and WhatsApp blasts remain unactivated (`0` remote actions).
