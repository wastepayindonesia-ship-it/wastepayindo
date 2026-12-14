-- LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
-- Generated/reviewed for Phase 6/7 local disposable PostgreSQL remediation only.
-- Purpose: Remediate P0-05 function allowlist, search_path, PUBLIC EXECUTE, and default ACLs.
-- Prerequisites: Disposable local PG; set wastepay.local_remediation = 'local-only-p0'.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF current_setting('wastepay.local_remediation', true) IS DISTINCT FROM 'local-only-p0' THEN
    RAISE EXCEPTION 'Refusing execution without wastepay.local_remediation = local-only-p0';
  END IF;
END $$;

-- Harden only explicitly allowlisted wastepay_authz functions: owned by wastepay_authorizer, pinned search_path=pg_catalog, revoke PUBLIC execute
DO $$
DECLARE
  fn RECORD;
  allowed_names text[] := ARRAY[
    'actor_role','context_int','customer_in_estate','driver_task',
    'row_absensi','row_artikel','row_auditlog','row_chatpesan','row_duitkutransaction',
    'row_estate','row_estatearea','row_house','row_jadwal','row_kategoripickup',
    'row_kategoritarif','row_kendaraan','row_klaimpetugas','row_komplain','row_libursementara',
    'row_lokasikendaraan','row_lokasipetugas','row_marketplaceorder','row_marketplaceorderitem',
    'row_mitraregistration','row_notifikasi','row_occupancy','row_paket','row_pelanggan',
    'row_pembayaran','row_pengangkutan','row_pengaturan','row_pengeluaran','row_pengumuman',
    'row_pesananpickup','row_petugas','row_produk','row_rekonsiliasi','row_rute',
    'row_shopeeaffiliateproduct','row_tagihan','row_tenantdomain','row_tenantkecamatanallocation',
    'row_tenantledger','row_tenantmembership','row_tenantpaymentconfig','row_tenantpayout',
    'row_tenantquotausage','row_tenantsubscription','row_tenantwhatsappconfig',
    'row_titiktransit','row_tpa','row_user','row_wilayah','row_zona','row_zonapetugas'
  ];
BEGIN
  FOR fn IN
    SELECT p.proname, p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'wastepay_authz'
  LOOP
    IF NOT (fn.proname = ANY(allowed_names)) THEN
      RAISE EXCEPTION 'Unexpected function in wastepay_authz: %', fn.sig;
    END IF;
    EXECUTE format('ALTER FUNCTION %s OWNER TO wastepay_authorizer', fn.sig);
    EXECUTE format('ALTER FUNCTION %s SET search_path = pg_catalog', fn.sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO wastepay_app_runtime, wastepay_core, wastepay_customer_read, wastepay_operations_read, wastepay_cashier_read, wastepay_driver_read, wastepay_authorizer', fn.sig);
  END LOOP;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wastepay_data FROM PUBLIC;

-- Lock down default privileges for application-controlled object creators
ALTER DEFAULT PRIVILEGES FOR ROLE "wastepay_migration" IN SCHEMA wastepay_data
  REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE "wastepay_migration" IN SCHEMA wastepay_data
  REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE "wastepay_migration" IN SCHEMA wastepay_data
  REVOKE ALL ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE "wastepay_authorizer" IN SCHEMA wastepay_authz
  REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE "wastepay_authorizer" IN SCHEMA wastepay_authz
  REVOKE ALL ON FUNCTIONS FROM PUBLIC;

-- Provider-owned defaults notice (do not assume superuser on managed hosts)
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['postgres','supabase_admin'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      IF pg_has_role(current_user, r, 'SET') THEN
        EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA wastepay_data REVOKE ALL ON TABLES FROM PUBLIC', r);
        EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA wastepay_data REVOKE ALL ON SEQUENCES FROM PUBLIC', r);
        EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA wastepay_data REVOKE ALL ON FUNCTIONS FROM PUBLIC', r);
      ELSE
        RAISE NOTICE 'BLOCKED provider-owned default ACL for role % (requires provider intervention)', r;
      END IF;
    END IF;
  END LOOP;
END $$;

COMMIT;
