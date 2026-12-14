-- LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
-- Generated/reviewed for Phase 6 local disposable PostgreSQL remediation only.
-- Purpose: Read-only preflight audit before Phase 6 local remediation.
-- Prerequisites: Superuser or wastepay_authorizer/wastepay_migration inspector on disposable local PG.

SELECT version() AS pg_version, current_database() AS db_name, current_user AS executor_role;

-- 1. Verify wastepay_data exact table count & identities
SELECT count(*) AS table_count,
       count(*) FILTER (WHERE relrowsecurity AND relforcerowsecurity) AS rls_forced_count,
       count(*) FILTER (WHERE pg_get_userbyid(relowner) = 'wastepay_migration') AS migration_owned_count
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'wastepay_data' AND c.relkind IN ('r', 'p');

-- 2. Detect legacy or non-allowlisted RLS policies
SELECT schemaname, tablename, policyname, cmd, permissive, roles, qual, with_check
FROM pg_policies
WHERE schemaname IN ('wastepay_data', 'wastepay_authz')
  AND (policyname = 'tenant_isolation_policy' OR policyname NOT LIKE 'wp\_%')
ORDER BY schemaname, tablename, policyname;

-- 3. Detect excessive DML privileges for PUBLIC or read-only roles
SELECT c.relname, r.rolname,
       has_any_column_privilege(r.oid, c.oid, 'INSERT,UPDATE,REFERENCES') AS has_col_write,
       has_table_privilege(r.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER') AS has_tbl_write
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN pg_roles r
WHERE n.nspname = 'wastepay_data' AND c.relkind IN ('r', 'p')
  AND r.rolname IN ('wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker','wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read')
  AND (has_any_column_privilege(r.oid, c.oid, 'INSERT,UPDATE,REFERENCES') OR has_table_privilege(r.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER'));

-- 4. Detect role membership & SET/INHERIT issues
SELECT r.rolname AS role_name, m.rolname AS member_name, am.inherit_option, am.set_option, am.admin_option
FROM pg_auth_members am
JOIN pg_roles r ON r.oid = am.roleid
JOIN pg_roles m ON m.oid = am.member
ORDER BY r.rolname, m.rolname;

-- 5. Inspect existing cutover_receipt ownership and RLS
SELECT n.nspname, c.relname, pg_get_userbyid(c.relowner) AS owner, c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'wastepay_authz' AND c.relname = 'cutover_receipt';
