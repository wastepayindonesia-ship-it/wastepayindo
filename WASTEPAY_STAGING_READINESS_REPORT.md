# WASTEPAY_STAGING_READINESS_REPORT.md

**Phase 7 Staging & Production Readiness Evaluation — `NO-GO`**

---

## 1. Readiness Determination
- **Local Development:** **`CONDITIONAL GO`** — Disposable PostgreSQL `18.7` P0 remediation, `managed-readonly-v3` attestation, unit & integration tests, TypeScript, ESLint, Tailwind class check, publication audit, and isolated `audit` Next.js build pass cleanly; PostgreSQL `17.x` parity and `MT-ADMIN` remain explicitly open.
- **Staging Readiness:** **`NO-GO`**
- **Production Readiness:** **`NO-GO`**

---

## 2. Exact Mandatory Conditions Before Any Future Staging Approval
1. **Execute PostgreSQL 17 Compatibility Kit (`COMPAT-PG17`):** Run [docs/security/p0/pg17-verification-kit/](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/pg17-verification-kit/README.md) inside an isolated `--network=none` PostgreSQL `17.x` container/host with `0` failures, confirming exact `pg_get_expr()` parity across all `180` allowlisted policies, `00`–`06`, `26`+ adversarial vectors, and `90` rollback.
2. **Audit & Remediate Hosted Provider Default ACLs (`P0-05`):** Run read-only preflight inspection of `pg_default_acl` on isolated staging PostgreSQL 17 and resolve any unsafe `postgres` / `supabase_admin` default grants per [WASTEPAY_PROVIDER_ACL_RESOLUTION_PLAN.md](file:///data/data/com.termux/files/home/wastepay-preview-clean/WASTEPAY_PROVIDER_ACL_RESOLUTION_PLAN.md).
3. **Provision Distinct Non-Privileged Staging Principals & Pooler Verification:** Provision the `5` runtime/service logins (`app_runtime_login`, `app_identity_login`, `app_admin_login`, `app_core_login`, `app_worker_login`) per `03_P0_03_ROLE_MEMBERSHIP_REMEDIATION.sql` with `ALTER ROLE ... SET statement_timeout = '10000'`, and verify Supavisor/PgBouncer (`6543`) transaction-mode compatibility (`search_path`, `SET LOCAL ROLE`, `maxUses: 25`, `verifyCheckout`).
4. **Harden CI Release Gate & Close All `12` `MT-ADMIN` Groups:** Protect `.github/workflows/mt-admin-gate.yml`, `scripts/check-mt-admin-gate.mjs`, and `docs/security/p0/MT_ADMIN_EVIDENCE.json` with GitHub branch protection + `CODEOWNERS`, and record independent T4 reviewer evidence for all `12` groups in [WASTEPAY_MT_ADMIN_ACCEPTANCE_MATRIX.md](file:///data/data/com.termux/files/home/wastepay-preview-clean/WASTEPAY_MT_ADMIN_ACCEPTANCE_MATRIX.md).
5. **Reconcile Remaining Historical Regressions:** Complete T4 CI review of the `33` excluded `b59f88d` suites (especially WhatsApp/phone parser suites that cannot be committed to the public-safe branch as-is).
