# WASTEPAY_REGRESSION_RECOVERY_MATRIX.md

**Phase 7 Historical 86-File Regression Reconciliation, Synthetic Recovery & `test:mt-admin` Mapping**

---

## 1. Exact Accounting Over All `86` `b59f88d` JS/TS Test Suites

In local upstream engineering commit `b59f88d:tests/` (`95` total files = `86` JS/TS `.test.ts` suites + `1` `tests/test_publication_audit.py` + `8` helpers/SQL fixtures):

| Category | Count | Details |
|---|---|---|
| **`PRESENT` (Prior Phase 4/5)** | `31` | `6` original clean-branch + `24` Phase 5 clean restored + `1` `p0-full-schema.integration.test.ts` |
| **`RECOVERED` (Phase 7 Commit `a7bcbe9`)** | `12` | Sanitized synthetic-fixture recoveries (`129` tests) |
| **`RECOVERED` (Phase 7 Working Tree)** | `3` | `payment-approval-security.test.ts` (`7`), `perumahan-unit-privacy.test.ts` (`4`), `wastepay-unified-commission.test.ts` (`4`) = `15` tests |
| **`SUPERSEDED`** | `4` | `admin-navigation-stages.test.ts`, `peta-token-security.test.ts`, `multi-tenant-security-complete.test.ts`, `runtime-ddl-prohibited.test.ts` |
| **`BLOCKED`** | `1` | `rls-postgres.integration.test.ts` (requires absent `prisma/migrations/20261127000000_vps_rls_hardening/migration.sql`) |
| **`NOT COMPARABLE`** | `2` | `cutover-tooling.test.ts`, `existing-database-audit.test.ts` (target unpublished `scripts/cutover/*.mjs` and `scripts/audit-existing-database.mjs`) |
| **`EXCLUDED` (Remaining)** | `33` | Excluded by `audit-publication.py` (`contact_candidate` / `credential_uri`) or incompatible with `security/p0-preview-clean`'s stricter lockdown contracts |
| **Total `b59f88d` `.test.ts` Suites** | **`86`** | **`31 + 12 + 3 + 4 + 1 + 2 + 33 = 86` (exact partition, zero overlap)** |

### Additional Suites Added on `security/p0-preview-clean` (Not in `b59f88d`)
- **`3` Phase 4/5 Vitest Suites:** `restricted-preview.test.ts`, `managed-application-policy.test.ts`, `managed-readonly-db-attestation.integration.test.ts`.
- **`5` Phase 7 `test:mt-admin` Synthetic Replacement Suites:** `driver-scope-bypass.test.ts`, `page-tenant-boundary.test.ts`, `principal-permissions.test.ts`, `principal-session-binding.test.ts`, `private-media.test.ts` (`14` tests total across the `5` suites).
- **`2` Node `.mjs` Suites:** `audit-access.test.mjs`, `container-safety.test.mjs`.
- **Total Active Local Test Suites:** `54` Vitest `.test.ts` suites + `2` Node `.test.mjs` suites = **`56` active suites**.

---

## 2. Original-to-Replacement Mapping (`15` Recovered `b59f88d` Suites + `5` Missing `test:mt-admin` Suites)

### 2A. `15` Recovered `b59f88d` Suites (Synthetic Fixtures Only; Zero Assertions Weakened)

| # | Original `b59f88d` Suite | Phase 7 Replacement Suite | Synthetic Sanitization & Preserved Assertions |
|---|---|---|---|
| 1 | `tests/b9-credential-isolation.test.ts` | `tests/b9-credential-isolation.test.ts` | Replaced dummy loopback password URIs with synthetic non-credential loopback URIs (`credential_uri` clean); preserved all 14 role-isolation assertions |
| 2 | `tests/master-data-tenant-isolation.test.ts` | `tests/master-data-tenant-isolation.test.ts` | Synthetic `*-synthetic` email tokens & `0000000001` phone placeholders (`28` tests) |
| 3 | `tests/d3-identity-admin.test.ts` | `tests/d3-identity-admin.test.ts` | Replaced 3 `.invalid` email literals with `-synthetic` tokens (`20` tests) |
| 4 | `tests/tenant-estate-scope-security.test.ts` | `tests/tenant-estate-scope-security.test.ts` | Replaced `.invalid` email literal with `-synthetic` token (`14` tests) |
| 5 | `tests/pelanggan-superadmin-tenant-failclosed.test.ts` | `tests/pelanggan-superadmin-tenant-failclosed.test.ts` | Replaced `.invalid` email literal with `-synthetic` token (`14` tests) |
| 6 | `tests/shopee-affiliate-marketplace.test.ts` | `tests/shopee-affiliate-marketplace.test.ts` | Replaced 3 mock `.email` fields with `-synthetic` tokens (`12` tests) |
| 7 | `tests/pelanggan-status.test.ts` | `tests/pelanggan-status.test.ts` | Replaced 1 dummy phone fixture with `0000000001` (`10` tests) |
| 8 | `tests/komplain-notif-idempotency.test.ts` | `tests/komplain-notif-idempotency.test.ts` | Replaced 2 mock emails + 1 phone fixture with synthetic tokens (`6` tests) |
| 9 | `tests/sync-master-driver-privacy.test.ts` | `tests/sync-master-driver-privacy.test.ts` | Replaced 1 `.invalid` email literal with `-synthetic` token (`5` tests) |
| 10 | `tests/brand-white-label.test.ts` | `tests/brand-white-label.test.ts` | Replaced 1 mock contact email with `-synthetic` token (`3` tests) |
| 11 | `tests/tenant-create-isolation.test.ts` | `tests/tenant-create-isolation.test.ts` | Replaced 1 `.invalid` email literal with `-synthetic` token (`2` tests) |
| 12 | `tests/backfill-migration.test.ts` | `tests/backfill-migration.test.ts` | Replaced 2 mock `.email` fields with `-synthetic` tokens (`1` test) |
| 13 | `tests/payment-approval-security.test.ts` | `tests/payment-approval-security.test.ts` | Replaced mock emails with `a-synthetic`; adapted transaction mock to `withTenantRequest` while preserving all 7 atomic claim/approval/403/409 assertions |
| 14 | `tests/perumahan-unit-privacy.test.ts` | `tests/perumahan-unit-privacy.test.ts` | Replaced mock email with `u-synthetic`; adapted transaction mock to `withTenantRequestContext` while preserving P0-6 phone PII exclusion (`petugas` vs `kasir`/`admin`) and P0-11 `logAudit` `entitasId` integrity (`4` tests) |
| 15 | `tests/wastepay-unified-commission.test.ts` | `tests/wastepay-unified-commission.test.ts` | Replaced `08xx` phone literals with synthetic `0000000001`/`0000000002`; preserved Rp 0/bln, `5%` MITRA / `10%` WASTEPAY split, attribution lock, and Depok 1..5 kecamatan quota (`4` tests) |

### 2B. `5` Missing `package.json` `test:mt-admin` Entries (Never Committed in Git History)

| `package.json` Entry | Historical Git Status | Phase 7 Synthetic Replacement Suite & Real Contract Covered |
|---|---|---|
| `tests/driver-scope-bypass.test.ts` | Absent from all commits (`b59f88d`, `main`, `security/p0-preview-clean`) | Authored against `src/lib/server/driver-assignment.ts`: verifies `activeDriverTaskWhere`, `Asia/Jakarta` service-day binding, `driverTaskSelect` omission of `noTelepon`, and `jadwal.pelangganId` mismatch rejection (`3` tests) |
| `tests/page-tenant-boundary.test.ts` | Absent from all commits | Authored against `src/proxy.ts`, `src/lib/rbac.ts`, `src/lib/admin-navigation.ts`: verifies strict role-to-menu isolation, disallowed route redirects (`307` + `private, no-store`), unknown host `421`, `application-shell`, and `audit` mode (`2` tests) |
| `tests/principal-permissions.test.ts` | Absent from all commits | Authored against `src/lib/rbac.ts`, `src/lib/commission.ts`, `src/lib/tenant/rls-client.ts`: verifies `operasional`/`pelanggan` rank isolation, `canAssumeMembershipRole`, `withAuthorizedTenant` fail-closed actor check, and `5%`/`10%` commission rules (`3` tests) |
| `tests/principal-session-binding.test.ts` | Absent from all commits | Authored against `src/lib/auth.ts`: verifies `verifySessionToken` binds DB identity, `tokenVersion`, `tenantId`, `role`, `customerId`, and active `TenantMembership` fail closed (`2` tests) |
| `tests/private-media.test.ts` | Absent from all commits | Authored against `src/app/uploads/[...path]/route.ts`, `src/app/api/pembayaran/[id]/bukti/route.ts`, `src/lib/server/private-media.ts`: verifies legacy `/uploads` 404 + `private, no-store`, SHA-256 tenant hash binding, public-bucket denial, and cashier+ cross-tenant isolation (`3` tests) |

*Note: All `15` `test:mt-admin` paths in `package.json` remain unmodified. Notice `npm run test:mt-admin` itself still cannot pass in full because `10` other `b59f88d` paths inside `package.json`'s `test:mt-admin` command remain `EXCLUDED` or `SUPERSEDED`.*

---

## 3. Exact Inventory of Remaining `33` Excluded `b59f88d` Suites & Exclusion Reasons

| # | Excluded `b59f88d` Suite | Primary Exclusion Reason |
|---|---|---|
| 1 | `tests/daftar-tenant-isolation.test.ts` | Unreviewed domain/WhatsApp/phone fixtures (`13` `contact_candidate` hits) |
| 2 | `tests/followup-sync.test.ts` | Real Indonesian `08xx`/`+628xx` phone parser fixtures (`29` `contact_candidate` hits) |
| 3 | `tests/google-contacts.test.ts` | Indonesian `08xx`/`+628xx` E.164 phone format fixtures (`13` `contact_candidate` hits) |
| 4 | `tests/komplain-auto-dispatch.test.ts` | Unreviewed phone/contact literals (`8` `contact_candidate` hits) |
| 5 | `tests/notifikasi-retry.test.ts` | Unreviewed phone/contact literals (`3` `contact_candidate` hits) |
| 6 | `tests/pelanggan-phone-sync.test.ts` | Indonesian phone sync fixtures (`24` `contact_candidate` hits) |
| 7 | `tests/pengaduan-wa-and-api.test.ts` | WhatsApp/phone complaint fixtures (`22` `contact_candidate` hits) |
| 8 | `tests/pickup-insidental-cash-register-and-forward.test.ts` | Indonesian WhatsApp phone fixtures (`20` `contact_candidate` hits) |
| 9 | `tests/proximity.test.ts` | Unreviewed phone/contact literals (`9` `contact_candidate` hits) |
| 10 | `tests/tenant-settings-dual-wa.test.ts` | Unreviewed WhatsApp/contact literals (`9` `contact_candidate` hits) |
| 11 | `tests/wa-bot-service.test.ts` | WhatsApp bot phone/JID fixtures (`73` `contact_candidate` hits) |
| 12 | `tests/login-phone-exact-match.test.ts` | Indonesian `08xx`/`628xx` phone-variant tests (`21` `contact_candidate` hits) |
| 13 | `tests/wa-security-and-autoreply.test.ts` | WhatsApp phone fixtures (`6` `contact_candidate` hits) |
| 14 | `tests/p0-rls-runtime.integration.test.ts` | `3` `credential_uri` + `10` `contact_candidate` hits and targets legacy `public` schema (replaced by `managed-readonly-db-attestation.integration.test.ts`) |
| 15 | `tests/vercel-supabase-readiness.test.ts` | `4` `credential_uri` + `3` `contact_candidate` hits + legacy public storage URL assumptions |
| 16 | `tests/auth-security.test.ts` | `contact_candidate` hit AND asserts token verification without `TenantMembership` (incompatible with `security/p0-preview-clean` hardening) |
| 17 | `tests/membership-security.test.ts` | `contact_candidate` hit AND asserts legacy `User.tenantId` fallback when membership absent (disabled in `security/p0-preview-clean`) |
| 18 | `tests/proxy-security.test.ts` | `contact_candidate` hit AND asserts legacy `/peta` driver redirect & non-403 `check-gateway` (locked down in `security/p0-preview-clean`) |
| 19 | `tests/foto-rumah-serving.test.ts` | `contact_candidate` hit AND asserts legacy `/uploads/` static file serving (denied `404` in `security/p0-preview-clean`) |
| 20 | `tests/bukti-bayar-serving.test.ts` | `contact_candidate` hit AND asserts legacy `/uploads/` URL normalization |
| 21 | `tests/auth-login-tenant-fallback.test.ts` | `4` `contact_candidate` hits AND pre-membership `login()` mock incompatible with `findMembership` requirement |
| 22 | `tests/backend-core-services.test.ts` | `2` `contact_candidate` hits; overlaps with hardened `rbac`/`proxy` contracts |
| 23 | `tests/backend-modules-hardening.test.ts` | `4` `contact_candidate` hits; tests legacy mutable routes locked in preview-clean |
| 24 | `tests/commercial-p0-fixes.test.ts` | `5` `contact_candidate` hits; targets pre-lockdown route contracts |
| 25 | `tests/p0-payment-export-route-marketplace.test.ts` | `2` `contact_candidate` hits; targets pre-lockdown mutable payment/export contracts |
| 26 | `tests/pelanggan-tenant-resolution.test.ts` | `5` `contact_candidate` hits; `08xx`/email literals |
| 27 | `tests/perumahan-api.test.ts` | `contact_candidate` hit AND pre-`estateScope`/`withTenantRequestContext` mock contract |
| 28 | `tests/perumahan-estate-audit.test.ts` | `contact_candidate` hit AND pre-`estateScope`/`withTenantRequestContext` mock contract (P0-11 covered by `perumahan-unit-privacy.test.ts`) |
| 29 | `tests/peta-tenant-isolation.test.ts` | `contact_candidate` hit; pre-lockdown peta route expectations |
| 30 | `tests/phase0-isolation-and-plans.test.ts` | `2` `contact_candidate` hits; pre-lockdown proxy/SaaS expectations |
| 31 | `tests/public-sync-containment.test.ts` | `4` `contact_candidate` hits; pre-lockdown sync expectations |
| 32 | `tests/security-routes.test.ts` | `2` `contact_candidate` hits AND asserts legacy `foto-rumah` `data:image/jpeg;base64` inline response (removed in `security/p0-preview-clean`) |
| 33 | `tests/unit.test.ts` | `6` `contact_candidate` hits + legacy RBAC/phone assertions superseded by clean suites |
