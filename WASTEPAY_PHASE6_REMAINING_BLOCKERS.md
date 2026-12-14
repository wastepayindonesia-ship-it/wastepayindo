# WASTEPAY_PHASE6_REMAINING_BLOCKERS.md

**Unresolved Release Blockers & Independent Control Recommendations**

1. **BLOCKED — PostgreSQL 17 Compatibility Unverified Locally (`COMPAT-PG17`):**
   - Local environment provides only PostgreSQL `18.7`. Hosted PostgreSQL `17.x` parity has NOT been executed locally. Until the local remediation SQL (`00`–`06`), `MANAGED_READONLY_V3_ATTESTATION_SQL`, and 26 adversarial scenarios execute on a disposable PostgreSQL `17.x` cluster, staging and production remain `NO-GO`.
2. **BLOCKED / OPEN — `MT-ADMIN` Release Gate (`12/12` Evidence Groups `OPEN`, Exit Code `1`):**
   - `identity-membership-session`, `six-distinct-principals`, `restricted-database-rls`, `bidirectional-resource-ownership`, `active-assignment-minimum-dto`, `api-crud-bulk-search`, `dashboard-navigation-direct-routing`, `billing-commission-reporting`, `private-media-export-cache`, `cross-tenant-regressions`, `protected-preview-safety`, and `owner-live-audit` all remain `OPEN` with zero T4 reviewers or verified acceptance artifacts.
3. **BLOCKED — PR-Controlled Validator Bypass Risk (`.github/workflows/mt-admin-gate.yml`):**
   - `.github/workflows/mt-admin-gate.yml` runs `scripts/check-mt-admin-gate.mjs` and reads `docs/security/p0/MT_ADMIN_EVIDENCE.json` from the checked-out PR commit (`pull_request`). A contributor modifying the workflow, gate script, and evidence JSON inside the same PR could bypass checks unless protected.
   - **Recommended independent controls:** Evaluate gate evidence from protected `base`/`main` branch or signed external CI artifacts (`pull_request_target` reading validator scripts solely from trusted `main`, never executing untrusted PR code), enforce `CODEOWNERS` mandatory security review on `.github/workflows/`, `scripts/check-mt-admin-gate.mjs`, and `docs/security/p0/`, enable GitHub branch protection with required status checks + minimum 2 approvals + dismiss stale reviews, and bind T4 evidence hashes to exact commit SHAs.
4. **MISSING — 5 Never-Committed `package.json` `test:mt-admin` Files & `48` Publication-Excluded Suites:**
   - `page-tenant-boundary.test.ts`, `private-media.test.ts`, `driver-scope-bypass.test.ts`, `principal-permissions.test.ts`, and `principal-session-binding.test.ts` never existed in git history, and `48` `b59f88d` suites remain excluded by `scripts/audit-publication.py` rules.
5. **BLOCKED — Provider-Owned Hosted `pg_default_acl` (`supabase_admin` / `postgres`):**
   - On managed Supabase PostgreSQL, non-superuser cutover executors typically lack `SET` on `postgres`/`supabase_admin` to run `ALTER DEFAULT PRIVILEGES FOR ROLE ...`. Must be explicitly audited/remediated during provider coordination (`05_P0_05_FUNCTION_DEFAULT_ACL.sql` reports a deterministic notice).
6. **BLOCKED — Six Inactive Runtime/Service Principals & Unactivated Workflows:**
   - Hosted database principals, mutations (`POST /api/pembayaran`, driver completion, cashier actions, WA blasts), and deployments remain intentionally locked and unactivated.
