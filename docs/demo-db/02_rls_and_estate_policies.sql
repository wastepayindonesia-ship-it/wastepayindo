-- WastePay Isolated Demo Database — Step 02: Fail-Closed Tenant & Estate RLS Policies
-- TARGET: Isolated PostgreSQL / Supabase DEMO project ONLY.
-- Safety guard:
--   SET LOCAL wastepay.demo_db_init = 'isolated-demo-only';

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF current_setting('wastepay.demo_db_init', true) IS DISTINCT FROM 'isolated-demo-only' THEN
    RAISE EXCEPTION 'Refusing execution without wastepay.demo_db_init = isolated-demo-only';
  END IF;
END $$;

DROP FUNCTION IF EXISTS wastepay_authz.current_tenant_id() CASCADE;
DROP FUNCTION IF EXISTS wastepay_authz.current_estate_id() CASCADE;
DROP FUNCTION IF EXISTS wastepay_authz.actor_role() CASCADE;
DROP FUNCTION IF EXISTS wastepay_authz.customer_in_estate(integer) CASCADE;

CREATE FUNCTION wastepay_authz.current_tenant_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')
$$;
ALTER FUNCTION wastepay_authz.current_tenant_id() OWNER TO wastepay_demo_authorizer;

CREATE FUNCTION wastepay_authz.current_estate_id()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT CASE
    WHEN NULLIF(current_setting('app.current_estate_id', true), '') ~ '^[0-9]{1,9}$'
    THEN current_setting('app.current_estate_id', true)::integer
    ELSE NULL
  END
$$;
ALTER FUNCTION wastepay_authz.current_estate_id() OWNER TO wastepay_demo_authorizer;

CREATE FUNCTION wastepay_authz.actor_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT NULLIF(current_setting('app.actor_role', true), '')
$$;
ALTER FUNCTION wastepay_authz.actor_role() OWNER TO wastepay_demo_authorizer;

CREATE FUNCTION wastepay_authz.customer_in_estate(p_customer_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public."Pelanggan" p
    JOIN public."House" h ON h.id = p."houseId" AND h."tenantId" = p."tenantId"
    WHERE p.id = p_customer_id
      AND p."tenantId" = wastepay_authz.current_tenant_id()
      AND p."deletedAt" IS NULL
      AND h."estateId" = wastepay_authz.current_estate_id()
  )
$$;
ALTER FUNCTION wastepay_authz.customer_in_estate(integer) OWNER TO wastepay_demo_authorizer;

-- Tenant-scoped core/business tables: enable & force RLS
DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'TenantMembership',
    'User',
    'Estate',
    'EstateArea',
    'House',
    'Occupancy',
    'Pelanggan',
    'Tagihan',
    'Pembayaran',
    'DuitkuTransaction',
    'TenantLedger',
    'TenantPayout',
    'TenantPaymentConfig',
    'TenantSubscription',
    'TenantDomain',
    'TenantWhatsAppConfig',
    'TenantQuotaUsage',
    'Petugas',
    'Kendaraan',
    'Rute',
    'Jadwal',
    'Pengangkutan',
    'Komplain',
    'Absensi',
    'KlaimPetugas',
    'AuditLog',
    'Notifikasi'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS wp_demo_tenant_isolation ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY wp_demo_tenant_isolation ON public.%I AS PERMISSIVE FOR ALL TO wastepay_demo_runtime, wastepay_demo_authorizer USING ("tenantId" = wastepay_authz.current_tenant_id() OR wastepay_authz.actor_role() = ''superadmin'' OR current_user = ''wastepay_demo_authorizer'') WITH CHECK ("tenantId" = wastepay_authz.current_tenant_id() OR wastepay_authz.actor_role() = ''superadmin'' OR current_user = ''wastepay_demo_authorizer'')',
      t
    );
  END LOOP;
END $$;

-- Estate-level restrictive policies for single-estate principals (operasional / kasir / petugas)
DROP POLICY IF EXISTS wp_demo_estate_scope_house ON public."House";
CREATE POLICY wp_demo_estate_scope_house
  ON public."House"
  AS RESTRICTIVE
  FOR ALL
  TO wastepay_demo_runtime, wastepay_demo_authorizer
  USING (
    current_user = 'wastepay_demo_authorizer'
    OR wastepay_authz.current_estate_id() IS NULL
    OR "estateId" = wastepay_authz.current_estate_id()
  )
  WITH CHECK (
    current_user = 'wastepay_demo_authorizer'
    OR wastepay_authz.current_estate_id() IS NULL
    OR "estateId" = wastepay_authz.current_estate_id()
  );

DROP POLICY IF EXISTS wp_demo_estate_scope_pelanggan ON public."Pelanggan";
CREATE POLICY wp_demo_estate_scope_pelanggan
  ON public."Pelanggan"
  AS RESTRICTIVE
  FOR ALL
  TO wastepay_demo_runtime, wastepay_demo_authorizer
  USING (
    current_user = 'wastepay_demo_authorizer'
    OR wastepay_authz.current_estate_id() IS NULL
    OR wastepay_authz.customer_in_estate(id)
  )
  WITH CHECK (
    current_user = 'wastepay_demo_authorizer'
    OR wastepay_authz.current_estate_id() IS NULL
    OR EXISTS (
      SELECT 1 FROM public."House" h
      WHERE h.id = "houseId"
        AND h."tenantId" = "tenantId"
        AND h."estateId" = wastepay_authz.current_estate_id()
    )
  );

-- Tenant table itself: platform superadmin sees all, tenant runtime sees active tenant only
ALTER TABLE public."Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Tenant" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wp_demo_tenant_self ON public."Tenant";
CREATE POLICY wp_demo_tenant_self
  ON public."Tenant"
  FOR SELECT
  TO wastepay_demo_runtime, wastepay_demo_authorizer
  USING (
    current_user = 'wastepay_demo_authorizer'
    OR id = wastepay_authz.current_tenant_id()
    OR wastepay_authz.actor_role() = 'superadmin'
  );

COMMIT;
