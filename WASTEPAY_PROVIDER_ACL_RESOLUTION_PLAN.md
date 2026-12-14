# WASTEPAY_PROVIDER_ACL_RESOLUTION_PLAN.md

**Provider-Owned Default ACL Blocker Analysis (`P0-05`) & Remediation Runbook**

---

## 1. Exact Provider-Managed Roles & Missing Privileges
- **Involved Provider Roles (Managed Supabase / Cloud Postgres):** `postgres` and `supabase_admin` (plus Supabase system roles referenced by migrations: `anon`, `authenticated`, `service_role`).
- **Required Privileges for Global/Schema Default ACL Modification:** PostgreSQL `ALTER DEFAULT PRIVILEGES FOR ROLE <target_role>` requires current executor to hold `SET` / admin authority on `<target_role>` (or cluster superuser).
- **Evidence of Unavailable Privileges:**
  - `b59f88d:docs/security/p0/cutover/02_READONLY_SECURITY.DRAFT.sql:7`: `IF EXISTS(SELECT 1 FROM unnest(ARRAY['postgres','supabase_admin']) o(role) WHERE NOT pg_has_role(current_user,o.role,'SET')) THEN RAISE EXCEPTION 'Approved executor cannot change provider-owned public defaults; provider review/action required';`
  - `docs/security/p0/local-remediation/05_P0_05_FUNCTION_DEFAULT_ACL.sql:50-65`: cleanly traps missing `SET` via `RAISE NOTICE 'BLOCKED provider-owned default ACL for role % (requires provider intervention)'` when executed as non-superuser `wastepay_migration`.
- **Current Status:** **`BLOCKED`** for hosted PostgreSQL. Never resolved locally by assumption; never granted `SUPERUSER`, `CREATEROLE`, or `BYPASSRLS` to runtime roles; default ACL checks remain strictly active in `MANAGED_READONLY_V3_ATTESTATION_SQL` (`Check 7`).

---

## 2. Supported Remediation Alternatives & Security Trade-Offs

| Alternative | Mechanism | Security Implications | Operational Feasibility |
|---|---|---|---|
| **Option A (Recommended): Schema Isolation (`wastepay_data` owned solely by `wastepay_migration`) + Provider Audit** | All application tables live in `wastepay_data` created strictly by `wastepay_migration` (never by `postgres` or `supabase_admin`), while hosted SQL execution verifies `postgres`/`supabase_admin` global `pg_default_acl` contains zero `PUBLIC`/`anon`/`authenticated`/`runtime` defaults. | Strongest defense: eliminates `public` schema creation risk and stops provider defaults from attaching to future app migrations; still requires verifying/cleaning existing `pg_default_acl` rows. | Requires read-only check on hosted `pg_default_acl` and provider SQL execution ONLY if unsafe global defaults exist. |
| **Option B: One-Time Provider / Owner Session Remediation** | Hosted Supabase dashboard owner (`postgres`) executes `ALTER DEFAULT PRIVILEGES FOR ROLE postgres ... REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role;` during approved maintenance window. | Directly cleans `postgres` defaults in `pg_default_acl`, though `supabase_admin`-owned defaults may still require Supabase support if hidden from project `postgres`. | Possible for `postgres`, potentially blocked for `supabase_admin` without Supabase Support ticket. |
| **Option C (Rejected): Weakening `MANAGED_READONLY_V3_ATTESTATION_SQL`** | Exempting `postgres`/`supabase_admin` from `pg_default_acl` scan. | **Unacceptable:** silently hides unsafe future object defaults created under provider roles. Explicitly rejected. | N/A |

---

## 3. Proposed Operator Runbook & Containment Criteria
1. **Pre-Cutover Hosted Preflight (Read-Only):** Inspect `pg_default_acl` for `defaclrole IN ('postgres','supabase_admin','wastepay_migration','wastepay_authorizer')`.
2. **If Unsafe Global/Schema Defaults Appear:** File/run provider-role `REVOKE ALL ON TABLES, SEQUENCES, FUNCTIONS FROM PUBLIC, anon, authenticated, service_role` via project owner (`postgres`) and escalate `supabase_admin` defaults to provider support.
3. **Verification Criterion:** `MANAGED_READONLY_V3_ATTESTATION_SQL` Check 7 returns `true` cleanly (`defAcl` zero non-owner/PUBLIC grants), and `06_POSTFLIGHT_VERIFY.sql` exits with `POSTFLIGHT_OK`.
4. **Containment Fallback:** If attestation rejects due to provider ACLs, fail closed (`createPgPool` denies all connections; run `90_CONTAINMENT_ROLLBACK.sql` if partially applied).
