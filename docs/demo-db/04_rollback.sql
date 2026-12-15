-- WastePay Isolated Demo Database — Step 04: Rollback & Policy Teardown
-- TARGET: Isolated PostgreSQL / Supabase DEMO project ONLY.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF current_setting('wastepay.demo_db_init', true) IS DISTINCT FROM 'isolated-demo-only' THEN
    RAISE EXCEPTION 'Refusing execution without wastepay.demo_db_init = isolated-demo-only';
  END IF;
END $$;

DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND policyname LIKE 'wp\_demo\_%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
    EXECUTE format('ALTER TABLE %I.%I NO FORCE ROW LEVEL SECURITY', pol.schemaname, pol.tablename);
    EXECUTE format('ALTER TABLE %I.%I DISABLE ROW LEVEL SECURITY', pol.schemaname, pol.tablename);
  END LOOP;
END $$;

DROP SCHEMA IF EXISTS wastepay_authz CASCADE;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM wastepay_demo_runtime, wastepay_demo_reset;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM wastepay_demo_runtime, wastepay_demo_reset;
REVOKE USAGE ON SCHEMA public FROM wastepay_demo_runtime, wastepay_demo_reset;

COMMIT;
