# WASTEPAY_P0_SECURITY_FINDINGS.md

**Phase 6 Findings Register (P0-01..P0-05 + Compatibility & Release-Gate Gaps)**

Every finding below includes: Finding ID, Severity, Root cause, Affected components, Before-remediation evidence, Remediation implementation, After-remediation evidence, Regression risks, Remaining limitations, and Status (`PASS` / `FAIL` / `PARTIAL` / `BLOCKED`).

---

## Finding P0-01 — Legacy Permissive `tenant_isolation_policy` & Unchecked `pg_policy` Inventory
- **Finding ID:** `P0-01`
- **Severity:** `CRITICAL (P0)`
- **Root cause:** Legacy migrations created permissive `tenant_isolation_policy` (`COALESCE(current_setting('app.current_tenant_id', true), '') = ''`) on application tables. PostgreSQL ORs multiple permissive policies for the same command and role, so any legacy permissive policy bypasses tenant isolation whenever `app.current_tenant_id` is unset. `MANAGED_READONLY_ATTESTATION_SQL` (`v2`) checked table count (`= 68`) and `relrowsecurity` / `relforcerowsecurity`, without verifying exact table identities or auditing `pg_policy`.
- **Affected components:** `src/lib/db/read-only-attestation.mjs`, `docs/security/p0/local-remediation/01_P0_01_RLS_POLICY_REMEDIATION.sql`, `tests/managed-readonly-db-attestation.integration.test.ts`
- **Before-remediation evidence:** Live PG 18.7 reproduction returned all 3 synthetic customers (`['KA-001','KA-002','KB-001']`) when `app.current_tenant_id` was unset; `v2` attestation returned `{ safe: true }` even with a permissive policy present.
- **Remediation implementation:** Created [01_P0_01_RLS_POLICY_REMEDIATION.sql](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/local-remediation/01_P0_01_RLS_POLICY_REMEDIATION.sql) dropping `tenant_isolation_policy` and non-`wp_*` policies across all 68 `wastepay_data` tables, binding `wastepay_authz` helpers to `wastepay_data`, and installing paired `wp_*_allow` + `AS RESTRICTIVE` `wp_*_gate` policies (`180` policies total). Added `MANAGED_READONLY_V3_ATTESTATION_SQL` verifying all 68 exact table names and auditing `pg_policy` (`polname`, `polcmd`, `polroles`, paired restrictive gates, expression invariants).
- **After-remediation evidence:** Live PG 18.7 integration test scenarios 1–8 and 20–24 passed (`exit 0`); unset tenant context returns `[]`, Tenant A returns strictly `[100, 101]`, and legacy/modified/missing policies or extra tables return `{ safe: false }`.
- **Regression risks:** Future schema migrations adding a 69th table or renaming tables will fail-closed `v3` attestation until `EXPECTED_WASTEPAY_DATA_TABLES` is updated in sync.
- **Remaining limitations:** Local remediation only; hosted database remains untouched and `NO-GO` (`PG 17` runtime not verified locally).
- **Status:** `PASS` (locally on PG 18.7)

---

## Finding P0-02 — Relying on Session `default_transaction_read_only=on` Instead of Effective ACL Lockdown
- **Finding ID:** `P0-02`
- **Severity:** `CRITICAL (P0)`
- **Root cause:** `src/lib/pg-pool.ts` sets PG option `-c default_transaction_read_only=on`, which any session can disable via `SET default_transaction_read_only = off`. Without object-level `REVOKE ALL` on tables/sequences and `MANAGED_READONLY_V3_ATTESTATION_SQL` checking `has_any_column_privilege` / `has_table_privilege` / `has_sequence_privilege`, excess DML grants allow silent writes.
- **Affected components:** `docs/security/p0/local-remediation/02_P0_02_READONLY_ACL_REMEDIATION.sql`, `src/lib/db/read-only-attestation.mjs`, `src/lib/pg-pool.ts`
- **Before-remediation evidence:** Live PG 18.7 reproduction executed `SET LOCAL default_transaction_read_only = off` and successfully ran `INSERT` into `wastepay_data."Pelanggan"` before rollback when excess grants existed.
- **Remediation implementation:** Created `02_P0_02_READONLY_ACL_REMEDIATION.sql` revoking ALL table, sequence, and schema `CREATE` privileges from `PUBLIC` and all read-only groups, granting strict column-level `SELECT` only (`361` grant groups, `0` DML, excluding sensitive columns like `Pelanggan.noTelepon` for driver/cashier and `User.password` for runtime/core/scoped groups). Upgraded `MANAGED_READONLY_V3_ATTESTATION_SQL` Check 5 to assert zero DML/sequence privileges and sensitive-column denials.
- **After-remediation evidence:** Live PG 18.7 Scenario 12 proved `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`/`MERGE`/`CREATE TABLE` all fail with `42501 permission denied` even after `SET default_transaction_read_only = off`; Scenarios 9–11 & 25 confirmed excess DML, inherited write roles, or sensitive column grants return `{ safe: false }`.
- **Regression risks:** Strict column-level `SELECT` requires application queries to select only allowlisted columns; broader ORM `SELECT *` on restricted tables will fail closed.
- **Remaining limitations:** Future writer roles remain unprovisioned and inactive by design; local PG 18.7 only.
- **Status:** `PASS` (locally on PG 18.7)

---

## Finding P0-03 — PostgreSQL 17/18 `SET ROLE` Failure & Role Membership Escalation Guard
- **Finding ID:** `P0-03`
- **Severity:** `CRITICAL (P0)`
- **Root cause:** On PostgreSQL 16+, granting `wastepay_app_runtime` to `app_runtime_login` with `SET FALSE` prevents `SET LOCAL ROLE wastepay_*_read` (`42501 permission denied`), even if `wastepay_app_runtime` itself holds `SET TRUE` on the target reader roles. Meanwhile, naive broad `SET TRUE` on parent groups risks cross-group escalation.
- **Affected components:** `docs/security/p0/local-remediation/03_P0_03_ROLE_MEMBERSHIP_REMEDIATION.sql`, `src/lib/db/read-only-attestation.mjs`, `src/lib/tenant/rls-client.ts`
- **Before-remediation evidence:** Live PG 18.7 reproduction with `GRANT wastepay_app_runtime TO app_runtime_login WITH INHERIT TRUE, SET FALSE` failed `SET LOCAL ROLE wastepay_driver_read` with `42501`.
- **Remediation implementation:** `03_P0_03_ROLE_MEMBERSHIP_REMEDIATION.sql` hardens all 11 group roles to `NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS`, grants `wastepay_app_runtime` -> `app_runtime_login WITH INHERIT TRUE, SET FALSE, ADMIN FALSE`, grants the 4 scoped reader roles directly -> `app_runtime_login WITH INHERIT FALSE, SET TRUE, ADMIN FALSE`, binds `identity`/`admin`/`core`/`worker` logins 1:1 with `INHERIT TRUE, SET FALSE, ADMIN FALSE`, and revokes migration/authorizer/predefined PG roles. `v3` Check 1 enforces this exact graph.
- **After-remediation evidence:** Live PG 18.7 Scenarios 13, 23, 24 confirmed `pg_has_role(current_user, 'wastepay_driver_read', 'USAGE') = false`, `SET LOCAL ROLE wastepay_driver_read` / `_cashier_read` / `_operations_read` / `_customer_read` all succeed, and `SET LOCAL ROLE wastepay_migration` / `wastepay_authorizer` / `wastepay_core` all reject with `42501`.
- **Regression risks:** Requires login roles on hosted DB to be provisioned with these exact `WITH (INHERIT, SET, ADMIN)` options.
- **Remaining limitations:** As documented in `WASTEPAY_ROLE_MEMBERSHIP_GRAPH.md`, if the `app_runtime_login` DB session itself is compromised, application-controlled session GUCs and `RESET ROLE` remain within `wastepay_app_runtime`'s read boundary (though still blocked from writes/other groups/sensitive credential hashes).
- **Status:** `PASS` (locally on PG 18.7)

---

## Finding P0-04 — Receipt Anti-Forgery, Ownership & Backward Compatibility (`v2` vs `v3`)
- **Finding ID:** `P0-04`
- **Severity:** `CRITICAL (P0)`
- **Root cause:** Previous drafts placed `wastepay_authz` schema and `cutover_receipt` ownership under `wastepay_migration` without a `schema_name` binding column or full receipt ACL/provenance checks in SQL attestation, and lacked a non-breaking migration path away from `p0-managed-readonly-v2`.
- **Affected components:** `src/lib/db/policy.mjs`, `src/lib/db/policy.ts`, `src/lib/db/read-only-attestation.mjs`, `src/lib/pg-pool.ts`, `docs/security/p0/local-remediation/04_P0_04_RECEIPT_PROTECTION.sql`
- **Before-remediation evidence:** Pre-remediation test confirmed stale `p0-managed-readonly-v2` could not distinguish an un-remediated DB from a hardened one without silently changing `p0-managed-readonly-v2` meaning.
- **Remediation implementation:** Preserved `managed-readonly-v2` / `p0-managed-readonly-v2` intact; added strict `managed-readonly-v3` requiring `p0-managed-readonly-v3` in both `policy.mjs` and `MANAGED_READONLY_V3_ATTESTATION_SQL` (`schema_name = 'wastepay_data'`, `wastepay_authorizer` owner, `FORCE RLS`, revoked `CREATE`, revoked write ACLs from `PUBLIC`/`wastepay_migration`/runtime groups, and bounded pool `maxUses: 100` + `maxLifetimeSeconds: 300`).
- **After-remediation evidence:** Unit test `managed-application-policy.test.ts` (`10/10`) and live PG 18.7 Scenarios 14–15 passed: stale `p0-managed-readonly-v2` & `p0-readonly-v1` fail both app admission and `MANAGED_READONLY_V3_ATTESTATION_SQL`.
- **Regression risks:** Setting `WASTEPAY_DB_POLICY_VERSION=managed-readonly-v3` with a `p0-managed-readonly-v2` receipt intentionally fails closed.
- **Remaining limitations:** Hosted `cutover_receipt` creation remains unexecuted (`0` production SQL operations).
- **Status:** `PASS` (locally)

---

## Finding P0-05 — Function `search_path`, `PUBLIC EXECUTE` & Default ACL Hardening
- **Finding ID:** `P0-05`
- **Severity:** `HIGH (P0)`
- **Root cause:** Prior cutover draft referenced `public."..."` inside `wastepay_authz` helper functions instead of `wastepay_data."..."`, lacked `pg_default_acl` verification on `wastepay_data`/`wastepay_authz`, and relied on superuser `ALTER DEFAULT PRIVILEGES` for provider roles (`postgres`, `supabase_admin`).
- **Affected components:** `docs/security/p0/local-remediation/01_P0_01_RLS_POLICY_REMEDIATION.sql`, `05_P0_05_FUNCTION_DEFAULT_ACL.sql`, `src/lib/db/read-only-attestation.mjs`
- **Before-remediation evidence:** Pre-remediation `SECURITY DEFINER` function without pinned `search_path` or `PUBLIC EXECUTE` revocation passed `v2` attestation.
- **Remediation implementation:** All `55` `wastepay_authz` functions bound to `wastepay_data`, owned by `wastepay_authorizer`, pinned with `SET search_path = pg_catalog`, `PUBLIC EXECUTE` revoked, and `ALTER DEFAULT PRIVILEGES` locked for `wastepay_migration` / `wastepay_authorizer`; `v3` Check 7 scans `pg_proc`, `pg_depend`, and `pg_default_acl`.
- **After-remediation evidence:** Live PG 18.7 Scenarios 16–18 confirmed unsafe `SECURITY DEFINER`, missing `search_path`, `PUBLIC EXECUTE`, and unsafe `ALTER DEFAULT PRIVILEGES` all force `{ safe: false }`.
- **Regression risks:** None identified for extension functions (`pg_depend.deptype = 'e'` excluded from `public` scan).
- **Remaining limitations:** Provider-owned roles (`supabase_admin`, hosted `postgres`) in managed cloud hosts cannot be altered by non-superuser scripts (`BLOCKED` pending Supabase/provider review, handled safely in `05`).
- **Status:** `PARTIAL` (local app/migration/authorizer functions & defaults `PASS`; provider-owned hosted defaults `BLOCKED` pending provider intervention)

---

## Finding P0-06 — PostgreSQL 17 Production Parity Gap
- **Finding ID:** `COMPAT-PG17`
- **Severity:** `HIGH`
- **Root cause:** Only `postgres (PostgreSQL) 18.7` binaries are installed in the local Termux environment; PostgreSQL `17.x` server binaries are absent.
- **Affected components:** Database attestation & cutover verification (`pg 17` hosted target vs `pg 18.7` local disposable).
- **Before-remediation evidence:** `postgres --version` returned `postgres (PostgreSQL) 18.7`.
- **Remediation implementation:** Recorded explicitly as `BLOCKED` locally; SQL scripts and queries avoid PG 18-only syntax, but live PG 17 catalog verification could not execute.
- **After-remediation evidence:** PG 18.7 validation passed `6/6` integration tests (`34/34` files / `305/305` Vitest tests), while PG 17 parity remains unexecuted.
- **Regression risks:** Potential minor system catalog or planner differences between PG 17 and PG 18.7 until verified on a disposable PG 17 instance.
- **Remaining limitations:** Cannot declare staging or production readiness `GO` until verified on real disposable PostgreSQL 17.
- **Status:** `BLOCKED`

---

## Finding P0-07 — PR-Controlled MT-ADMIN Gate & Historical Regression Gaps
- **Finding ID:** `GATE-REGR-01`
- **Severity:** `HIGH`
- **Root cause:** `.github/workflows/mt-admin-gate.yml` runs `scripts/check-mt-admin-gate.mjs` and reads `docs/security/p0/MT_ADMIN_EVIDENCE.json` from the checked-out PR commit without independent branch-protected status/evidence verification, and `5` `package.json` `test:mt-admin` paths plus `48` publication-excluded tests from `b59f88d` are absent from the clean branch (`scripts/audit-publication.py` correctly blocks unreviewed PII/contact patterns).
- **Affected components:** `.github/workflows/mt-admin-gate.yml`, `docs/security/p0/MT_ADMIN_EVIDENCE.json`, `package.json`, `WASTEPAY_REGRESSION_RECONCILIATION.md`
- **Before-remediation evidence:** `node scripts/check-mt-admin-gate.mjs` exited `1` with all 12 groups `OPEN`; `5` `test:mt-admin` files never existed in git history.
- **Remediation implementation:** Preserved all 12 gates `OPEN`, left `MT_ADMIN_EVIDENCE.json` and `.github/workflows/` untouched as required, reconciled exact `86`-file `b59f88d` accounting (`31` present + `4` superseded + `1` blocked + `2` not comparable + `48` excluded, plus `5` package-missing + `1` pytest + `8` fixtures/helpers), and documented hardened CI controls.
- **After-remediation evidence:** `node scripts/check-mt-admin-gate.mjs` exits `1`; `audit-publication.py` (`--tip-only` and full history) exits `0` (`findings: {}`).
- **Regression risks:** Self-hosted PR workflows can bypass static checks if PR author modifies validator and evidence JSON in the same PR.
- **Remaining limitations:** Independent external T4 security review and `MT-ADMIN` evidence generation remain `OPEN` (`BLOCKED`).
- **Status:** `OPEN / BLOCKED` (correctly failing closed at release gate)
