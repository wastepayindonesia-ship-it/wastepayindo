# WASTEPAY_PROVIDER_ACL_RESOLUTION_PLAN.md

**Provider-Owned Default ACL Blocker (`P0-05`) Analysis, Trade-Offs & Operator Runbook**

---

## 1. Exact Provider-Managed Roles & Required Permissions
- **Involved Provider-Managed Roles (Managed Supabase / Cloud PostgreSQL):**
  - `postgres` (project owner role in Supabase managed PostgreSQL)
  - `supabase_admin` (Supabase internal platform administration role)
  - Supabase built-in default grantees often targeted by platform default ACLs: `PUBLIC`, `anon`, `authenticated`, `service_role`.
- **Required PostgreSQL Permissions:**
  - Executing `ALTER DEFAULT PRIVILEGES FOR ROLE <target_role> ...` requires the executing role to be a superuser or hold `SET` / admin membership on `<target_role>`.
  - Neither `wastepay_migration` nor any application runtime principal (`wastepay_app_runtime`, `wastepay_identity`, `wastepay_admin`, `wastepay_core`, `wastepay_worker`) holds `SUPERUSER`, `CREATEROLE`, `BYPASSRLS`, or `SET` on `postgres` / `supabase_admin`.

---

## 2. Current Empirical Evidence of Unavailable Privileges
- `b59f88d:docs/security/p0/cutover/02_READONLY_SECURITY.DRAFT.sql:7`:
  `IF EXISTS(SELECT 1 FROM unnest(ARRAY['postgres','supabase_admin']) o(role) WHERE NOT pg_has_role(current_user,o.role,'SET')) THEN RAISE EXCEPTION 'Approved executor cannot change provider-owned public defaults; provider review/action required';`
- [05_P0_05_FUNCTION_DEFAULT_ACL.sql](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/local-remediation/05_P0_05_FUNCTION_DEFAULT_ACL.sql) lines 67–82:
  Checks `pg_has_role(current_user, r, 'SET')` for `postgres` and `supabase_admin`, and emits `RAISE NOTICE 'BLOCKED provider-owned default ACL for role % (requires provider intervention)'` rather than failing silently or claiming remediation.
- **Status:** **`BLOCKED`** for hosted/managed PostgreSQL (`0` remote SQL executed). Never resolved by assumption; `MANAGED_READONLY_V3_ATTESTATION_SQL` Check 7 and `06_POSTFLIGHT_VERIFY.sql` strictly validate `pg_default_acl` without bypassing provider rows.

---

## 3. Supported Remediation Alternatives & Security Implications

| Alternative | Mechanism | Security Implications | Operational Feasibility |
|---|---|---|---|
| **Option A (Recommended): Isolated `wastepay_migration` Schema + Read-Only Hosted `pg_default_acl` Audit** | Create all application objects exclusively in `wastepay_data` using `wastepay_migration` (never `postgres` or `supabase_admin`), and run a read-only preflight inspection of hosted `pg_default_acl`. Only escalate if unsafe `postgres`/`supabase_admin` rows actually exist. | Highest least-privilege fidelity: prevents future app migrations from inheriting provider defaults while keeping `v3` `pg_default_acl` attestation strict (`Check 7`). | High: requires zero privilege escalation for normal migrations; provider action needed only if pre-existing `pg_default_acl` rows grant `PUBLIC`/`anon`/`authenticated`/`service_role`. |
| **Option B: One-Time Project-Owner / Provider Support Cleanup** | Execute `ALTER DEFAULT PRIVILEGES FOR ROLE postgres ... REVOKE ALL ON TABLES, SEQUENCES, FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;` as Supabase `postgres` during an approved maintenance window; file a Supabase Support ticket for any `supabase_admin`-owned `pg_default_acl` rows if `postgres` lacks `SET` on `supabase_admin`. | Directly eliminates unsafe `pg_default_acl` rows at source; must be verified not to break Supabase internal extensions (`auth`, `storage`, `realtime`) in non-app schemas. | Medium: `postgres` defaults are owner-editable; `supabase_admin` global defaults (`defaclnamespace = 0`) may require provider intervention. |
| **Option C (Rejected): Exempt Provider Roles in `v3` Attestation** | Remove `postgres`/`supabase_admin`/`defaclnamespace = 0` from `MANAGED_READONLY_V3_ATTESTATION_SQL` Check 7. | **Unacceptable:** violates anti-bypass rules by silently tolerating future objects created under provider roles with `PUBLIC`/`anon` access. | Rejected. |

---

## 4. Proposed Operator Runbook, Verification & Containment Criteria
1. **Do NOT** grant `SUPERUSER`, `CREATEROLE`, or `BYPASSRLS` to any runtime or migration role.
2. **Hosted Read-Only Inspection (Pending Approved Staging Window):** Query `pg_default_acl` joined with `pg_roles` and `pg_namespace` (`defaclnamespace = 0 OR nspname IN ('wastepay_data','wastepay_authz') OR rolname IN ('wastepay_migration','wastepay_authorizer','postgres','supabase_admin')`) to capture exact existing `defaclacl` entries.
3. **Provider Remediation (If Needed):** Apply Option B only for unsafe grants targeting `PUBLIC`, `anon`, `authenticated`, `service_role`, or runtime roles; verify via Supabase support if `supabase_admin` refuses `ALTER DEFAULT PRIVILEGES`.
4. **Verification Criteria:**
   - `MANAGED_READONLY_V3_ATTESTATION_SQL` returns `safe = true` (including Check 7 `pg_default_acl` assertion).
   - `06_POSTFLIGHT_VERIFY.sql` completes with `POSTFLIGHT_OK` (verifying `pg_default_acl` count `= 0`).
5. **Containment Criteria:**
   - If unsafe `pg_default_acl` entries remain, `createPgPool` fail-closes immediately (`'Restricted database attestation failed'`), and [90_CONTAINMENT_ROLLBACK.sql](file:///data/data/com.termux/files/home/wastepay-preview-clean/docs/security/p0/local-remediation/90_CONTAINMENT_ROLLBACK.sql) keeps runtime access revoked without restoring `tenant_isolation_policy`.
