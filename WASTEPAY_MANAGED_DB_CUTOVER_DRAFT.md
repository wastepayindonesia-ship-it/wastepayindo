# WASTEPAY_MANAGED_DB_CUTOVER_DRAFT.md

**LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION**

---

## 1. Target State Architecture (`managed-readonly-v3`)

- **Application Data Schema:** `wastepay_data` (private schema containing exact `68` tables owned by `wastepay_migration`).
- **Authorization & Receipt Schema:** `wastepay_authz` owned by `wastepay_authorizer` (`55` `SECURITY DEFINER` helpers pinned with `search_path=pg_catalog`, targeting `wastepay_data.*`; `CREATE` revoked from all roles).
- **Receipt:** `wastepay_authz.cutover_receipt` owned by `wastepay_authorizer` (`relkind='r'`, `FORCE RLS`), binding `policy_version = 'p0-managed-readonly-v3'` and `schema_name = 'wastepay_data'`.
- **Policy Pair:** `WASTEPAY_DB_POLICY_VERSION=managed-readonly-v3` + `WASTEPAY_CUTOVER_RECEIPT=p0-managed-readonly-v3` + `WASTEPAY_DEPLOYMENT_MODE=application-readonly`.
- **Legacy `p0-managed-readonly-v2` Preserved Without Redefinition:** Stale `p0-managed-readonly-v2` and `p0-readonly-v1` receipts are rejected when `managed-readonly-v3` is active.

## 2. Reviewed Local Remediation Execution Order

All artifacts live in [local-remediation/](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/local-remediation/) and are strictly labeled `LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION`:

1. `00_PREFLIGHT_VERIFY.sql` — Read-only catalog audit (68 tables, legacy `tenant_isolation_policy`, DML ACLs, role graph, receipt owner).
2. `01_P0_01_RLS_POLICY_REMEDIATION.sql` — Drops legacy/non-`wp_*` policies, rebuilds `55` `wastepay_authz` helpers for `wastepay_data`, enforces `ENABLE + FORCE RLS` + `wastepay_migration` ownership across all `68` tables, creates `179` `wastepay_data` allow + restrictive gate policies. (Requires local session guard `wastepay.local_remediation = 'local-only-p0'`).
3. `02_P0_02_READONLY_ACL_REMEDIATION.sql` — Revokes `CREATE` on `public`/`wastepay_data`/`wastepay_authz`, revokes ALL table & sequence privileges from `PUBLIC` and all read-only/runtime roles, restores exact `361` column-level `SELECT` grants (`0` DML).
4. `03_P0_03_ROLE_MEMBERSHIP_REMEDIATION.sql` — Hardens all `11` groups (`NOLOGIN NOINHERIT...`), grants `wastepay_app_runtime` (`INHERIT TRUE, SET FALSE`) and direct `wastepay_*_read` (`INHERIT FALSE, SET TRUE, ADMIN FALSE`) to `app_runtime_login`, and binds `identity`/`admin`/`core`/`worker` logins 1:1 with `SET FALSE`.
5. `04_P0_04_RECEIPT_PROTECTION.sql` — Transfers `wastepay_authz` + `cutover_receipt` ownership to `wastepay_authorizer`, adds `schema_name` constraint, revokes write ACLs from `PUBLIC`/`wastepay_migration`/runtime groups, and issues test receipt ONLY when `wastepay.local_disposable_db = 'local-test-only'`.
6. `05_P0_05_FUNCTION_DEFAULT_ACL.sql` — Pins `search_path = pg_catalog`, `OWNER TO wastepay_authorizer`, revokes `PUBLIC EXECUTE`, locks `ALTER DEFAULT PRIVILEGES` for `wastepay_migration`/`wastepay_authorizer`, and safely flags provider-owned `postgres`/`supabase_admin` defaults as `BLOCKED` if non-superuser executor lacks `SET`.
7. `06_POSTFLIGHT_VERIFY.sql` — Fails transaction/check via `RAISE EXCEPTION` unless `POSTFLIGHT_OK` holds.
8. `90_CONTAINMENT_ROLLBACK.sql` — Fail-closed emergency containment (revokes receipt and table `SELECT`; **never** restores `tenant_isolation_policy`, **never** disables RLS/FORCE RLS, **never** grants DML/PUBLIC/`BYPASSRLS`).

## 3. Prerequisites Before Any Future Staging / Production Proposal (Currently `NO-GO`)

- Validated parity test pass on real **PostgreSQL 17.x** matching hosted deployment.
- Explicit provider review/action on hosted `postgres` / `supabase_admin` `pg_default_acl` if Supabase-managed roles retain default `PUBLIC` grants.
- Separate authorization for hosted cutover receipt issuance, database principal creation, and independent T4 verification closing all `12` `MT-ADMIN` evidence groups.
