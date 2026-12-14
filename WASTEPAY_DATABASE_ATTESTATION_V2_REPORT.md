# WASTEPAY_DATABASE_ATTESTATION_V2_REPORT.md

**Attestation Evolution: `managed-readonly-v2` vs. Hardened `managed-readonly-v3`**

## 1. Why `managed-readonly-v2` Was Upgraded via `managed-readonly-v3` Instead of Silent Mutation

Existing `p0-managed-readonly-v2` semantics remain intact in `MANAGED_READONLY_ATTESTATION_SQL` and `expectedReadOnlyReceipt()` when `WASTEPAY_DB_POLICY_VERSION=managed-readonly-v2`. To close the five P0 catalog blind spots without silently redefining `p0-managed-readonly-v2`, Phase 6 introduces `managed-readonly-v3` (`MANAGED_READONLY_V3_ATTESTATION_SQL` + `p0-managed-readonly-v3`). Under `managed-readonly-v3`, stale `p0-managed-readonly-v2` and `p0-readonly-v1` receipts are fail-closed rejected both in app config (`isApprovedReadOnlyDeployment()`) and inside PostgreSQL (`MANAGED_READONLY_V3_ATTESTATION_SQL`).

## 2. Verification Coverage Comparison

| Control Surface | `v2` (`MANAGED_READONLY_ATTESTATION_SQL`) | `v3` (`MANAGED_READONLY_V3_ATTESTATION_SQL`) |
|---|---|---|
| Expected table count vs identities | Count `= 68` only | Count `= 68` AND exact `ANY(ARRAY[...68 names...])` allowlist + zero extra `r`/`p` relations |
| Legacy `tenant_isolation_policy` & `pg_policy` audit | Not checked (bypassable by permissive policy) | Zero `tenant_isolation_policy`, zero non-`wp_*`, zero `PUBLIC`, `polcmd='r'` (except `_prisma_migrations`), paired `AS RESTRICTIVE` gates, `actor_role()`/`driver_task()` expression invariants, exact `16` critical restrictive gate floor |
| Effective DML & sequence privileges | Not checked (relied on `default_transaction_read_only=on`) | Attests `NOT has_any_column_privilege` (`INSERT,UPDATE,REFERENCES`), `NOT has_table_privilege` (`DELETE,TRUNCATE,TRIGGER`), `NOT has_sequence_privilege` (`USAGE,UPDATE`) for `PUBLIC`, `current_user`, and all 10 read-only groups |
| Sensitive columns | Not checked | Attests `User.password`/`tokenVersion` denied to non-identity runtime/core/scoped groups and `Pelanggan.noTelepon` denied to driver/cashier/customer read groups |
| Role membership graph (`pg_auth_members`) | `USAGE` on `$1`, no dangerous roles | Enforces all 11 groups `NOLOGIN/NOINHERIT/...`, no `ADMIN` option on `$1`, `wastepay_app_runtime` requires 4 scoped readers via `NOT USAGE` + `SET` + `NOT ADMIN`, other pool groups reject scoped reader `USAGE`/`SET` |
| Receipt provenance & anti-forgery | `EXISTS(SELECT 1 FROM wastepay_authz.cutover_receipt ...)` | Verifies `wastepay_authz` schema + table owner = `wastepay_authorizer`, `relkind = 'r'`, `FORCE RLS`, no `CREATE`, no `PUBLIC`/migration/runtime write ACL, exact `'p0-managed-readonly-v3'` + `schema_name = 'wastepay_data'` |
| Functions & `pg_default_acl` | Views/matviews only | Checks all `55` `wastepay_authz` functions (`wastepay_authorizer` owner, `search_path=pg_catalog`, zero `PUBLIC EXECUTE`), zero non-extension `SECURITY DEFINER` in `wastepay_data`/`public`, zero unsafe `pg_default_acl`, zero `m`/`f` relations |
| Pool lifetime / post-admission drift | Unbounded idle reuse | `pg-pool.ts` sets `maxUses: 100` and `maxLifetimeSeconds: 300` when attestation is active so connections re-verify periodically |
