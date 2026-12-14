# WASTEPAY_REGRESSION_RECONCILIATION.md

**Exact 86-File Upstream Inventory & 48-File Exclusion Reconciliation**

---

## 1. Resolution of Phase 5 `84` vs `86` and `46` vs `48` Accounting Discrepancies

In upstream engineering commit `b59f88d` (local git object store; `~/wastepayindo` was never accessed):
- Total files under `b59f88d:tests/` = **`95`**
  - **Helpers & SQL Fixtures (`8`):** `tests/fixtures/` (`6` SQL files) + `tests/helpers/` (`2` TS files)
  - **Python Publication Audit Test (`1`):** `tests/test_publication_audit.py`
  - **Executable JS/TS Test Suites (`86`):** all `.test.ts` files in `b59f88d:tests/`

### Why Phase 5 Reported `84` / `46`
1. Phase 5 miscounted how many of the original clean-branch `8` Vitest suites originated in `b59f88d` (`6` came from `b59f88d`, `2` — `restricted-preview.test.ts` and `managed-application-policy.test.ts` — were preview-clean/Phase 4 additions), and double-counted `tests/test_publication_audit.py` across Section 4D and Section 4E while using a stale header number (`46` vs `48`).
2. **Exact Phase 6 1-to-1 Bijection Over All `86` `b59f88d` `.test.*` Suites:**
   - **`PRESENT` (31 suites from `b59f88d`, currently executed in Vitest):**
     - `6` original clean-branch suites: `application-readonly-policy.test.ts`, `kontrol-private-config.test.ts`, `local-font-assets.test.ts`, `mt-admin-gate.test.ts`, `private-media-dry-run.test.ts`, `publication-scan.test.ts`
     - `24` clean unit/security suites restored in Phase 5: `architecture-db-access.test.ts`, `blast-rt.test.ts`, `coverage.test.ts`, `data-kontrol-tenant-isolation.test.ts`, `data-kontrol.test.ts`, `driver-assignment.test.ts`, `geo.test.ts`, `jadwal.test.ts`, `kolektif.test.ts`, `laporan-security.test.ts`, `monetization-domain-fee.test.ts`, `notifications.test.ts`, `o2whero-landing-page.test.ts`, `perumahan-route-guard.test.ts`, `printable-tenant-isolation.test.ts`, `qr-scanner.test.ts`, `saas-control-tower-menu.test.ts`, `status-pelanggan.test.ts`, `subscription-commission-report.test.ts`, `sync.test.ts`, `tenant-delete-security.test.ts`, `tenant-isolation.test.ts`, `vps-portability.test.ts`, `wilayah-dedup.test.ts`
     - `1` schema integration suite restored in Phase 5: `p0-full-schema.integration.test.ts`
   - **`SUPERSEDED` (4 suites in `b59f88d`):** `admin-navigation-stages.test.ts`, `peta-token-security.test.ts`, `multi-tenant-security-complete.test.ts`, `runtime-ddl-prohibited.test.ts`
   - **`BLOCKED` (1 suite in `b59f88d`):** `rls-postgres.integration.test.ts` (depends on absent legacy `prisma/migrations/20261127000000_vps_rls_hardening/migration.sql`)
   - **`NOT COMPARABLE` (2 JS/TS suites + `test_publication_audit.py`):** `cutover-tooling.test.ts`, `existing-database-audit.test.ts` (target un-published `scripts/cutover/*.mjs` and `scripts/audit-existing-database.mjs`)
   - **`EXCLUDED` (48 suites in `b59f88d`):** all `48` trigger `scripts/audit-publication.py` (`contact_candidate` or `credential_uri`) without `scripts/publication-contact-review.json` entries (preserved excluded; scanner never suppressed)
   - **Check sum:** `31 + 4 + 1 + 2 + 48 = 86` (exact partition, zero overlap).

### Additional Suites Added on `security/p0-preview-clean` (Not in `b59f88d`)
- **`3` Vitest suites:** `restricted-preview.test.ts` (`26`), `managed-application-policy.test.ts` (`10`), `managed-readonly-db-attestation.integration.test.ts` (`6` tests covering Phase 5 + Phase 6 26 adversarial PG 18.7 scenarios)
- **`2` Node `.mjs` suites:** `audit-access.test.mjs` (`2`), `container-safety.test.mjs` (`2`)
- **`5` `MISSING` `package.json` `test:mt-admin` entries (absent from all git history):** `page-tenant-boundary.test.ts`, `private-media.test.ts`, `driver-scope-bypass.test.ts`, `principal-permissions.test.ts`, `principal-session-binding.test.ts` (preserved intact in `package.json`).

---

## 2. Publication-Scanner Classification of All `48` Excluded Suites

None of the `48` excluded suites were restored without scanner approval, and `scripts/publication-contact-review.json` was not modified to suppress findings (especially since `audit-publication.py` strictly permits only `public-business-ui-and-examples` and `dependency-license-contact` review categories).

| Classification | Count | Suite Identities (Redacted Findings Only) | Disposition |
|---|---|---|---|
| **Synthetic fixture** (`contact_candidate` / mock data using synthetic domains or test phone patterns without publication review) | `31` | `auth-login-tenant-fallback.test.ts`, `auth-security.test.ts`, `backend-core-services.test.ts`, `bukti-bayar-serving.test.ts`, `commercial-p0-fixes.test.ts`, `d3-identity-admin.test.ts`, `foto-rumah-serving.test.ts`, `komplain-notif-idempotency.test.ts`, `login-phone-exact-match.test.ts`, `master-data-tenant-isolation.test.ts`, `membership-security.test.ts`, `p0-payment-export-route-marketplace.test.ts`, `p0-rls-runtime.integration.test.ts`, `payment-approval-security.test.ts`, `pelanggan-status.test.ts`, `pelanggan-superadmin-tenant-failclosed.test.ts`, `pelanggan-tenant-resolution.test.ts`, `perumahan-api.test.ts`, `perumahan-estate-audit.test.ts`, `perumahan-unit-privacy.test.ts`, `peta-tenant-isolation.test.ts`, `proxy-security.test.ts`, `public-sync-containment.test.ts`, `security-routes.test.ts`, `shopee-affiliate-marketplace.test.ts`, `sync-master-driver-privacy.test.ts`, `tenant-create-isolation.test.ts`, `tenant-estate-scope-security.test.ts`, `unit.test.ts`, `vercel-supabase-readiness.test.ts`, `wa-security-and-autoreply.test.ts` | Kept `EXCLUDED` (`audit-publication.py` flags unreviewed emails/URIs; only restore if sanitized or explicitly reviewed under clean policy) |
| **Actual sensitive information / unverified phone or JID literals** | `11` | `daftar-tenant-isolation.test.ts`, `followup-sync.test.ts`, `google-contacts.test.ts`, `komplain-auto-dispatch.test.ts`, `notifikasi-retry.test.ts`, `pelanggan-phone-sync.test.ts`, `pengaduan-wa-and-api.test.ts`, `pickup-insidental-cash-register-and-forward.test.ts`, `proximity.test.ts`, `tenant-settings-dual-wa.test.ts`, `wa-bot-service.test.ts` | Kept strictly `EXCLUDED` (must never be published to clean branch as-is) |
| **Public business information** (`wastepay` / `o2whero` public domain literals) | `5` | `backend-modules-hardening.test.ts`, `backfill-migration.test.ts`, `brand-white-label.test.ts`, `phase0-isolation-and-plans.test.ts`, `wastepay-unified-commission.test.ts` | Kept `EXCLUDED` until SHA-256 blobs are reviewed or sanitized cleanly |
| **False positive (mock localhost credential URI pattern)** | `1` | `b9-credential-isolation.test.ts` (`credential_uri` pattern on local dummy URIs) | Kept `EXCLUDED` because `audit-publication.py` forbids credential URI waivers (`Only contact candidates may be reviewed`) |
| **Unresolved** | `0` | None (`31 + 11 + 5 + 1 = 48`) | Complete classification |

---

## 3. Historical Baseline vs Current Verified Parity

- Historical `1,018` runtime tests (`86` suites in `b59f88d` + `82` SQL rehearsal checks) are **not** equivalent to current `309` locally executed tests (`305` Vitest across `34` files including `6` PG 18.7 integration tests + `4` Node `.mjs` tests). Historical parity remains `OPEN / INCOMPLETE` while `48` excluded suites and `5` `MISSING` `test:mt-admin` suites remain absent.
