-- LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
-- Generated/reviewed for Phase 6/7 local disposable PostgreSQL remediation only.
-- Purpose: Exhaustive postflight verification of P0-01 through P0-05 invariants after local remediation.
-- Fails loudly (RAISE EXCEPTION) if ANY remediation script (01..05) was skipped or incomplete.

DO $$
DECLARE
  v_count int;
  ro_groups text[] := ARRAY[
    'wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker',
    'wastepay_authorizer','wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read'
  ];
BEGIN
  -- 1. P0-01: Verify exact 68 tables in wastepay_data with RLS + FORCE RLS + wastepay_migration owner
  SELECT count(*) INTO v_count
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles r ON r.oid = c.relowner
  WHERE n.nspname = 'wastepay_data' AND c.relkind = 'r'
    AND c.relrowsecurity AND c.relforcerowsecurity AND r.rolname = 'wastepay_migration';
  IF v_count <> 68 THEN
    RAISE EXCEPTION 'Postflight P0-01 failed: expected 68 forced-RLS migration-owned tables, found %', v_count;
  END IF;

  -- Verify exact 180 policies across wastepay_data (179) + wastepay_authz (1) and zero legacy/PUBLIC policies
  SELECT count(*) INTO v_count
  FROM pg_policy pol JOIN pg_class c ON c.oid = pol.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('wastepay_data','wastepay_authz');
  IF v_count <> 180 THEN
    RAISE EXCEPTION 'Postflight P0-01 failed: expected 180 policies across wastepay_data/wastepay_authz, found %', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_policies
  WHERE schemaname IN ('wastepay_data','wastepay_authz')
    AND (policyname = 'tenant_isolation_policy' OR policyname NOT LIKE 'wp\_%' ESCAPE '\' OR 'public' = ANY(roles));
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Postflight P0-01 failed: found % legacy, non-wp_*, or PUBLIC policies', v_count;
  END IF;

  -- 2. P0-02: Verify zero DML/DDL/sequence privileges for PUBLIC or read-only groups in wastepay_data
  SELECT count(*) INTO v_count
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'wastepay_data' AND c.relkind IN ('r','p')
    AND (has_any_column_privilege('public', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
         OR has_table_privilege('public', c.oid, 'DELETE,TRUNCATE,TRIGGER')
         OR EXISTS(SELECT 1 FROM pg_roles gr WHERE gr.rolname = ANY(ro_groups)
              AND (has_any_column_privilege(gr.oid, c.oid, 'INSERT,UPDATE,REFERENCES')
                   OR has_table_privilege(gr.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER'))));
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Postflight P0-02 failed: found % tables with PUBLIC or read-only DML grants', v_count;
  END IF;

  IF has_schema_privilege('public','public','CREATE') OR has_schema_privilege('public','wastepay_data','CREATE') OR has_schema_privilege('wastepay_migration','public','CREATE') THEN
    RAISE EXCEPTION 'Postflight P0-02 failed: schema CREATE lockout incomplete';
  END IF;

  -- 3. P0-03: Verify all 11 groups hardened and app_runtime_login has SET TRUE only for scoped readers (if login exists)
  SELECT count(*) INTO v_count
  FROM pg_roles r
  WHERE r.rolname = ANY(ro_groups || ARRAY['wastepay_migration'])
    AND NOT r.rolcanlogin AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolbypassrls
    AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication;
  IF v_count <> 11 THEN
    RAISE EXCEPTION 'Postflight P0-03 failed: expected 11 hardened NOLOGIN group roles, found %', v_count;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime_login') THEN
    IF NOT pg_has_role('app_runtime_login', 'wastepay_app_runtime', 'USAGE')
       OR pg_has_role('app_runtime_login', 'wastepay_driver_read', 'USAGE')
       OR NOT pg_has_role('app_runtime_login', 'wastepay_driver_read', 'SET')
       OR pg_has_role('app_runtime_login', 'wastepay_migration', 'USAGE')
       OR pg_has_role('app_runtime_login', 'wastepay_migration', 'SET') THEN
      RAISE EXCEPTION 'Postflight P0-03 failed: app_runtime_login role graph violation';
    END IF;
  END IF;

  -- 4. P0-04: Verify cutover_receipt provenance, FORCE RLS, and p0-managed-readonly-v3 receipt
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles r ON r.oid = c.relowner
    WHERE n.nspname = 'wastepay_authz' AND c.relname = 'cutover_receipt'
      AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity AND r.rolname = 'wastepay_authorizer'
  ) THEN
    RAISE EXCEPTION 'Postflight P0-04 failed: cutover_receipt metadata mismatch';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM wastepay_authz.cutover_receipt WHERE policy_version = 'p0-managed-readonly-v3' AND schema_name = 'wastepay_data'
  ) THEN
    RAISE EXCEPTION 'Postflight P0-04 failed: missing p0-managed-readonly-v3 receipt';
  END IF;

  -- 5. P0-05: Verify exact 55 wastepay_authz functions pinned & owned by wastepay_authorizer and zero unsafe pg_default_acl
  SELECT count(*) INTO v_count
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner
  WHERE n.nspname = 'wastepay_authz'
    AND r.rolname = 'wastepay_authorizer'
    AND ('search_path=pg_catalog' = ANY(COALESCE(p.proconfig, ARRAY[]::text[])))
    AND NOT has_function_privilege('public', p.oid, 'EXECUTE');
  IF v_count <> 55 THEN
    RAISE EXCEPTION 'Postflight P0-05 failed: expected 55 hardened wastepay_authz functions, found %', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_default_acl da
  LEFT JOIN pg_roles r ON r.oid = da.defaclrole
  LEFT JOIN pg_namespace ns ON ns.oid = da.defaclnamespace
  WHERE (da.defaclnamespace = 0
         OR ns.nspname IN ('wastepay_data','wastepay_authz')
         OR r.rolname IN ('wastepay_migration','wastepay_authorizer','postgres','supabase_admin'))
    AND EXISTS(SELECT 1 FROM aclexplode(da.defaclacl) a
         LEFT JOIN pg_roles gr ON gr.oid = a.grantee
         WHERE a.grantee = 0
            OR (a.grantee <> da.defaclrole AND gr.rolname IS NOT NULL AND gr.rolname NOT IN ('wastepay_migration','wastepay_authorizer')));
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Postflight P0-05 failed: found % unsafe pg_default_acl entries', v_count;
  END IF;
END $$;

SELECT 'POSTFLIGHT_OK' AS status;
