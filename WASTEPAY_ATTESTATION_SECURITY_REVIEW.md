# WASTEPAY_ATTESTATION_SECURITY_REVIEW.md

**Independent Security Audit of Database Policy, Attestation SQL & Pool Enforcement**

---

## 1. Audited Components
- [policy.mjs](file:///data/data/com.termux/files/home/wastepay-preview-clean/src/lib/db/policy.mjs) & [policy.ts](file:///data/data/com.termux/files/home/wastepay-preview-clean/src/lib/db/policy.ts): Preserve `readonly-v1` -> `p0-readonly-v1` (`public`) and `managed-readonly-v2` -> `p0-managed-readonly-v2` (`wastepay_data`) unchanged; enforce `managed-readonly-v3` -> `p0-managed-readonly-v3` (`wastepay_data`), rejecting stale `v2`/`v1` receipts fail closed.
- [read-only-attestation.mjs](file:///data/data/com.termux/files/home/wastepay-preview-clean/src/lib/db/read-only-attestation.mjs): Implements `MANAGED_READONLY_V3_ATTESTATION_SQL` covering all `7` control domains.
- [pg-pool.ts](file:///data/data/com.termux/files/home/wastepay-preview-clean/src/lib/pg-pool.ts): Enforces `isRestrictedAuditDeployment()`, explicit `expectedGroup` allowlist, query-parameter stripping, fail-closed `unconfigured.invalid:1` fallback block (`PGHOST` protection), `options` (`default_transaction_read_only=on`, `statement_timeout=10000`, `search_path=pg_catalog,wastepay_data,pg_temp`), `maxUses: 25` / `maxLifetimeSeconds: 60` under `managed-readonly-v3`, and `verify` error suppression.

---

## 2. Verification Matrix Across All Required Security Controls

| Control Area | Enforcement Mechanism in `v3` & `pg-pool.ts` | Live PG 18.7 Evidence | Residual Limits / TOCTOU |
|---|---|---|---|
| Exact 68-table identities + missing/unexpected tables | `count(*) = 68` matching `EXPECTED_TABLES_SQL_ARRAY` + zero extra `r`/`p` relations in `wastepay_data`; zero unapproved objects in `public`/`wastepay_authz` | Scenarios `8`, `16b` passed | New migrations adding table #69 fail closed until allowlist updates |
| Additional permissive policies, tautologies & restrictive gates | Exact `180`-policy allowlist matching normalized `(schema, table, name, cmd, permissive, roles, USING, WITH CHECK)` across `wastepay_data` & `wastepay_authz`, `search_path`-invariant | Scenarios `1`, `2`, `2b`, `2c`, `3`, `4` passed | Requires PG 17 live check for `pg_get_expr` parity |
| RLS, `FORCE RLS`, owner & `BYPASSRLS` | `relrowsecurity AND relforcerowsecurity`, `relowner = 'wastepay_migration'`, zero `USAGE`/`SET` on `relowner`/`proowner`/`nspowner` or `rolbypassrls` roles | Scenarios `5`, `6`, `7`, `11c` passed | None in local PG 18.7 |
| Direct, inherited & `SET` role grants + `INHERIT`/`SET`/`ADMIN` | Strict role-membership allowlist for `current_user` & all `11` groups, transitive `admin_option=false`, `wastepay_app_runtime` requires 4 scoped readers via `NOT USAGE` + `SET` | Scenarios `11`, `11b`, `13` passed | Compromised `app_runtime_login` DB session itself can call `RESET ROLE` / `set_config` for runtime-readable rows |
| Object, column, sequence & `PUBLIC` privileges | Zero `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`/`REFERENCES`/`TRIGGER` on tables/sequences for `PUBLIC`/`current_user`/10 groups; sensitive columns (`User.password`, `Pelanggan.noTelepon`) locked | Scenarios `9`, `10`, `12`, `25` passed | None |
| `SECURITY DEFINER`, `SECURITY INVOKER`, ownership, `search_path`, default ACL | Exact `55` allowlisted `wastepay_authz` functions (`wastepay_authorizer`, `search_path=pg_catalog`, zero `PUBLIC`); zero non-extension functions executable in `public`/`wastepay_data`; global & schema `pg_default_acl` scan | Scenarios `16`, `16b`, `17`, `18`, `18b` passed | Provider-owned hosted global `pg_default_acl` (`BLOCKED`) |
| Unauthorized receipt modification & version downgrade | `wastepay_authz` + `cutover_receipt` owned by `wastepay_authorizer`, `FORCE RLS`, `schema_name='wastepay_data'`, stale `v2`/`v1` rejected | Scenarios `14`, `15` passed | None |
| Attestation error/timeout, connection reuse & TOCTOU | `.catch(() => done(new Error('Restricted database attestation failed')))`; `pg-pool/index.js:347` runs `verify` only on `isNew=true`, bounded to `maxUses: 25` & `maxLifetimeSeconds: 60` (`ALTER ROLE ... SET statement_timeout` for pooler defense) | Scenario `26b` proved mid-pool drift rejects on query #26 after `maxUses: 25` | Bounded TOCTOU window (`<= 25` uses or `<= 60s`) on already-open idle socket |
