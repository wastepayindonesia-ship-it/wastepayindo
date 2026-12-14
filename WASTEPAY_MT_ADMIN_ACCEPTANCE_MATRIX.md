# WASTEPAY_MT_ADMIN_ACCEPTANCE_MATRIX.md

**Phase 7 Acceptance Evidence Matrix — All `12` `MT-ADMIN` Evidence Groups (`OPEN`, Gate Exit Code `1`)**

---

All `12` groups in [MT_ADMIN_EVIDENCE.json](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/MT_ADMIN_EVIDENCE.json) remain strictly **`OPEN`**. Zero `PASS` states, reviewer identities, or T4 artifacts were fabricated, and zero of the six principal workflows were activated.

---

## 1. Group-by-Group Acceptance Analysis

### 1. `identity-membership-session` (`OPEN`)
- **Acceptance Requirement:** Verified active `TenantMembership`, fail-closed legacy `User.tenantId` fallback disabled, strict session/tokenVersion/`customerId` binding, and invalidation on deactivation/role change.
- **Relevant Source Files:** `src/lib/auth.ts`, `src/lib/server/identity-store.ts`, `src/lib/tenant/context-service.ts`, `src/lib/rbac.ts`.
- **Required Test Evidence:** T4 authenticated login, revocation (`revokeSessions`), role downgrade, and missing/inactive `TenantMembership` checks against isolated disposable DB.
- **Current Implementation Status:** Implemented fail-closed in `src/lib/auth.ts` & `identity-store.ts`; covered locally by `principal-session-binding.test.ts`, `d3-identity-admin.test.ts`, `managed-application-policy.test.ts`, and PG 18.7 `app_identity_login` column checks.
- **Missing Dependencies:** Live staging PostgreSQL 17 identity DB + T4 end-to-end auth session test + independent reviewer sign-off; legacy `auth-security.test.ts` / `membership-security.test.ts` remain `EXCLUDED`.
- **Local Verification Procedure:** `WASTEPAY_RLS_TEST=1 node ./node_modules/vitest/vitest.mjs run tests/principal-session-binding.test.ts tests/d3-identity-admin.test.ts`.
- **Staging Verification Procedure:** Execute session creation, tokenVersion increment, membership deactivation, and tenant reassignment checks against isolated staging PG 17 `app_identity_login`.
- **Security Impact:** Prevents stale JWT role/tenant hijacking and orphaned-user fallback into wrong tenants.

### 2. `six-distinct-principals` (`OPEN`)
- **Acceptance Requirement:** Six distinct principals (`superadmin`, `admin`, `operasional`, `kasir`, `petugas`, `pelanggan`), zero hierarchy inheritance for `operasional`/`pelanggan`, and strict DB credential separation (`runtime`, `identity`, `admin`, `core`, `worker`, `migration`).
- **Relevant Source Files:** `src/lib/rbac.ts`, `src/lib/db/clients.ts`, `prisma.config.ts`, `src/lib/pg-pool.ts`, `src/lib/tenant/rls-client.ts`.
- **Required Test Evidence:** Positive and negative authorization & DB principal isolation evidence across all 6 principals and 5 runtime DB login roles.
- **Current Implementation Status:** Implemented and verified locally via `principal-permissions.test.ts`, `b9-credential-isolation.test.ts`, `architecture-db-access.test.ts`, and PG 18.7 5-group admission checks.
- **Missing Dependencies:** Live staging principal logins (`0` activated), staging PG 17 parity, and T4 verification.
- **Local Verification Procedure:** Run `principal-permissions.test.ts`, `b9-credential-isolation.test.ts`, and `managed-readonly-db-attestation.integration.test.ts`.
- **Staging Verification Procedure:** Provision 6 non-privileged staging DB roles (`03_P0_03` role graph) and verify cross-group `SET ROLE` denial (`42501`) and `actor_role()` binding.
- **Security Impact:** Eliminates shared-credential blast radius and horizontal privilege escalation.

### 3. `restricted-database-rls` (`OPEN`)
- **Acceptance Requirement:** Private schema `wastepay_data` (`68` tables owned by `wastepay_migration`), `FORCE RLS`, paired `wp_*_allow` + `AS RESTRICTIVE` `*_gate` policies (`180` total), effective read-only ACLs, `wastepay_authorizer`-owned `cutover_receipt`, and `p0-managed-readonly-v3` attestation.
- **Relevant Source Files:** `src/lib/db/read-only-attestation.mjs`, `src/lib/db/policy.mjs`, `src/lib/pg-pool.ts`, `docs/security/p0/local-remediation/*`.
- **Required Test Evidence:** Live `00`–`06` remediation, 26+ adversarial vectors, `maxUses=25` / checkout drift quarantine, and `90` rollback on **PostgreSQL 17**.
- **Current Implementation Status:** Passes `8/8` live tests on disposable **PostgreSQL 18.7** (`WASTEPAY_RLS_TEST=1`), with Phase 7 hardening (`IND-01`..`IND-11`).
- **Missing Dependencies:** **PostgreSQL 17** live verification (`COMPAT-PG17` `BLOCKED`), staging Supavisor/PgBouncer port `6543` testing, and hosted `P0-05` provider `pg_default_acl` audit.
- **Local Verification Procedure:** `WASTEPAY_RLS_TEST=1 node ./node_modules/vitest/vitest.mjs run tests/managed-readonly-db-attestation.integration.test.ts`.
- **Staging Verification Procedure:** Run [pg17-verification-kit](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/README.md) on isolated PG 17, inspect staging `pg_default_acl`, apply approved cutover SQL, and verify `POSTFLIGHT_OK`.
- **Security Impact:** Primary multi-tenant database isolation and anti-forgery boundary.

### 4. `bidirectional-resource-ownership` (`OPEN`)
- **Acceptance Requirement:** Parent-child joins strictly bind `tenantId` plus estate/assignment/customer ownership (`House` <-> `Estate`, `Tagihan` <-> `Pelanggan`, `Pembayaran` <-> `Tagihan`, `Pengangkutan` <-> `Jadwal`/`Rute`).
- **Relevant Source Files:** `src/app/api/perumahan/[id]/unit/route.ts`, `src/app/api/pembayaran/route.ts`, `src/app/api/pembayaran/[id]/bukti/route.ts`, `docs/security/p0/local-remediation/01_P0_01_RLS_POLICY_REMEDIATION.sql` (`row_*` helpers).
- **Required Test Evidence:** Cross-tenant and cross-estate parent/child mismatch rejection in API handlers and live PG 17 RLS helpers.
- **Current Implementation Status:** Verified locally in `tenant-isolation.test.ts`, `tenant-estate-scope-security.test.ts`, `master-data-tenant-isolation.test.ts`, `perumahan-unit-privacy.test.ts`, and PG 18.7 `row_*` functions.
- **Missing Dependencies:** Live staging PG 17 API-to-DB integration execution and T4 sign-off.
- **Local Verification Procedure:** Run `tenant-estate-scope-security.test.ts`, `master-data-tenant-isolation.test.ts`, and `perumahan-unit-privacy.test.ts`.
- **Staging Verification Procedure:** Execute bidirectional A/B and wrong-estate join requests against staging PG 17 read-only deployment.
- **Security Impact:** Blocks cross-tenant/cross-estate foreign-key attachment and IDOR leaks.

### 5. `active-assignment-minimum-dto` (`OPEN`)
- **Acceptance Requirement:** Driver (`petugas`) sees only active `terjadwal` assignment for today (`Asia/Jakarta`) in assigned estate/route, using minimum non-PII DTO (excluding `Pelanggan.noTelepon` and financial history).
- **Relevant Source Files:** `src/lib/server/driver-assignment.ts`, `src/app/api/pengangkutan/*`, `src/app/driver/page.tsx`.
- **Required Test Evidence:** API/DTO tests + DB column ACL proof (`Pelanggan.noTelepon` `42501`) + assignment-state change tests.
- **Current Implementation Status:** Covered locally by `driver-assignment.test.ts` (`30`), `driver-scope-bypass.test.ts` (`3`), `sync-master-driver-privacy.test.ts` (`5`), `perumahan-unit-privacy.test.ts`, and PG 18.7 Scenarios 24–25.
- **Missing Dependencies:** Live T4 staging verification and driver browser/API audit (driver completion workflow remains unactivated).
- **Local Verification Procedure:** Run `driver-assignment.test.ts` and `driver-scope-bypass.test.ts`.
- **Staging Verification Procedure:** Authenticate staging driver login, confirm `0` unassigned/completed rows and absence of `noTelepon` in response & SQL ACLs.
- **Security Impact:** Prevents bulk customer phone PII scraping and off-route tracking.

### 6. `api-crud-bulk-search` (`OPEN`)
- **Acceptance Requirement:** Tenant-isolated list/detail/search/create/edit/delete/bulk APIs and fail-closed `superadmin` scoping (never falling back to arbitrary tenant).
- **Relevant Source Files:** `src/proxy.ts` (`API_ROLE_MAP`), `src/app/api/pelanggan/*`, `src/app/api/komplain/*`, `src/app/api/core/*`.
- **Required Test Evidence:** Full API CRUD/bulk/search cross-tenant matrix with negative status verification (`401`/`403`/`404`) against staging DB.
- **Current Implementation Status:** Covered locally via `pelanggan-superadmin-tenant-failclosed.test.ts` (`14`), `tenant-create-isolation.test.ts` (`2`), `tenant-delete-security.test.ts` (`4`), and `master-data-tenant-isolation.test.ts` (`28`).
- **Missing Dependencies:** Live staging HTTP + PG 17 integration test matrix and T4 sign-off.
- **Local Verification Procedure:** Run the four suites above under `vitest`.
- **Staging Verification Procedure:** Run Tenant A vs B API search/filter/create/delete probes against staging read-only preview.
- **Security Impact:** Prevents cross-tenant bulk mutations and unscoped `superadmin` data reads.

### 7. `dashboard-navigation-direct-routing` (`OPEN`)
- **Acceptance Requirement:** Role-locked navigation menus (`petugas` -> `/driver` only) paired with direct URL and API enforcement in `src/proxy.ts` and private cache headers.
- **Relevant Source Files:** `src/proxy.ts`, `src/lib/admin-navigation.ts`, `src/lib/rbac.ts`, `src/app/{driver,kasir,operasional,portal,platform}/page.tsx`.
- **Required Test Evidence:** Live Playwright/DevTools UI + direct URL HTTP audit across all 6 principals, signed-out redirects, and unknown host `421`.
- **Current Implementation Status:** Covered locally by `page-tenant-boundary.test.ts`, `saas-control-tower-menu.test.ts`, `restricted-preview.test.ts`, and `managed-application-policy.test.ts`; `admin-navigation-stages.test.ts` (`SUPERSEDED`).
- **Missing Dependencies:** Live browser E2E verification (`github-vps test-ui` or staging Playwright) against running preview + T4 review.
- **Local Verification Procedure:** Run `page-tenant-boundary.test.ts` and `saas-control-tower-menu.test.ts`.
- **Staging Verification Procedure:** Execute 6-principal Playwright navigation and direct-URL crawl against staging preview URL.
- **Security Impact:** Prevents hidden-UI privilege creep via direct URL navigation.

### 8. `billing-commission-reporting` (`OPEN`)
- **Acceptance Requirement:** Scoped billing/invoices, read-only payment lock (`POST /api/pembayaran` -> `403`), reporting isolation, and preserved `5%` MITRA / `10%` WASTEPAY commission invariant.
- **Relevant Source Files:** `src/lib/commission.ts`, `src/app/api/pembayaran/route.ts`, `src/app/api/pembayaran/[id]/route.ts`, `src/lib/laporan.ts`.
- **Required Test Evidence:** Commission split tests, atomic claim/409 tests, read-only `403` enforcement, and staging read-only billing verification.
- **Current Implementation Status:** Covered locally by `payment-approval-security.test.ts` (`7`), `wastepay-unified-commission.test.ts` (`4`), `monetization-domain-fee.test.ts` (`6`), `subscription-commission-report.test.ts` (`4`), `laporan-security.test.ts` (`2`), `printable-tenant-isolation.test.ts` (`6`), and `managed-application-policy.test.ts`.
- **Missing Dependencies:** Live staging read-only billing/report verification and T4 sign-off (payment execution workflows remain disabled).
- **Local Verification Procedure:** Run the suites above under `vitest`.
- **Staging Verification Procedure:** Verify staging read-only preview serves scoped billing reports while denying all payment mutations (`403`).
- **Security Impact:** Protects financial ledger accuracy and prevents unauthorized payment state transitions.

### 9. `private-media-export-cache` (`OPEN`)
- **Acceptance Requirement:** Opaque `private-media:v1:...` tenant-bound storage, legacy `/uploads` denied (`404`), private bucket enforcement, and `Cache-Control: private, no-store` on sensitive responses.
- **Relevant Source Files:** `src/lib/server/private-media.ts`, `src/app/uploads/[...path]/route.ts`, `src/app/api/pembayaran/[id]/bukti/route.ts`, `src/app/api/pelanggan/[id]/foto/route.ts`.
- **Required Test Evidence:** Media ACL unit/route tests + staging HTTP header & storage bucket privacy inspection.
- **Current Implementation Status:** Covered locally by `private-media.test.ts`, `private-media-dry-run.test.ts`, `audit-access.test.mjs`, `kontrol-private-config.test.ts`, `data-kontrol.test.ts`, and `vps-portability.test.ts`.
- **Missing Dependencies:** Live staging object-storage ACL check and T4 HTTP cache/header inspection.
- **Local Verification Procedure:** Run `private-media.test.ts`, `private-media-dry-run.test.ts`, and `node --test tests/audit-access.test.mjs`.
- **Staging Verification Procedure:** Verify staging `/uploads/*` returns `404` and authorized `/api/pembayaran/[id]/bukti` returns `private, no-store` with cross-tenant `404`.
- **Security Impact:** Prevents unauthenticated or cross-tenant receipt/photo enumeration and CDN caching leaks.

### 10. `cross-tenant-regressions` (`OPEN`)
- **Acceptance Requirement:** Full multi-tenant regression suite green with reconciled exclusion accounting and zero weakened security assertions.
- **Relevant Source Files:** `tests/*`, `WASTEPAY_REGRESSION_RECOVERY_MATRIX.md`.
- **Required Test Evidence:** Clean execution of all active suites plus CI reconciliation of any remaining staging-only phone/WA tests.
- **Current Implementation Status:** `56` local suites active (`46` of `86` `b59f88d` suites + `10` new/replacement suites); `33` `b59f88d` suites remain `EXCLUDED` (`4` superseded, `1` blocked, `2` not comparable).
- **Missing Dependencies:** PG 17 integration pass (`COMPAT-PG17`) and T4 reconciliation review of excluded WA/phone suites.
- **Local Verification Procedure:** `WASTEPAY_RLS_TEST=1 node ./node_modules/vitest/vitest.mjs run` + `node --test tests/audit-access.test.mjs tests/container-safety.test.mjs`.
- **Staging Verification Procedure:** Execute full Vitest + PG 17 integration suite inside isolated CI/staging container.
- **Security Impact:** Prevents silent cross-tenant regressions across releases.

### 11. `protected-preview-safety` (`OPEN`)
- **Acceptance Requirement:** Fail-closed Preview (`audit`, `application-shell`, incomplete activation, payment/WA/cron denials, no DB secrets/host leakage in errors/builds).
- **Relevant Source Files:** `src/lib/deployment-access.ts`, `src/proxy.ts`, `src/lib/pg-pool.ts`, `src/lib/data-kontrol-service.ts`, `deploy/run-billing-job.mjs`.
- **Required Test Evidence:** Unit policy checks, isolated `audit` build, container safety check, and live protected Preview HTTP probe.
- **Current Implementation Status:** Verified locally via `restricted-preview.test.ts` (`26`), `managed-application-policy.test.ts` (`10`), `vps-portability.test.ts` (`13`), `container-safety.test.mjs` (`2`), `audit-publication.py`, and isolated `next build`.
- **Missing Dependencies:** Live protected staging/Preview deployment verification by T4 reviewer.
- **Local Verification Procedure:** Run `restricted-preview.test.ts`, `container-safety.test.mjs`, and `WASTEPAY_DEPLOYMENT_MODE=audit` `next build`.
- **Staging Verification Procedure:** Boot isolated staging Preview container with read-only attestation and confirm mutations/jobs return `403`/`503`.
- **Security Impact:** Ensures non-production previews never expose mutable endpoints or live credentials.

### 12. `owner-live-audit` (`OPEN`)
- **Acceptance Requirement:** Independent live security audit and owner sign-off recorded in a branch-protected, non-self-modifiable CI release gate.
- **Relevant Source Files:** `.github/workflows/mt-admin-gate.yml`, `scripts/check-mt-admin-gate.mjs`, `docs/security/p0/MT_ADMIN_EVIDENCE.json`, `docs/security/p0/MULTI_TENANT_ADMIN_GATE.md`.
- **Required Test Evidence:** Signed T4 review artifacts (`reviewedBy`, exact `40`-char commit SHA, `failed: 0`, `skipped: 0`) verified by protected CI (`CODEOWNERS` + branch protection).
- **Current Implementation Status:** Gate validator tested (`mt-admin-gate.test.ts` `29/29`); `check-mt-admin-gate.mjs` deterministically exits `1` (`12/12` `OPEN`). PR workflow bypass risk documented in `WASTEPAY_PHASE7_REMAINING_BLOCKERS.md`.
- **Missing Dependencies:** GitHub branch protection + `CODEOWNERS` configuration on `.github/workflows/`, `scripts/check-mt-admin-gate.mjs`, and `docs/security/p0/`, plus independent T4 owner audit.
- **Local Verification Procedure:** `node scripts/check-mt-admin-gate.mjs` (must exit `1` while `OPEN`) and `mt-admin-gate.test.ts`.
- **Staging Verification Procedure:** Run protected CI status check on trusted base branch after T4 owner audit completes.
- **Security Impact:** Prevents unreviewed or self-approved promotion to staging/production.
