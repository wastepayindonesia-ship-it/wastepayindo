-- LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
-- Generated/reviewed for Phase 6 local disposable PostgreSQL remediation only.
-- Purpose: Remediate P0-04 cutover_receipt provenance, ownership, anti-forgery, and p0-managed-readonly-v3 local test receipt.
-- Prerequisites: Disposable local PG; set wastepay.local_remediation = 'local-only-p0' AND wastepay.local_disposable_db = 'local-test-only'.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF current_setting('wastepay.local_remediation', true) IS DISTINCT FROM 'local-only-p0' THEN
    RAISE EXCEPTION 'Refusing execution without wastepay.local_remediation = local-only-p0';
  END IF;
  IF current_setting('wastepay.local_disposable_db', true) IS DISTINCT FROM 'local-test-only' THEN
    RAISE EXCEPTION 'Refusing receipt creation outside local-test-only disposable DB';
  END IF;
END $$;

ALTER SCHEMA wastepay_authz OWNER TO wastepay_authorizer;
REVOKE CREATE ON SCHEMA wastepay_authz FROM PUBLIC, "wastepay_migration",
  "wastepay_app_runtime","wastepay_identity","wastepay_admin","wastepay_core","wastepay_worker",
  "wastepay_customer_read","wastepay_operations_read","wastepay_cashier_read","wastepay_driver_read";

DROP TABLE IF EXISTS wastepay_authz.cutover_receipt;
CREATE TABLE wastepay_authz.cutover_receipt (
  policy_version text PRIMARY KEY CHECK (policy_version = 'p0-managed-readonly-v3'),
  schema_name text NOT NULL CHECK (schema_name = 'wastepay_data'),
  issued_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO wastepay_authz.cutover_receipt (policy_version, schema_name)
VALUES ('p0-managed-readonly-v3', 'wastepay_data');

ALTER TABLE wastepay_authz.cutover_receipt OWNER TO wastepay_authorizer;
ALTER TABLE wastepay_authz.cutover_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_authz.cutover_receipt FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE wastepay_authz.cutover_receipt FROM PUBLIC, "wastepay_migration";
DO $$
DECLARE
  rname text;
BEGIN
  FOREACH rname IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rname) THEN
      EXECUTE format('REVOKE ALL ON TABLE wastepay_authz.cutover_receipt FROM %I', rname);
    END IF;
  END LOOP;
END $$;

GRANT SELECT ("policy_version","schema_name") ON TABLE wastepay_authz.cutover_receipt TO
  "wastepay_app_runtime","wastepay_identity","wastepay_admin","wastepay_core","wastepay_worker",
  "wastepay_customer_read","wastepay_operations_read","wastepay_cashier_read","wastepay_driver_read","wastepay_authorizer";

DROP POLICY IF EXISTS wp_receipt_read ON wastepay_authz.cutover_receipt;
CREATE POLICY wp_receipt_read ON wastepay_authz.cutover_receipt
  FOR SELECT TO "wastepay_app_runtime","wastepay_identity","wastepay_admin","wastepay_core","wastepay_worker",
    "wastepay_customer_read","wastepay_operations_read","wastepay_cashier_read","wastepay_driver_read","wastepay_authorizer"
  USING (policy_version = 'p0-managed-readonly-v3' AND schema_name = 'wastepay_data');

REVOKE CREATE ON SCHEMA wastepay_authz FROM "wastepay_authorizer";
COMMIT;
