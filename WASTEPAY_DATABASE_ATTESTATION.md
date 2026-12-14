# WASTEPAY_DATABASE_ATTESTATION.md

**Target Engine:** Disposable Local PostgreSQL `18.7` (`initdb` + `pg_ctl` inside `os.tmpdir()`)  
**Connection Transport:** Isolated local Unix domain socket only (`inet_server_addr() IS NULL`)  
**Data:** 100% synthetic fixtures (`68` tables in `wastepay_data`: `66` tables from `schema-derived-tables` + `canonical-schema-pg` + `schema-derived-alters`, plus `_RuteKelurahans` and `_RuteZonas`)  
**Production / Supabase Operations:** `0`

---

## 1. Explicit Database Identity Verification (Pre-SQL Guard)

Executed in `tests/managed-readonly-db-attestation.integration.test.ts` (`beforeAll`):
- Verified `cluster.socketDir.startsWith(os.tmpdir()) === true`
- Verified `SELECT current_database() AS db, inet_server_addr() AS addr, current_setting('server_version_num')::int AS ver`:
  - `db === 'postgres'`
  - `addr === null` (Unix socket only — no TCP/remote listener)
  - `ver >= 180000` (PostgreSQL `18.7`)

---

## 2. Live PostgreSQL 18.7 Security Attestation Results

Command executed:
`WASTEPAY_RLS_TEST=1 node ./node_modules/vitest/vitest.mjs run tests/managed-readonly-db-attestation.integration.test.ts tests/p0-full-schema.integration.test.ts`  
Exit code: **`0`** (`5/5` tests passed across `2` suites).

| # | Requirement | Expected Result | Actual Result (PG 18.7) | Status |
|---|---|---|---|---|
| 1 | `MANAGED_READONLY_ATTESTATION_SQL` positive admission | All 5 login roles (`wastepay_app_runtime`, `wastepay_identity`, `wastepay_admin`, `wastepay_core`, `wastepay_worker`) pass `createPgPool` `config.verify` | All 5 pools connected & queried `search_path` / `default_transaction_read_only` cleanly | **PASS** |
| 2 | `MANAGED_READONLY_ATTESTATION_SQL` negative admission | Legacy receipt `p0-readonly-v1` only, wrong `expectedGroup`, rogue `BYPASSRLS` role, missing `FORCE RLS`, non-invoker view, `CREATE` on `wastepay_data` for runtime, `CREATE` on `public` for `wastepay_migration` all return `safe=false` / throw | All 7 negative cases rejected (`safe=false` / `Restricted database attestation failed`) | **PASS** |
| 3 | Schema isolation | Business tables live in `wastepay_data`; `search_path` resolves `"Pelanggan"` to `wastepay_data."Pelanggan"` | `current_setting('search_path')` returned `'pg_catalog,wastepay_data,pg_temp'` | **PASS** |
| 4 | `wastepay_data` restrictions | Runtime cannot create tables in `wastepay_data` | `CREATE TABLE wastepay_data."Sneaky" (id int)` threw `permission denied` | **PASS** |
| 5 | RLS & `FORCE RLS` | All `68` tables in `wastepay_data` have `relrowsecurity=true`, `relforcerowsecurity=true`, owner `wastepay_migration`; unset tenant context returns `0` rows | Verified `68` tables; `SELECT "kodePelanggan" FROM "Pelanggan"` without context returned `[]` | **PASS** |
| 6 | Tenant isolation & cross-tenant `SELECT`/`INSERT`/`UPDATE`/`DELETE` denial | Tenant A sees only `A-001`; cross-tenant `SELECT`/`UPDATE`/`DELETE` on Tenant B affect `0` rows; cross-tenant `INSERT` fails RLS `WITH CHECK` | Tenant A got `['A-001']`; Tenant B `SELECT`/`UPDATE`/`DELETE` `rowCount === 0`; Tenant B `INSERT` threw `/row-level security/i` | **PASS** |
| 7 | Owner & privileged role bypass restrictions | Login/group roles have `rolsuper=false`, `rolbypassrls=false`, own `0` tables; role with `BYPASSRLS` fails attestation | `rogue_login` (`BYPASSRLS`) failed `createPgPool` (`Restricted database attestation failed`) | **PASS** |
| 8 | Role inheritance (`NOINHERIT`) | `wastepay_app_runtime` does not implicitly inherit `wastepay_driver_read` | `pg_has_role(current_user, 'wastepay_driver_read', 'USAGE') === false` | **PASS** |
| 9 | Unauthorized `SET ROLE` | Authorized `SET LOCAL ROLE wastepay_driver_read` succeeds; `SET LOCAL ROLE wastepay_migration` & `wastepay_core` fail | `wastepay_driver_read` succeeded; `wastepay_migration` & `wastepay_core` threw `permission denied` | **PASS** |
| 10 | Default ACL | `ALTER DEFAULT PRIVILEGES FOR ROLE wastepay_migration IN SCHEMA wastepay_data REVOKE ALL ... FROM PUBLIC` applied | Applied in disposable DB setup (`pg_default_acl` configured) | **PASS** (note gap below: SQL attestation doesn't inspect `pg_default_acl`) |
| 11 | Function execution privileges | Revoked `SECURITY DEFINER` helper `wastepay_authz.admin_only_helper()` cannot be executed by runtime | `SELECT wastepay_authz.admin_only_helper()` threw `permission denied` | **PASS** |
| 12 | Migration vs Runtime credential isolation | Runtime cannot read `User.password` or run DDL (`CREATE TABLE`) | `SELECT password FROM wastepay_data."User"` & `CREATE TABLE` threw `permission denied` | **PASS** |
| 13 | Connection pool context leakage | `set_config('app.current_tenant_id', ..., true)` clears on `COMMIT` for pooled client reuse | After `COMMIT`, `current_setting('app.current_tenant_id', true)` was `''` and `SELECT` returned `[]` | **PASS** |
| 14 | Transaction rollback containment | `set_config(..., true)` clears on `ROLLBACK` | After `ROLLBACK`, `SELECT` on `"Pelanggan"` returned `[]` | **PASS** |
| 15 | Dedicated tenant database denial | `getTenantDb()` throws when dedicated config is passed under `managed-readonly-v2` | Threw `'Dedicated tenant database access is disabled in restricted or read-only deployment'` | **PASS** |
| 16 | Read-only application enforcement & GUC override proof | (a) `createPgPool` sets `default_transaction_read_only=on`, rejecting `INSERT`/`UPDATE`/`DELETE` (`25006` read-only); (b) **Critical proof:** `SET default_transaction_read_only = off` overrides session GUC, so **revoked DML grants** (`42501`) are mandatory for true DB enforcement | `roPool` rejected `INSERT`/`UPDATE`/`DELETE` (`read-only`); after `SET default_transaction_read_only = off`, `INSERT` still failed with `permission denied` ONLY because DML grants were revoked | **PASS (with architectural finding)** |
| 17 | Authentication exceptions | `identity_login` can `SELECT (id, email, role)` on `User` without `password`, and cannot read `"Pelanggan"` | `SELECT id, email, role` succeeded (`1` row); `SELECT password` and `SELECT * FROM "Pelanggan"` threw `permission denied` | **PASS** |
| 18 | Audit log protection | Runtime cannot `UPDATE` or `DELETE` `"AuditLog"` rows (both under `default_transaction_read_only=on` and in writable RLS DB without `UPDATE`/`DELETE` grants) | Rejected with `read-only` (in `DB_MANAGED`) and `permission denied` (in `DB_WRITE_TEST`) | **PASS** |
| 19 | Unauthorized schema changes | Runtime `CREATE TABLE` rejected | Rejected with `read-only` / `permission denied` | **PASS** |
| 20 | Full schema replay parity | `tests/p0-full-schema.integration.test.ts` replays `66` tables / `807` columns cleanly | `exit 0`, `66` tables / `807` columns replayed | **PASS** |

---

## 3. Empirical Security Findings & Attestation Gaps Requiring Separate Approval

1. **Empirical Proof — Permissive Legacy RLS Policy Leak Bypassed `MANAGED_READONLY_ATTESTATION_SQL`:**
   - During test setup, `canonical-schema-pg.generated.sql` installed legacy `tenant_isolation_policy` on `"Pelanggan"`. Because PostgreSQL `OR`s multiple permissive RLS policies, even after installing strict `tenant_iso`, querying `"Pelanggan"` without `app.current_tenant_id` returned **all rows** (`A-001`, `B-001`) while `MANAGED_READONLY_ATTESTATION_SQL` still returned `safe = true` (because it only checks `relrowsecurity AND relforcerowsecurity`, not `pg_policy`).
   - **Required fix (separate SQL approval):** `MANAGED_READONLY_ATTESTATION_SQL` (or post-cutover verification) must assert `pg_policy` hygiene (no legacy `tenant_isolation_policy`, non-empty policies, no permissive `USING (true)` policies on business tables).
2. **Empirical Proof — `SET default_transaction_read_only = off` GUC Override:**
   - A session connected with `options: '-c default_transaction_read_only=on'` can execute `SET default_transaction_read_only = off` in SQL. Therefore `default_transaction_read_only=on` is a defense-in-depth seatbelt only; read-only enforcement MUST rely on revoking `INSERT, UPDATE, DELETE, TRUNCATE` grants at the PostgreSQL role/table privilege layer (verified via `has_table_privilege`).
3. **Empirical Proof — `NOINHERIT` Login Role Blocks `SET LOCAL ROLE` Chain:**
   - On PostgreSQL 18.7, if `app_runtime_login` has `NOINHERIT` or `GRANT wastepay_app_runtime TO app_runtime_login WITH INHERIT TRUE, SET FALSE`, `SET LOCAL ROLE wastepay_driver_read` fails with `permission denied to set role` even though `wastepay_app_runtime` was granted `wastepay_driver_read WITH INHERIT FALSE, SET TRUE`. The login role must be `INHERIT` with `SET TRUE` on `wastepay_app_runtime` (or hold direct `WITH INHERIT FALSE, SET TRUE` grants on the 4 reader roles).
4. **Remaining `MANAGED_READONLY_ATTESTATION_SQL` Static Gaps (requiring separate approval):**
   - Verify `wastepay_authz.cutover_receipt` is `relkind='r'`, owned by `wastepay_authorizer`/`wastepay_migration`, not writable by runtime (`NOT has_table_privilege(..., 'INSERT,UPDATE,DELETE,TRUNCATE')`), and `NOT has_schema_privilege(current_user, 'wastepay_authz', 'CREATE')`.
   - Verify exact expected table names in `wastepay_data` rather than `count(*) = 68` alone.
   - Verify `pg_proc` (`SECURITY DEFINER` functions pinned with `search_path=pg_catalog` and `PUBLIC` `EXECUTE` revoked) and `pg_default_acl`.
   - Verify `NOT has_schema_privilege(current_user, 'public', 'CREATE')` and absence of Supabase privileged roles (`supabase_admin`, `service_role`, `postgres`, `pg_monitor`, `pg_read_all_settings`, `pg_read_all_stats`, `pg_stat_scan_tables`).
