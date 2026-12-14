# WASTEPAY_WORKING_TREE_MANIFEST.md

**Workspace:** `/data/data/com.termux/files/home/wastepay-preview-clean`  
**Branch:** `security/p0-preview-clean`  
**Base HEAD:** `9ab2217619763ac7baa1bd238482562802dc6061`  
**Staged Changes:** `0` files  
**`git diff --check`:** `exit 0`  
**Untracked Secret/PII Scan:** `0` hits across `45` pre-deliverable untracked files (plus the 6 Phase 5 markdown deliverables)

---

## 1. Modified Tracked Files (12)

| File | Bytes | SHA-256 | Origin Phase | Purpose | Validation Status |
|---|---:|---|---|---|---|
| `prisma.config.ts` | 1381 | `1c022756ccbaae14058be28be999c94c7f41d904422cf53d8f4eb72d8b080823` | Pi + Phase 4 | Normalize `DATABASE_MIGRATION_URL`, require single `schema=wastepay_data` under `managed-readonly-v2`, forbid `DIRECT_URL`/`DATABASE_URL` fallback under read-only policies | Validated (`managed-application-policy.test.ts`, `prisma generate`, `tsc`, `eslint`) |
| `src/app/api/pembayaran/route.ts` | 8631 | `14374f016f9d5c6057d3ba3da242129f1b24fdf54647987209853a6d4fc7a410` | Phase 4 | Add defense-in-depth `403` denial in `POST` under `isReadOnlyDatabasePolicy()` before any DB transaction | Validated (`managed-application-policy.test.ts`, `tsc`, `eslint`, `next build`) |
| `src/app/driver/page.tsx` | 3199 | `d442f704c1b41c9fa60e58a87d58df216d9ac400797a0d01dc5169c5c27a72ef` | Pi | Replace hardcoded `readonly-v1` checks with `isReadOnlyDatabasePolicy()` | Validated (`managed-application-policy.test.ts`, `tsc`, `eslint`, `next build`) |
| `src/app/kasir/page.tsx` | 4261 | `ebda4cb6e6f5f498e944fae38a1d1c5da55528550e05ddcf3b7e6e9b8e58df8a` | Pi | Replace hardcoded `readonly-v1` checks with `isReadOnlyDatabasePolicy()` | Validated (`managed-application-policy.test.ts`, `tsc`, `eslint`, `next build`) |
| `src/lib/data-kontrol-service.ts` | 21997 | `decb241fe4cb6e480bfc8bc168985063f1a7ab458fa1b2c6ea1dda824ca121b4` | Pi | Deny live WhatsApp blast execution under `isReadOnlyDatabasePolicy()` | Validated (`managed-application-policy.test.ts`, `data-kontrol.test.ts`, `tsc`, `eslint`) |
| `src/lib/db-patch.ts` | 7040 | `75e9ac16cf65c4adb4c876d71004faa7516b22af110b9bfaffbf3f077ddb5c38` | Phase 4 | Parameterize `information_schema` and `pg_indexes` schema inspection with `applicationDatabaseSchema()` | Validated (`managed-application-policy.test.ts`, `tsc`, `eslint`) |
| `src/lib/db/clients.ts` | 11106 | `a99f4d5a9b1284b4d29c9ad4e3edb8882223fa745e3b7cd831c0bf03bd565153` | Pi | Force `"isolated"` credential mode in read-only policies; pass `{ schema: applicationDatabaseSchema() }` to `PrismaPg` under `managed-readonly-v2` | Validated (`managed-application-policy.test.ts`, `architecture-db-access.test.ts`, `tsc`, `eslint`) |
| `src/lib/db/read-only-attestation.mjs` | 2364 | `92701a8f230913e844a51e3f1975491b718f71a6aec784965a4df91d8caa7f89` | Pi | Add `MANAGED_READONLY_ATTESTATION_SQL` requiring `p0-managed-readonly-v2`, `wastepay_data`, `68` RLS+FORCE RLS tables, and schema `CREATE` denials | Validated live against PostgreSQL 18.7 (`managed-readonly-db-attestation.integration.test.ts`) + unit tests |
| `src/lib/deployment-access.ts` | 2606 | `cb2f223d60a89e08da049953014ee66a452a83f0525844bc39883dfab9b6f146` | Pi + Phase 4 | Enforce `expectedReadOnlyReceipt()`, lock incomplete `application-readonly` & `NODE_ENV=production`+read-only policy, import `./db/policy.mjs` for Node ESM compatibility | Validated (`managed-application-policy.test.ts`, `restricted-preview.test.ts`, `audit-access.test.mjs`, `tsc`, `eslint`) |
| `src/lib/pg-pool.ts` | 4882 | `6bddfeb2734dacaea5159b6ea295fa59d5b0d4f19224b6da34d419c07e8bc732` | Pi | Set `search_path=pg_catalog,wastepay_data,pg_temp` under `managed-readonly-v2` and run `MANAGED_READONLY_ATTESTATION_SQL` in `config.verify` | Validated live against PostgreSQL 18.7 (`managed-readonly-db-attestation.integration.test.ts`) + unit tests |
| `src/lib/tenant/db-manager.ts` | 3932 | `c716e4a7037b6b7ba787518b3af0b3587505b5d4602188865e91af1b212e2740` | Phase 4 | Fail closed on dedicated-tenant connections under read-only/restricted deployments; apply `applicationDatabaseSchema()` under `managed-readonly-v2` | Validated live + unit (`managed-readonly-db-attestation.integration.test.ts`, `managed-application-policy.test.ts`, `tsc`, `eslint`) |
| `src/lib/tenant/rls-client.ts` | 5734 | `77cee8995a4d9be8d9a3d749830609660520405c873e76574e5880232f0c76b9` | Pi | Enforce verified `actorId`/`actorRole` and literal `SET LOCAL ROLE` under `isReadOnlyDatabasePolicy()` | Validated (`managed-application-policy.test.ts`, `architecture-db-access.test.ts`, `tsc`, `eslint`) |

---

## 2. Untracked Files (Prior Pi + Phase 4 + Phase 5 Restored/Added)

### 2A. Security Policy, Gate, Scripts, and CI Files
| File | Bytes | SHA-256 | Origin Phase | Purpose | Validation Status |
|---|---:|---|---|---|---|
| `.github/workflows/mt-admin-gate.yml` | 510 | `3dba37012c6502615dd19ba828d9050332107b7fe688d1d8740dc2952ba11f20` | Pi | Read-only PR workflow (`contents: read`, `persist-credentials: false`) running `check-mt-admin-gate.mjs` | Static audit only (not executed in CI) |
| `docs/security/p0/MT_ADMIN_EVIDENCE.json` | 899 | `74ebddd6c5da421023da36d8cd7b6707c1c09f8ae7f30774144f9c7efd40bfde` | Pi | Machine-readable MT-ADMIN gate manifest (all 12 checks `OPEN`) | Validated (`mt-admin-gate.test.ts`, `check-mt-admin-gate.mjs` exit 1) |
| `docs/security/p0/MULTI_TENANT_ADMIN_GATE.md` | 6463 | `798e7742f4dcfbd3abc388881136e30705d73ca9cd70a86fe4d7104de8b4ef13` | Pi | Six-principal least-privilege acceptance contract (contains 2 unresolved doc links) | Reviewed in Phase 3 & Phase 5 |
| `scripts/check-mt-admin-gate.mjs` | 3209 | `0e9b6be887f6c0f6f30923671dd6031916b5c43036b24ca213eb87a293d06074` | Pi | Fail-closed evidence completeness validator (`exit 1` while `OPEN`) | Validated (`mt-admin-gate.test.ts`, CLI exit 1) |
| `scripts/check-tailwind-classes.mjs` | 3445 | `a5ee5fc92e35b83babd1558824c616293c4d3ead82d615d7215ab28cd8daa783` | Phase 5 (from `b59f88d`) | Tailwind v3 forbidden class & WCAG contrast analyzer | Validated (`node scripts/check-tailwind-classes.mjs` exit `0`) |
| `src/lib/db/policy.mjs` | 717 | `9f5d521b009ee43f5f270d47115675f1327c00b1d1872e1e826fb45647d54920` | Phase 4 | Pure ESM policy predicates shared by Node ESM and TypeScript | Validated (`audit-access.test.mjs`, `managed-application-policy.test.ts`, `tsc`, `eslint`) |
| `src/lib/db/policy.ts` | 836 | `8c985e385c0e8d63e0555abf739391cd8109e2a3ee06c3149c8258b347f5ff82` | Pi + Phase 4 | Typed TypeScript facade delegating to `./policy.mjs` | Validated (`managed-application-policy.test.ts`, `tsc`, `eslint`) |

### 2B. Policy, Gate, & Integration Test Files and Fixtures
| File | Bytes | SHA-256 | Origin Phase | Purpose | Validation Status |
|---|---:|---|---|---|---|
| `tests/managed-application-policy.test.ts` | 20838 | `e5b1628169be8f4764a6819c5f424da6a73eb39eee3b38aab497e13845245c16` | Pi + Phase 4 + Phase 5 | Complete 9-test behavioral suite for `managed-readonly-v2` invariants | Passed (`9/9`, `tsc` exit 0) |
| `tests/managed-readonly-db-attestation.integration.test.ts` | 25435 | `8d3d121341dea08fbf32e4881e5e9867c2fafe8a710757029c40617fd2c0cb4d` | Phase 5 | Live PostgreSQL 18.7 disposable-cluster attestation, RLS, role inheritance, DML & GUC-override suite | Passed (`4/4` with `WASTEPAY_RLS_TEST=1`; skipped without flag; `tsc` exit 0) |
| `tests/mt-admin-gate.test.ts` | 3759 | `497f13757c7b29374b1b1a6cbe9ef3874ae0bf88de5742c1a79048d4df37e1cf` | Pi | Unit tests for `evaluateGate()` and `MT_ADMIN_EVIDENCE.json` | Passed (`29/29`, `tsc` exit 0) |
| `tests/restricted-preview.test.ts` | 3931 | `e255f0afa6e92c7970590ceeaf17d4c529f0b665ff8a6be42761c04290633365` | Pi | Unit tests for restricted Preview proxy, `/api/health`, and pool blocking | Passed (`26/26`, `tsc` exit 0) |
| `tests/p0-full-schema.integration.test.ts` | 1440 | `58a3da030ac55218b31a289764923db73578b8d633247dc16ce5a8da4204f221` | Phase 5 (from `b59f88d`) | Full 66-table / 807-column PostgreSQL 18.7 schema replay test | Passed (`1/1` with `WASTEPAY_RLS_TEST=1`; `tsc` exit 0) |
| `tests/helpers/pg-test-cluster.ts` | 2307 | `a6022be87d4a11a234be510ac2e8d9eca8c2e64370d9ec04f1bc134e6cbb0bff` | Phase 5 (from `b59f88d`) | Disposable local `initdb`/`pg_ctl` Unix-socket cluster helper | Validated live on PostgreSQL 18.7 (`tsc` exit 0) |
| `tests/helpers/canonical-schema.ts` | 4127 | `c9ea5ab82f09067d2267bd0322e5590f570c9bcbd203ebd182e57e962e3d144c` | Phase 5 (from `b59f88d`) | Schema replay fixture loader for disposable cluster | Validated live on PostgreSQL 18.7 (`tsc` exit 0) |
| `tests/fixtures/canonical-schema-pg.generated.sql` | 58988 | `7cb2f1d0392c13f634220c45f6e482e56615b93ffc4f835313709c94b38a68f0` | Phase 5 (from `b59f88d`) | Translated PG DDL fixture | Validated live on PostgreSQL 18.7 |
| `tests/fixtures/rls-fixture.sql` | 3183 | `f3ad4216e493e29523a6758b8bf24724f42085838a8d34abd167225ce8547005` | Phase 5 (from `b59f88d`) | Minimal RLS fixture SQL | Restored clean (`0` hits) |
| `tests/fixtures/rls-local-setup.sql` | 20498 | `698c8f96fc552952567d77f51b67bf20a7d1b72b1028d33458b42fb079e4b6b5` | Phase 5 (from `b59f88d`) | Local RLS setup SQL fixture | Restored clean (`0` hits) |
| `tests/fixtures/schema-derived-alters.generated.sql` | 13118 | `b8f50e890698bfe304da7a80b455ac3a0452219d9ea955f92da5d1b31fdaa214` | Phase 5 (from `b59f88d`) | Column reconciliation DDL fixture | Validated live on PostgreSQL 18.7 |
| `tests/fixtures/schema-derived-fks.generated.sql` | 9039 | `7b73aaebe61f299e4b60d64d6d1a1f8d852f5929225f0237fa5cd28000dd8cea` | Phase 5 (from `b59f88d`) | Foreign-key DDL fixture | Validated live on PostgreSQL 18.7 |
| `tests/fixtures/schema-derived-tables.generated.sql` | 25537 | `1ab04f836c9eb57a1e7fc042d6d1cb659edb27ab3d2376b37a9913443a69f745` | Phase 5 (from `b59f88d`) | Schema-derived table DDL fixture | Validated live on PostgreSQL 18.7 |

### 2C. Clean Unit/Security Test Files Restored from `b59f88d` (24 files, all `0` publication hits)
| File | Bytes | SHA-256 | Validation Status |
|---|---:|---|---|
| `tests/architecture-db-access.test.ts` | 5589 | `5056f901d29431ed9e9f4dee4b5e6baabeb99906b19f7d9a24fb827ce9eea2ed` | Passed (`9/9`, `tsc` exit 0) |
| `tests/blast-rt.test.ts` | 4868 | `940639789d91a828c4b264913673428c362a33736f850443de729019338be47b` | Passed (`9/9`, `tsc` exit 0) |
| `tests/coverage.test.ts` | 3156 | `9c3654458b92721ed19afb36b70f1dc58890583779e60335a696e53b2414b945` | Passed (`7/7`, `tsc` exit 0) |
| `tests/data-kontrol-tenant-isolation.test.ts` | 2306 | `1d85ea0de3eb156ec4d843f9563f3e845bb39b8df1e7ca14bf5e19adc6c352af` | Passed (`3/3`, `tsc` exit 0) |
| `tests/data-kontrol.test.ts` | 3707 | `9104fdfcae41e968dbdbd79e7060997e21d62840e538ae955f979203300481c8` | Passed (`9/9`, `tsc` exit 0) |
| `tests/driver-assignment.test.ts` | 6982 | `342844546d9f3295ddf55f98e52669a05d6f417417dddd28cb21280ae7d0e57c` | Passed (`30/30`, `tsc` exit 0) |
| `tests/geo.test.ts` | 4614 | `537e2357c3865c013d6a0c26603cc2e9e140f554884bbd60c21728836d139e24` | Passed (`16/16`, `tsc` exit 0) |
| `tests/jadwal.test.ts` | 5574 | `e43a0e90373c63331050e9ea72056329bc16b70efa16f76658e7deb6280cee2e` | Passed (`6/6`, `tsc` exit 0) |
| `tests/kolektif.test.ts` | 3221 | `f20f122e1865867a9e825273652d05ba4a40cf324bd7061ea8dd8149a0748df2` | Passed (`3/3`, `tsc` exit 0) |
| `tests/laporan-security.test.ts` | 2107 | `227c76a5490c321b485bccbbe5895d6bd249a5d0878e3d9951f18a26492bee4f` | Passed (`2/2`, `tsc` exit 0) |
| `tests/monetization-domain-fee.test.ts` | 2378 | `86bfe020f3afeb8db9cf7e6e4b64abfd373d8ef1aab04eb49cc9671c1796fb0d` | Passed (`6/6`, `tsc` exit 0) |
| `tests/notifications.test.ts` | 12300 | `3242728cc7d2c06d0d512c0e297a8c198d4bfc3cc07a289f383b923e90d6e8d7` | Passed (`45/45`, `tsc` exit 0) |
| `tests/o2whero-landing-page.test.ts` | 4006 | `bd52f724123ba2aca2b0d092e89ac6e5740806fe868ae0d1e084d6a7ed114989` | Passed (`5/5`, `tsc` exit 0) |
| `tests/perumahan-route-guard.test.ts` | 2621 | `f60ddddefc17a4495bc20ac8b968984a19446b59b1225652aa75e92f4a53302e` | Passed (`5/5`, `tsc` exit 0) |
| `tests/printable-tenant-isolation.test.ts` | 6704 | `220f5c7b14287ec171e63e29f31c817da52c259bd545347cede1f87749f5ceed` | Passed (`6/6`, `tsc` exit 0) |
| `tests/qr-scanner.test.ts` | 1381 | `6b7faf9b1dac36cb6c70ae7b9d22df14d1d708699b61c3c74702adcb2ff5e16a` | Passed (`6/6`, `tsc` exit 0) |
| `tests/saas-control-tower-menu.test.ts` | 1869 | `78f3f8fc835c533df972a383c569fe619584ad13107000a0e3169fed2f411445` | Passed (`3/3`, `tsc` exit 0) |
| `tests/status-pelanggan.test.ts` | 4491 | `8e9ae23d97ecaa2c441fc76304e2852a8a1a21bf71573e696f2190c0b0d18b88` | Passed (`6/6`, `tsc` exit 0) |
| `tests/subscription-commission-report.test.ts` | 3113 | `20bfc8b787e8815231284200ec34572124cc275e93f34cc2bac9cf57de7959a2` | Passed (`4/4`, `tsc` exit 0) |
| `tests/sync.test.ts` | 1125 | `031fe05ec49e44533412133d627554e069bb5987ab1b878320ee0e36845acd1c` | Passed (`3/3`, `tsc` exit 0) |
| `tests/tenant-delete-security.test.ts` | 3891 | `181861641817f52f56ab6b1de339fc0d193ee8091cd0e46e902439dbeac3a483` | Passed (`4/4`, `tsc` exit 0) |
| `tests/tenant-isolation.test.ts` | 3373 | `2f187f039d451150d866b8da8d2a9decb20dfecb265670354a42ff32c3177318` | Passed (`6/6`, `tsc` exit 0) |
| `tests/vps-portability.test.ts` | 4591 | `d3c0d8ca3f2e4a03de824589dc62c4ecb2e844799ad8bde616eac323ad7350c1` | Passed (`13/13`, `tsc` exit 0) |
| `tests/wilayah-dedup.test.ts` | 5238 | `a1c980ab7eb3bee87a0b7ae5508c23d102e9e095ac491176f3cda0ba17f43e9f` | Passed (`4/4`, `tsc` exit 0) |

### 2D. Phase 4 & Phase 5 Handover/Report Markdown Deliverables
- `WASTEPAY_AGY_HANDOVER_RESULT.md` (`26112` bytes, SHA-256 `5277270ee863947e4fe685acc2a060a99b142b96d6e7cde111600951adddbdf8`, Phase 4 report)
- `WASTEPAY_WORKING_TREE_MANIFEST.md` (this file)
- `WASTEPAY_REGRESSION_INVENTORY.md`
- `WASTEPAY_DATABASE_ATTESTATION.md`
- `WASTEPAY_MT_ADMIN_GATE_MATRIX.md`
- `WASTEPAY_REMAINING_BLOCKERS.md`
- `WASTEPAY_PHASE5_RESULT.md`
