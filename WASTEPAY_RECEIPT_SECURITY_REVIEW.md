# WASTEPAY_RECEIPT_SECURITY_REVIEW.md

**Audit of `wastepay_authz.cutover_receipt` & `p0-managed-readonly-v3` Anti-Forgery**

## 1. Trust Invariant

- Setting `WASTEPAY_CUTOVER_RECEIPT=p0-managed-readonly-v3` or `WASTEPAY_DB_POLICY_VERSION=managed-readonly-v3` in environment variables **never** suffices by itself.
- `isApprovedReadOnlyDeployment()` requires exact policy + mode + matching receipt env var, AND every database connection runs server-side `MANAGED_READONLY_V3_ATTESTATION_SQL` via `pg-pool.ts` `config.verify`.

## 2. Receipt Ownership & Schema Binding (`04_P0_04_RECEIPT_PROTECTION.sql`)

| Property | Pre-Phase 6 Draft (`02_READONLY_SECURITY.DRAFT.sql`) | Phase 6 Hardened (`04_P0_04_RECEIPT_PROTECTION.sql` + `v3`) |
|---|---|---|
| Schema `wastepay_authz` owner | `wastepay_migration` (gap: migration could alter receipts) | `wastepay_authorizer` (verified in SQL `2`) |
| `wastepay_authz` `CREATE` ACL | Granted then revoked from authorizer; `wastepay_migration` owned schema | Explicitly revoked from `PUBLIC`, `wastepay_migration`, `wastepay_authorizer`, and all runtime roles |
| Table `cutover_receipt` owner | `wastepay_migration` | `wastepay_authorizer` (`relkind = 'r'`, `ENABLE + FORCE RLS`) |
| Schema binding column | Absent (`policy_version` only) | `schema_name text NOT NULL CHECK (schema_name = 'wastepay_data')` |
| Runtime / `wastepay_migration` write ACL | Implicit via `wastepay_migration` ownership | Explicit `REVOKE ALL` from `PUBLIC` and `wastepay_migration` + all 9 runtime/scoped roles (`INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`/`REFERENCES`/`TRIGGER` attested `false`) |
| Receipt policy compatibility | Single `p0-managed-readonly-v2` string | **`p0-managed-readonly-v2` meaning preserved untouched** for `managed-readonly-v2`; new **`managed-readonly-v3`** strictly requires `p0-managed-readonly-v3` and rejects stale `p0-managed-readonly-v2` / `p0-readonly-v1` |
| Hosted activation guard | Manual flag | `04_P0_04_RECEIPT_PROTECTION.sql` requires `wastepay.local_disposable_db = 'local-test-only'`; **zero hosted/production receipts generated** |
