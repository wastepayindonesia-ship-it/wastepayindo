// Metadata-only admission query, before an application query receives a client.
// GUC flags are deliberately not authority for role/ownership separation.
export const READONLY_ATTESTATION_SQL = `SELECT
  pg_has_role(current_user,$1,'USAGE')
  AND NOT EXISTS(SELECT 1 FROM pg_roles r WHERE (pg_has_role(current_user,r.oid,'USAGE') OR pg_has_role(current_user,r.oid,'SET')) AND
    (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolname IN
    ('wastepay_migration','wastepay_authorizer','pg_read_all_data','pg_write_all_data','pg_read_server_files','pg_write_server_files','pg_execute_server_program')))
  AND NOT EXISTS(SELECT 1 FROM pg_class c WHERE pg_has_role(current_user,c.relowner,'USAGE'))
  AND NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN ('wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker') AND r.rolname<>$1 AND (pg_has_role(current_user,r.oid,'USAGE') OR pg_has_role(current_user,r.oid,'SET')))
  AND EXISTS(SELECT 1 FROM wastepay_authz.cutover_receipt WHERE policy_version='p0-readonly-v1') AS safe`;
