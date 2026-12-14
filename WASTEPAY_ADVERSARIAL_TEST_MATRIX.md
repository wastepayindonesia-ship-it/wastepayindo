# WASTEPAY_ADVERSARIAL_TEST_MATRIX.md

**Live Disposable PostgreSQL 18.7 Adversarial Verification (`tests/managed-readonly-db-attestation.integration.test.ts`)**

Every scenario below was executed against a real disposable local PostgreSQL 18.7 cluster (`initdb` + Unix socket, synthetic data only) following the 6-step pattern: Safe baseline -> Single violation -> Attestation/admission reject -> Unauthorized op denied -> Safe state restored -> Positive behavior verified (`6/6` integration tests passed, `34/34` files / `305/305` Vitest tests passed, `exit 0`).

## 1. Pre-Remediation Exploit Reproduction (Separate From Enforcement Proof)

| Check | Before Remediation Behavior Observed (`wastepay_managed_v3` prior to SQL `01`–`05`) | After Remediation Behavior (`01`–`06` Applied) |
|---|---|---|
| Unset tenant context with legacy `tenant_isolation_policy` | Returns all `3` synthetic customers across Tenant A & B (`['KA-001','KA-002','KB-001']`) | Returns `0` rows (`[]`) under `app_runtime_login` |
| `SET LOCAL default_transaction_read_only = off` with DML grant | `INSERT` of synthetic row `'EXPLOIT'` succeeded before rollback | Rejected immediately by PostgreSQL ACL `42501 permission denied for table Pelanggan` |
| `SET LOCAL ROLE wastepay_driver_read` under `INHERIT TRUE, SET FALSE` | Failed with `42501 permission denied to set role "wastepay_driver_read"` | Succeeds cleanly inside transaction for `app_runtime_login` (`INHERIT FALSE, SET TRUE, ADMIN FALSE`) |
| `MANAGED_READONLY_V3_ATTESTATION_SQL` on pre-remediation DB | Returns `{ safe: false }` (rejects admission) | Returns `{ safe: true }` after `01`–`05` + `06_POSTFLIGHT_VERIFY.sql` -> `POSTFLIGHT_OK` |

## 2. 26 Mandatory Adversarial Scenarios Matrix

| # | Scenario | Violation / Test Vector | Observed Result | Status |
|---|---|---|---|---|
| 1 | Legacy permissive RLS policy | `CREATE POLICY tenant_isolation_policy ... USING (true)` | `safe=false` -> Restore -> `safe=true` | PASS |
| 2 | Unexpected policy expression | `ALTER POLICY wp_customer_read_allow/gate USING ("tenantId" IS NOT NULL)` | `safe=false` -> Restore -> `safe=true` | PASS |
| 3 | Missing expected policy | `DROP POLICY wp_driver_read_gate ON Pelanggan` | `safe=false` -> Restore -> `safe=true` | PASS |
| 4 | Unexpected policy role | `CREATE POLICY wp_rogue_pub ON AuditLog ... TO PUBLIC` | `safe=false` -> Restore -> `safe=true` | PASS |
| 5 | Disabled RLS | `ALTER TABLE Tagihan DISABLE ROW LEVEL SECURITY` | `safe=false` -> Restore -> `safe=true` | PASS |
| 6 | Disabled FORCE RLS | `ALTER TABLE Tagihan NO FORCE ROW LEVEL SECURITY` | `safe=false` -> Restore -> `safe=true` | PASS |
| 7 | Wrong table owner | `ALTER TABLE Tagihan OWNER TO postgres` | `safe=false` -> Restore -> `safe=true` | PASS |
| 8 | Unexpected table identity | `CREATE TABLE wastepay_data."RogueShadow" (id int)` | `safe=false` -> Restore -> `safe=true` | PASS |
| 9 | Excessive DML grant | `GRANT INSERT ON Pelanggan TO wastepay_app_runtime` | `safe=false` -> Restore -> `safe=true` | PASS |
| 10 | Excessive column grant | `GRANT SELECT (password) ON User` / `SELECT (noTelepon) ON Pelanggan` to driver / `GRANT UPDATE (nama)` | `safe=false` on all 3 -> Restore -> `safe=true` | PASS |
| 11 | Inherited mutation privilege | `GRANT INSERT` to `wastepay_writer_rogue` + `GRANT ... TO app_runtime_login WITH INHERIT TRUE` | `safe=false` -> Restore -> `safe=true` | PASS |
| 12 | Read-only session override | `SET default_transaction_read_only = off` + `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`/`MERGE`/`CREATE TABLE` | All 6 operations denied (`42501 permission denied`) | PASS |
| 13 | Unauthorized `SET ROLE` | `SET LOCAL ROLE wastepay_migration/authorizer/core` + granting `SET TRUE` on `wastepay_core` | DML `SET ROLE` denied (`42501`); graph mutation returns `safe=false` -> Restore -> `safe=true` | PASS |
| 14 | Unauthorized receipt mutation | `INSERT`/`UPDATE`/`DELETE` on `cutover_receipt` + `GRANT INSERT ... TO wastepay_migration` | Mutations denied (`42501`); grant causes `safe=false` -> Restore -> `safe=true` | PASS |
| 15 | Forged or stale receipt | Update receipt to stale `'p0-managed-readonly-v2'` (DB + `isApprovedReadOnlyDeployment` tests) | `safe=false` + app locked fail-closed -> Restore `'p0-managed-readonly-v3'` -> `safe=true` | PASS |
| 16 | Unsafe `SECURITY DEFINER` function | User `SECURITY DEFINER` in `wastepay_data` + `ALTER FUNCTION wastepay_authz.actor_role() RESET search_path` | Both trigger `safe=false` -> Restore -> `safe=true` | PASS |
| 17 | Unexpected `PUBLIC EXECUTE` | `GRANT EXECUTE ON FUNCTION wastepay_authz.actor_role() TO PUBLIC` | `safe=false` -> Restore -> `safe=true` | PASS |
| 18 | Unsafe default ACL | `ALTER DEFAULT PRIVILEGES FOR ROLE wastepay_migration IN SCHEMA wastepay_data GRANT INSERT ON TABLES TO PUBLIC` | `safe=false` -> Restore -> `safe=true` | PASS |
| 19 | Unauthorized schema `CREATE` | `GRANT CREATE ON SCHEMA wastepay_data` (runtime) & `wastepay_authz` (migration) | `safe=false` on both -> Restore -> `safe=true` | PASS |
| 20 | Cross-tenant `SELECT` | Tenant A admin context queries `Pelanggan` (Ids `100, 101` Tenant A; `200` Tenant B) | Returns strictly `[100, 101]`; 0 Tenant B rows | PASS |
| 21 | Missing tenant context | `app_runtime_login` queries `Pelanggan` without `app.current_tenant_id` | Returns `[]` (0 rows) | PASS |
| 22 | Forged tenant or actor context | `actor_user_id=3` (`kasir`) claiming `'admin'`, or `actor_user_id=7` (Tenant B) in Tenant A | Returns `[]` (0 rows) on both | PASS |
| 23 | Wrong actor role | `SET LOCAL ROLE wastepay_driver_read` with `actor_role='admin'`; `wastepay_operations_read` on `Pembayaran` | Driver query returns `[]`; ops on `Pembayaran` throws `42501 permission denied` | PASS |
| 24 | Driver access outside assignment | `SET LOCAL ROLE wastepay_driver_read` (`petugas`, user `2`, estate `1`) | Sees strictly assigned scheduled today customer `[100]` & pickup `[500]` (excludes `101`, `200`, completed `501`) | PASS |
| 25 | Sensitive customer column access | `wastepay_driver_read`, `wastepay_cashier_read` select `Pelanggan.noTelepon`; `app_runtime_login` selects `User.password` | All denied (`42501 permission denied`); `app_identity_login` scoped to login columns only | PASS |
| 26 | Connection-pool context leakage & rollback containment | `BEGIN/SET LOCAL/error/ROLLBACK` across pool checkout + `90_CONTAINMENT_ROLLBACK.sql` | Next checkout resets cleanly (`cu='app_runtime_login'`, `tid=''`, `0` rows); rollback tightens fail-closed without restoring `tenant_isolation_policy` | PASS |
