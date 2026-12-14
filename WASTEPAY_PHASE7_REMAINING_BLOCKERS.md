# WASTEPAY_PHASE7_REMAINING_BLOCKERS.md

**Unresolved Phase 7 Blockers Preventing Staging / Production `GO`**

1. **`BLOCKED` — PostgreSQL 17 Parity Execution (`COMPAT-PG17`):**
   - Local Termux (`aarch64-unknown-linux-android`) provides only `PostgreSQL 18.7`. Live execution of [pg17-verification-kit](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/README.md) on a real isolated `PostgreSQL 17.x` engine is mandatory before staging or production approval (`pg_get_expr()` output parity across `180` policies must be empirically confirmed on PG 17).
2. **`OPEN / BLOCKED` — `MT-ADMIN` Release Gate (`12/12` Groups `OPEN`, Exit Code `1`):**
   - Zero independent T4 reviewer evidence exists in [MT_ADMIN_EVIDENCE.json](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/MT_ADMIN_EVIDENCE.json); `node scripts/check-mt-admin-gate.mjs` exits `1`.
   - Same-PR validator modification risk (`.github/workflows/mt-admin-gate.yml` reading PR-controlled gate script & evidence JSON) requires GitHub branch protection, `CODEOWNERS`, and trusted-base evaluation before enforcement.
3. **`BLOCKED` — Hosted Provider-Owned Global & Schema `pg_default_acl` (`P0-05`):**
   - Non-superuser migration roles cannot execute `ALTER DEFAULT PRIVILEGES FOR ROLE postgres / supabase_admin` on managed Supabase PostgreSQL without project-owner / provider intervention ([WASTEPAY_PROVIDER_ACL_RESOLUTION_PLAN.md](file:///data/data/com.termux/files/home/wastepay-preview-clean/WASTEPAY_PROVIDER_ACL_RESOLUTION_PLAN.md)).
4. **`OPEN / INCOMPLETE` — Remaining `33` Excluded `b59f88d` Suites & `10` Unrecovered `package.json` `test:mt-admin` References:**
   - `46` of `86` `b59f88d` suites are active (`31` prior + `15` Phase 7 synthetic recoveries) plus `5` newly authored `test:mt-admin` replacement suites (`driver-scope-bypass`, `page-tenant-boundary`, `principal-permissions`, `principal-session-binding`, `private-media`).
   - `33` `b59f88d` suites remain `EXCLUDED` (WA/phone PII or pre-lockdown contracts), `4` `SUPERSEDED`, `1` `BLOCKED` (`rls-postgres.integration.test.ts`), and `2` `NOT COMPARABLE`; `npm run test:mt-admin` itself still references `10` excluded/superseded paths in `package.json`.
5. **`BLOCKED` — Bounded `pg-pool` TOCTOU & Hosted Transaction Pooler Verification:**
   - Under `managed-readonly-v3`, `pg-pool.ts` bounds drift via `maxUses: 25`, `maxLifetimeSeconds: 60`, `revalidateCheckouts: 5`, and `revalidateMs: 1000`, leaving a bounded inter-checkout window (`<= 5` checkouts / `<= 1s`); real Supavisor/PgBouncer (`6543`) staging parity remains unverified.
6. **`LOCKED` — Hosted Cutover, Principal Provisioning & Mutation Workflows:**
   - All `6` hosted principals, database migrations, `p0-managed-readonly-v3` hosted receipt, payment mutations, driver completion, cashier actions, and WhatsApp blasts remain unactivated (`0` remote actions).
