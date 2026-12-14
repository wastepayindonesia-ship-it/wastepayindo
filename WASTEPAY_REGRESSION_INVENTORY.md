# WASTEPAY_REGRESSION_INVENTORY.md

---

## 1. Reconciliation of 1,018 Historical vs. 87 Phase 4 vs. 306 Phase 5 Tests

### Root Cause of the 931-Test Discrepancy (`1,018` vs. `87`)
1. **Clean Publication Branch History (`security/p0-preview-clean`):** Branch `security/p0-preview-clean` was initialized as a clean-publication orphan root (`aabda3f`) and copied `src/`, `prisma/schema.prisma`, and `package.json` (`4728a0c`) from the upstream engineering tree (`b59f88d` / `hardening/p0-local`), while deliberately keeping only `7` publication-safe test files (`+ 2` `.mjs` tests and `1` Pi-added test = `10` files, `87` Vitest tests in Phase 4).
2. **Upstream Engineering Object Store (`b59f88d`):** `b59f88d` in the local git object store contains `86` executable test files (`95` entries under `tests/` including `9` SQL fixtures and test-cluster helpers). Static `it(`/`test(` calls in `b59f88d` total `818` before `.each` expansion (`~1,018` runtime test cases when `.each` tables and `82` SQL rehearsal checks in `docs/security/p0/cutover/SECURITY_REHEARSAL.json` are included).
3. **Publication Scanner Constraints (`scripts/audit-publication.py`):** `46` test files in `b59f88d` trigger `audit-publication.py`'s `contact_candidate`, `credential_uri`, or `wastepayindo` patterns (many due to synthetic `.invalid` email literals or `${RUNTIME_LOGIN}:${RUNTIME_PASSWORD}@` templates whose blob SHA-256 hashes are not registered in `scripts/publication-contact-review.json`, plus real-format phone numbers in `wa-bot-service.test.ts` / `followup-sync.test.ts` / `pelanggan-phone-sync.test.ts`).
4. **Never-Committed `test:mt-admin` Files:** `5` files referenced in `package.json` `test:mt-admin` (`page-tenant-boundary.test.ts`, `private-media.test.ts`, `driver-scope-bypass.test.ts`, `principal-permissions.test.ts`, `principal-session-binding.test.ts`) do **not** exist in any commit in the repository's git history.
5. **Vitest Configuration (`vitest.config.mjs`):** Excludes `["**/node_modules/**", "**/pi-dev/**", "**/dist/**", "**/.agents/**", "**/scratch/**", "**/*.test.mjs"]`, runs `fileParallelism: false`, `maxConcurrency: 1`. Consequently `.test.mjs` files (`audit-access.test.mjs`, `container-safety.test.mjs`) run under `node --test`, not Vitest.

---

## 2. Missing Validation Script Reconciliation (`scripts/check-tailwind-classes.mjs`)

- **Why it was missing:** `4728a0c` copied `package.json` (which defines `"check:classes": "node scripts/check-tailwind-classes.mjs"`) from the engineering branch without copying `scripts/check-tailwind-classes.mjs`.
- **Security & Publication Audit of `b59f88d:scripts/check-tailwind-classes.mjs`:** Inspected full `3,445`-byte source; `0` credentials, `0` PII/contact candidates, `0` network calls, pure read-only Tailwind v3 + WCAG AA contrast static scanner over `src/`.
- **Resolution:** Restored cleanly from `b59f88d` and executed (`node scripts/check-tailwind-classes.mjs` -> `exit 0`, `0` violations).

---

## 3. Classification of `test:mt-admin` Suites (15 Referenced in `package.json`)

| # | Referenced Suite | Status | Classification | Evidence / Disposition |
|---|---|---|---|---|
| 1 | `tests/mt-admin-gate.test.ts` | Executed (`29/29` passed) | `PRESENT` | Present since Phase 4; verifies `evaluateGate` and `MT_ADMIN_EVIDENCE.json` |
| 2 | `tests/driver-assignment.test.ts` | Executed (`30/30` passed) | `PRESENT` (Restored Phase 5) | Restored clean (`0` publication hits) from `b59f88d`; passes |
| 3 | `tests/admin-navigation-stages.test.ts` | Tested, failed (`2/5`), removed | `SUPERSEDED` | `b59f88d` asserts old broad `petugas` menu (`peta`, `survei`, `jadwal`, ...), whereas `security/p0-preview-clean` intentionally restricts `petugas` to `['driver']` |
| 4 | `tests/peta-token-security.test.ts` | Tested, failed (`1/5`), removed | `SUPERSEDED` | `b59f88d` asserts `?t=` token bypass on `/api/peta/buku-pdf`, which `src/proxy.ts` now denies (`401`) |
| 5 | `tests/p0-rls-runtime.integration.test.ts` | In `b59f88d`, not restored | `EXCLUDED` / `NOT COMPARABLE` | `b59f88d` contains `credential_uri` (`3`) & `contact_candidate` (`10`) hits under `audit-publication.py` and targets `public` schema; superseded for `wastepay_data` by Phase 5 `tests/managed-readonly-db-attestation.integration.test.ts` (`4/4` passed on PG 18.7) |
| 6 | `tests/membership-security.test.ts` | In `b59f88d`, not restored | `EXCLUDED` | `1` `contact_candidate` (`u [at] test.invalid`) unreviewed in `publication-contact-review.json` |
| 7 | `tests/auth-security.test.ts` | In `b59f88d`, not restored | `EXCLUDED` | `1` `contact_candidate` (`audit [at] example.invalid`) unreviewed in `publication-contact-review.json` |
| 8 | `tests/proxy-security.test.ts` | In `b59f88d`, not restored | `EXCLUDED` | `1` `contact_candidate` (`a [at] test.invalid`) unreviewed in `publication-contact-review.json` |
| 9 | `tests/peta-tenant-isolation.test.ts` | In `b59f88d`, not restored | `EXCLUDED` | `1` `contact_candidate` (`a [at] test.invalid`) unreviewed in `publication-contact-review.json` |
| 10 | `tests/foto-rumah-serving.test.ts` | In `b59f88d`, not restored | `EXCLUDED` | `1` `contact_candidate` (`p [at] test.invalid`) unreviewed in `publication-contact-review.json` |
| 11 | `tests/page-tenant-boundary.test.ts` | Never committed in git history | `MISSING` | Referenced in `package.json` only; absent from `b59f88d`, `hardening/p0-local`, `main` |
| 12 | `tests/private-media.test.ts` | Never committed in git history | `MISSING` | Referenced in `package.json` only; absent from all git commits |
| 13 | `tests/driver-scope-bypass.test.ts` | Never committed in git history | `MISSING` | Referenced in `package.json` only; absent from all git commits |
| 14 | `tests/principal-permissions.test.ts` | Never committed in git history | `MISSING` | Referenced in `package.json` only; absent from all git commits |
| 15 | `tests/principal-session-binding.test.ts` | Never committed in git history | `MISSING` | Referenced in `package.json` only; absent from all git commits |

---

## 4. Complete Discrepancy Classification (All 86 `b59f88d` Test Files + Phase 4/5 Tests)

### 4A. `PRESENT` & Executed Locally in Phase 5 (36 Files, `306` Unique Tests Passed)
- **Original / Phase 4 Vitest (8 files, `87` tests):** `managed-application-policy.test.ts` (`9`), `restricted-preview.test.ts` (`26`), `mt-admin-gate.test.ts` (`29`), `application-readonly-policy.test.ts` (`6`), `publication-scan.test.ts` (`4`), `kontrol-private-config.test.ts` (`5`), `private-media-dry-run.test.ts` (`6`), `local-font-assets.test.ts` (`2`).
- **Node `.mjs` (2 files, `4` tests):** `audit-access.test.mjs` (`2`), `container-safety.test.mjs` (`2`).
- **Restored Clean Unit/Security Suites from `b59f88d` (24 files, `210` tests):** `architecture-db-access.test.ts` (`9`), `blast-rt.test.ts` (`9`), `coverage.test.ts` (`7`), `data-kontrol-tenant-isolation.test.ts` (`3`), `data-kontrol.test.ts` (`9`), `driver-assignment.test.ts` (`30`), `geo.test.ts` (`16`), `jadwal.test.ts` (`6`), `kolektif.test.ts` (`3`), `laporan-security.test.ts` (`2`), `monetization-domain-fee.test.ts` (`6`), `notifications.test.ts` (`45`), `o2whero-landing-page.test.ts` (`5`), `perumahan-route-guard.test.ts` (`5`), `printable-tenant-isolation.test.ts` (`6`), `qr-scanner.test.ts` (`6`), `saas-control-tower-menu.test.ts` (`3`), `status-pelanggan.test.ts` (`6`), `subscription-commission-report.test.ts` (`4`), `sync.test.ts` (`3`), `tenant-delete-security.test.ts` (`4`), `tenant-isolation.test.ts` (`6`), `vps-portability.test.ts` (`13`), `wilayah-dedup.test.ts` (`4`).
- **Live PostgreSQL 18.7 Integration Suites (2 files, `5` tests):** `p0-full-schema.integration.test.ts` (`1`, restored from `b59f88d`), `managed-readonly-db-attestation.integration.test.ts` (`4`, created in Phase 5 for live `managed-readonly-v2` verification).

### 4B. `SUPERSEDED` (4 files in `b59f88d`)
- `tests/admin-navigation-stages.test.ts` (asserted old broad `petugas` menu before least-privilege lockdown).
- `tests/peta-token-security.test.ts` (asserted `?t=` token bypass on `/api/peta/buku-pdf` before proxy hardening).
- `tests/multi-tenant-security-complete.test.ts` (asserted `/uploads/tenants/...` public path before `private-media:v1:...` hardening).
- `tests/runtime-ddl-prohibited.test.ts` (asserted `checkSchemaReadiness` inside `src/app/api/pelanggan/[id]/route.ts` which was refactored in `4728a0c`).

### 4C. `BLOCKED` (1 file in `b59f88d` — missing migration dependency)
- `tests/rls-postgres.integration.test.ts` — Requires `prisma/migrations/20261127000000_vps_rls_hardening/migration.sql`, which is absent from `security/p0-preview-clean` (`4/10` subtests fail with `ENOENT`, `5` non-migration subtests pass). Replaced for `managed-readonly-v2` coverage by `tests/managed-readonly-db-attestation.integration.test.ts`.

### 4D. `NOT COMPARABLE` (3 files in `b59f88d`)
- `tests/cutover-tooling.test.ts` — Tests `scripts/cutover/*.mjs` & `docs/security/p0/cutover/01_SCHEMA_PARITY.DRAFT.sql` (engineering cutover generator package not published to `security/p0-preview-clean`).
- `tests/existing-database-audit.test.ts` — Tests `scripts/audit-existing-database.mjs` (absent from `security/p0-preview-clean`).
- `tests/test_publication_audit.py` — Pytest fixture targeting publication scanner (superseded on this branch by `tests/publication-scan.test.ts`, plus `contact_candidate` hits).

### 4E. `EXCLUDED` (46 files in `b59f88d` — Publication Scanner Hits)
All `46` remaining `b59f88d` test files trigger `audit-publication.py` (`contact_candidate`, `credential_uri`, or `wastepayindo` matches) without `publication-contact-review.json` entries:
- `auth-login-tenant-fallback.test.ts`, `auth-security.test.ts`, `b9-credential-isolation.test.ts`, `backend-core-services.test.ts`, `backend-modules-hardening.test.ts`, `backfill-migration.test.ts`, `brand-white-label.test.ts`, `bukti-bayar-serving.test.ts`, `commercial-p0-fixes.test.ts`, `d3-identity-admin.test.ts`, `daftar-tenant-isolation.test.ts`, `followup-sync.test.ts`, `foto-rumah-serving.test.ts`, `google-contacts.test.ts`, `komplain-auto-dispatch.test.ts`, `komplain-notif-idempotency.test.ts`, `login-phone-exact-match.test.ts`, `master-data-tenant-isolation.test.ts`, `membership-security.test.ts`, `notifikasi-retry.test.ts`, `p0-payment-export-route-marketplace.test.ts`, `p0-rls-runtime.integration.test.ts`, `payment-approval-security.test.ts`, `pelanggan-phone-sync.test.ts`, `pelanggan-status.test.ts`, `pelanggan-superadmin-tenant-failclosed.test.ts`, `pelanggan-tenant-resolution.test.ts`, `pengaduan-wa-and-api.test.ts`, `perumahan-api.test.ts`, `perumahan-estate-audit.test.ts`, `perumahan-unit-privacy.test.ts`, `peta-tenant-isolation.test.ts`, `phase0-isolation-and-plans.test.ts`, `pickup-insidental-cash-register-and-forward.test.ts`, `proximity.test.ts`, `proxy-security.test.ts`, `public-sync-containment.test.ts`, `security-routes.test.ts`, `shopee-affiliate-marketplace.test.ts`, `sync-master-driver-privacy.test.ts`, `tenant-create-isolation.test.ts`, `tenant-estate-scope-security.test.ts`, `tenant-settings-dual-wa.test.ts`, `unit.test.ts`, `vercel-supabase-readiness.test.ts`, `wa-bot-service.test.ts`, `wa-security-and-autoreply.test.ts`, `wastepay-unified-commission.test.ts` (note: `48` filenames listed across `EXCLUDED` + `test_publication_audit.py` already in `4D`).

### 4F. `MISSING` (5 files referenced in `package.json` `test:mt-admin`, absent from all commits)
- `tests/page-tenant-boundary.test.ts`, `tests/private-media.test.ts`, `tests/driver-scope-bypass.test.ts`, `tests/principal-permissions.test.ts`, `tests/principal-session-binding.test.ts`.

---

## 5. Application Module Verification & Commission Invariant (18 Modules)

| # | Module | Implementation Location(s) | Verification Status in Phase 5 |
|---|---|---|---|
| 1 | Authentication & session | `src/lib/auth.ts`, `src/lib/server/identity-store.ts`, `src/app/api/auth/*` | Static `tsc`/`eslint`/build + `architecture-db-access.test.ts` + `managed-application-policy.test.ts` (auth exceptions); `auth-security.test.ts` `EXCLUDED` |
| 2 | Multi-tenant membership | `src/lib/tenant/context-service.ts`, `src/lib/rbac.ts` | Verified in `tsc`/`eslint`/build; `membership-security.test.ts` `EXCLUDED` |
| 3 | Tenant management | `src/app/api/core/tenants/*`, `src/lib/tenant/*` | `tenant-isolation.test.ts` (`6/6`), `tenant-delete-security.test.ts` (`4/4`) passed |
| 4 | Mitra management | `src/app/api/core/mitra/*`, `src/app/mitra-dashboard/page.tsx` | Verified in `tsc`/`eslint`/build; `mitra` quota tests in `EXCLUDED` (`wastepay-unified-commission.test.ts`) |
| 5 | Pelanggan | `src/app/api/pelanggan/*`, `src/lib/pelanggan-status.ts` | `status-pelanggan.test.ts` (`6/6`), `kolektif.test.ts` (`3/3`), `wilayah-dedup.test.ts` (`4/4`), `coverage.test.ts` (`7/7`), `blast-rt.test.ts` (`9/9`) passed |
| 6 | WastePay Perumahan | `src/app/api/perumahan/*`, `src/lib/perumahan.ts` | `perumahan-route-guard.test.ts` (`5/5`) passed |
| 7 | Estate & unit | `src/app/api/perumahan/[id]/unit/*`, `src/lib/tenant/rls-client.ts` | `perumahan-route-guard.test.ts` (`5/5`) + `managed-application-policy.test.ts` estate/RLS binding passed |
| 8 | Billing & invoices | `src/app/api/tagihan/*`, `src/lib/invoice.ts`, `src/lib/tagihan.ts` | `printable-tenant-isolation.test.ts` (`6/6`) passed |
| 9 | Payment verification | `src/app/api/pembayaran/*`, `src/app/kasir/page.tsx` | `POST /api/pembayaran` read-only denial & Kasir read-only UI verified in `managed-application-policy.test.ts`; `payment-approval-security.test.ts` `EXCLUDED` |
| 10 | Commission rules (`5%` partner / `10%` WastePay) | `src/lib/commission.ts` (`DEFAULT_COMMISSION_MITRA = 5`, `DEFAULT_COMMISSION_WASTEPAY = 10`, `officialRateForNewCommission`) | **Business rule preserved untouched** (`src/lib/commission.ts` lines 3–27 verified: `5%` MITRA, `10%` WASTEPAY, fail-closed on historical override mismatch); `monetization-domain-fee.test.ts` (`6/6`) & `subscription-commission-report.test.ts` (`4/4`) passed; `wastepay-unified-commission.test.ts` `EXCLUDED` (`contact_candidate` hits) |
| 11 | Driver assignment | `src/lib/server/driver-assignment.ts`, `src/lib/server/driver-task-handlers.ts`, `src/app/driver/page.tsx` | `driver-assignment.test.ts` (`30/30`) + `managed-application-policy.test.ts` passed |
| 12 | Pickup control | `src/app/api/pickup/*`, `src/app/api/admin/pickup/*`, `src/lib/pickup-helpers.ts` | Verified in `tsc`/`eslint`/build; `pickup-insidental` test `EXCLUDED` |
| 13 | Customer data privacy | `src/lib/data-kontrol-service.ts`, `src/lib/server/kontrol-private-config.ts`, `src/lib/server/customer-projection.ts` | `kontrol-private-config.test.ts` (`5/5`), `data-kontrol.test.ts` (`9/9`), `data-kontrol-tenant-isolation.test.ts` (`3/3`), `sync.test.ts` (`3/3`) passed |
| 14 | Private media access | `src/lib/server/private-media.ts`, `src/app/api/pembayaran/[id]/bukti/route.ts`, `src/app/uploads/[...path]/route.ts` | `private-media-dry-run.test.ts` (`6/6`) passed; `tests/private-media.test.ts` `MISSING` |
| 15 | Marketplace | `src/app/api/marketplace/*`, `src/lib/marketplace/*` | Verified in `tsc`/`eslint`/build; `shopee-affiliate-marketplace.test.ts` `EXCLUDED` |
| 16 | Reporting | `src/app/api/laporan/*`, `src/lib/laporan.ts` | `laporan-security.test.ts` (`2/2`) + `printable-tenant-isolation.test.ts` (`6/6`) passed |
| 17 | Worker & cron | `deploy/run-billing-job.mjs`, `src/app/api/cron/billing/*`, `src/lib/notifications.ts` | `vps-portability.test.ts` (`13/13`), `container-safety.test.mjs` (`2/2`), `notifications.test.ts` (`45/45`) passed |
| 18 | Core administration | `src/app/api/core/*`, `src/app/platform/page.tsx`, `src/lib/admin-navigation.ts` | `saas-control-tower-menu.test.ts` (`3/3`) passed |
