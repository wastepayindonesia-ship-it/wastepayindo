-- LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
-- Generated/reviewed for Phase 6 local disposable PostgreSQL remediation only.
-- Purpose: Safe fail-closed containment rollback for local testing.
-- INVARIANT: NEVER restores legacy tenant_isolation_policy, NEVER disables RLS/FORCE RLS,
-- and NEVER grants DML, PUBLIC, or BYPASSRLS privileges. Instead isolates runtime reads fail-closed.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF current_setting('wastepay.local_remediation', true) IS DISTINCT FROM 'local-only-p0' THEN
    RAISE EXCEPTION 'Refusing execution without wastepay.local_remediation = local-only-p0';
  END IF;
END $$;

-- Fail-closed containment: revoke receipt & wastepay_data SELECT from runtime groups so admission rejects immediately
REVOKE SELECT ON wastepay_authz.cutover_receipt FROM
  "wastepay_app_runtime","wastepay_identity","wastepay_admin","wastepay_core","wastepay_worker",
  "wastepay_customer_read","wastepay_operations_read","wastepay_cashier_read","wastepay_driver_read";

DO $$
DECLARE
  rname text;
BEGIN
  FOREACH rname IN ARRAY ARRAY[
    'wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker',
    'wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA wastepay_data FROM %I', rname);
  END LOOP;
END $$;

COMMIT;
