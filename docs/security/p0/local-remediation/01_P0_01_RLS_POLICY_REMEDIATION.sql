-- LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
-- Generated/reviewed for Phase 6 local disposable PostgreSQL remediation only.
-- Purpose: Remediate P0-01 RLS policies on all 68 wastepay_data tables.
-- Prerequisites: Disposable local PG; set wastepay.local_remediation = 'local-only-p0'.
-- Required privileges: Ownership / role membership on wastepay_migration & wastepay_authorizer (or local test superuser).

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

DO $$
BEGIN
  IF current_setting('wastepay.local_remediation', true) IS DISTINCT FROM 'local-only-p0' THEN
    RAISE EXCEPTION 'Refusing execution without wastepay.local_remediation = local-only-p0';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS wastepay_authz AUTHORIZATION wastepay_authorizer;
REVOKE ALL ON SCHEMA wastepay_authz FROM PUBLIC;
GRANT USAGE ON SCHEMA wastepay_authz TO
  "wastepay_app_runtime","wastepay_identity","wastepay_admin","wastepay_core","wastepay_worker",
  "wastepay_customer_read","wastepay_operations_read","wastepay_cashier_read","wastepay_driver_read","wastepay_authorizer","wastepay_migration";

-- Remove ALL legacy/non-wp_* policies (including tenant_isolation_policy) on wastepay_data
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'wastepay_data'
      AND (policyname = 'tenant_isolation_policy' OR policyname NOT LIKE 'wp\_%')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
  -- Also drop existing wp_* policies on wastepay_data before cleanly recreating approved definitions
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'wastepay_data' AND policyname LIKE 'wp\_%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- Recreate wastepay_authz helper functions bound strictly to wastepay_data
DO $$
DECLARE
  fn RECORD;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'wastepay_authz'
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s CASCADE', fn.sig);
  END LOOP;
END $$;

CREATE FUNCTION wastepay_authz.context_int(setting text) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT CASE WHEN current_setting(setting,true) ~ '^[0-9]{1,10}$' THEN CASE WHEN current_setting(setting,true)::bigint BETWEEN 1 AND 2147483647 THEN current_setting(setting,true)::integer END END
$fn$;
ALTER FUNCTION wastepay_authz.context_int(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.actor_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT CASE
 WHEN u.role='superadmin' AND t.slug='o2w-core' AND current_setting('app.actor_role',true)='superadmin' THEN 'superadmin'
 WHEN m.role=current_setting('app.actor_role',true) AND (
   (u.role='admin' AND m.role IN ('admin','kasir','petugas','operasional')) OR
   (u.role='kasir' AND m.role IN ('kasir','petugas')) OR u.role=m.role
 ) AND m.role IN ('admin','kasir','petugas','operasional','pelanggan')
 AND (m.role NOT IN ('kasir','petugas','operasional') OR (m."estateId"=wastepay_authz.context_int('app.current_estate_id') AND EXISTS(SELECT 1 FROM wastepay_data."Estate" e WHERE e.id=m."estateId" AND e."tenantId"=u."tenantId")))
 AND (m.role<>'pelanggan' OR (u."customerId"=wastepay_authz.context_int('app.actor_customer_id') AND EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p.id=u."customerId" AND p."tenantId"=u."tenantId" AND p."deletedAt" IS NULL))) THEN m.role END
 FROM wastepay_data."User" u JOIN wastepay_data."Tenant" t ON t.id=u."tenantId" AND t.status='aktif'
 LEFT JOIN wastepay_data."TenantMembership" m ON m."userId"=u.id AND m."tenantId"=u."tenantId" AND m.aktif
 WHERE u.id=wastepay_authz.context_int('app.actor_user_id') AND u.aktif AND u."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'')
$fn$;
ALTER FUNCTION wastepay_authz.actor_role() OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.customer_in_estate(customer_id integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p JOIN wastepay_data."House" h ON h.id=p."houseId" AND h."tenantId"=p."tenantId" WHERE p.id=customer_id AND p."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND p."deletedAt" IS NULL AND h."estateId"=wastepay_authz.context_int('app.current_estate_id'))
$fn$;
ALTER FUNCTION wastepay_authz.customer_in_estate(integer) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.driver_task(task_id integer, customer_id integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Pengangkutan" x JOIN wastepay_data."Petugas" d ON d.id=x."petugasId" AND d."tenantId"=x."tenantId" AND d.aktif AND d."deletedAt" IS NULL JOIN wastepay_data."Jadwal" j ON j.id=x."jadwalId" AND j."tenantId"=x."tenantId" AND j."pelangganId"=x."pelangganId" AND j.aktif JOIN wastepay_data."Rute" r ON r.id=j."ruteId" AND r."tenantId"=x."tenantId" AND r."petugasId"=d.id AND r.aktif WHERE x."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND x."deletedAt" IS NULL AND x.status='terjadwal' AND d."userId"=wastepay_authz.context_int('app.actor_user_id') AND (task_id IS NULL OR x.id=task_id) AND (customer_id IS NULL OR x."pelangganId"=customer_id) AND wastepay_authz.customer_in_estate(x."pelangganId") AND x.tanggal>=date_trunc('day',CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')-interval '7 hours' AND x.tanggal<date_trunc('day',CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')-interval '7 hours'+interval '1 day')
$fn$;
ALTER FUNCTION wastepay_authz.driver_task(integer, integer) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_user(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."User" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."customerId" IS NULL OR t."tenantId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."customerId" AND p."tenantId"=t."tenantId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_user(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_wilayah(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Wilayah" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."zonaId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Zona" p WHERE p."id"=t."zonaId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_wilayah(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_zona(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Zona" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_zona(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_zonapetugas(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."ZonaPetugas" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."zonaId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Zona" p WHERE p."id"=t."zonaId" AND p."tenantId"=t."tenantId")) AND (t."petugasId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Petugas" p WHERE p."id"=t."petugasId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_zonapetugas(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_kategoritarif(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."KategoriTarif" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_kategoritarif(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_paket(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Paket" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_paket(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_pelanggan(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."houseId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."House" p WHERE p."id"=t."houseId" AND p."tenantId"=t."tenantId")) AND (t."indukKolektifId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."indukKolektifId" AND p."tenantId"=t."tenantId")) AND (t."wilayahId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Wilayah" p WHERE p."id"=t."wilayahId" AND p."tenantId"=t."tenantId")) AND (t."paketId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Paket" p WHERE p."id"=t."paketId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_pelanggan(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_petugas(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Petugas" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."wilayahId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Wilayah" p WHERE p."id"=t."wilayahId" AND p."tenantId"=t."tenantId")) AND (t."userId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."userId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_petugas(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_lokasipetugas(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."LokasiPetugas" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."petugasId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Petugas" p WHERE p."id"=t."petugasId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_lokasipetugas(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_kendaraan(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Kendaraan" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."petugasId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Petugas" p WHERE p."id"=t."petugasId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_kendaraan(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_lokasikendaraan(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."LokasiKendaraan" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."kendaraanId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Kendaraan" p WHERE p."id"=t."kendaraanId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_lokasikendaraan(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_titiktransit(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TitikTransit" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_titiktransit(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_rute(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Rute" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."wilayahId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Wilayah" p WHERE p."id"=t."wilayahId" AND p."tenantId"=t."tenantId")) AND (t."zonaId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Zona" p WHERE p."id"=t."zonaId" AND p."tenantId"=t."tenantId")) AND (t."kendaraanId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Kendaraan" p WHERE p."id"=t."kendaraanId" AND p."tenantId"=t."tenantId")) AND (t."petugasId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Petugas" p WHERE p."id"=t."petugasId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_rute(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_jadwal(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Jadwal" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."pelangganId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."pelangganId" AND p."tenantId"=t."tenantId")) AND (t."ruteId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Rute" p WHERE p."id"=t."ruteId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_jadwal(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tagihan(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Tagihan" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."pelangganId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."pelangganId" AND p."tenantId"=t."tenantId")) AND (t."houseId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."House" p WHERE p."id"=t."houseId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_tagihan(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_pembayaran(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Pembayaran" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."tagihanId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Tagihan" p WHERE p."id"=t."tagihanId" AND p."tenantId"=t."tenantId")) AND (t."pelangganId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."pelangganId" AND p."tenantId"=t."tenantId")) AND (t."verifiedById" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."verifiedById" AND p."tenantId"=t."tenantId")) AND EXISTS(SELECT 1 FROM wastepay_data."Tagihan" b WHERE b.id=t."tagihanId" AND b."pelangganId"=t."pelangganId" AND b."tenantId"=t."tenantId"))
$fn$;
ALTER FUNCTION wastepay_authz.row_pembayaran(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_pengangkutan(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Pengangkutan" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."pelangganId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."pelangganId" AND p."tenantId"=t."tenantId")) AND (t."petugasId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Petugas" p WHERE p."id"=t."petugasId" AND p."tenantId"=t."tenantId")) AND (t."kendaraanId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Kendaraan" p WHERE p."id"=t."kendaraanId" AND p."tenantId"=t."tenantId")) AND (t."jadwalId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Jadwal" p WHERE p."id"=t."jadwalId" AND p."tenantId"=t."tenantId")) AND (t."zonaId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Zona" p WHERE p."id"=t."zonaId" AND p."tenantId"=t."tenantId")) AND (t."tpaId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Tpa" p WHERE p."id"=t."tpaId" AND p."tenantId"=t."tenantId")) AND (t."jadwalId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Jadwal" j WHERE j.id=t."jadwalId" AND j."pelangganId"=t."pelangganId" AND j."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_pengangkutan(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_komplain(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Komplain" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."pelangganId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."pelangganId" AND p."tenantId"=t."tenantId")) AND (t."resolvedById" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."resolvedById" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_komplain(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_libursementara(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."LiburSementara" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."pelangganId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."pelangganId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_libursementara(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_pengumuman(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Pengumuman" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."untukWilayahId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Wilayah" p WHERE p."id"=t."untukWilayahId" AND p."tenantId"=t."tenantId")) AND (t."createdById" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."createdById" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_pengumuman(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_pengeluaran(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Pengeluaran" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."dicatatById" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."dicatatById" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_pengeluaran(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tpa(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Tpa" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_tpa(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_auditlog(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."AuditLog" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."userId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."userId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_auditlog(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_notifikasi(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Notifikasi" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."pelangganId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."pelangganId" AND p."tenantId"=t."tenantId")) AND (t."createdById" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."createdById" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_notifikasi(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_rekonsiliasi(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Rekonsiliasi" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."userId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."userId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_rekonsiliasi(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_pengaturan(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Pengaturan" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_pengaturan(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_duitkutransaction(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."DuitkuTransaction" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."pembayaranId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pembayaran" p WHERE p."id"=t."pembayaranId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_duitkutransaction(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_absensi(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Absensi" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."petugasId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Petugas" p WHERE p."id"=t."petugasId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_absensi(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_klaimpetugas(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."KlaimPetugas" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."petugasId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Petugas" p WHERE p."id"=t."petugasId" AND p."tenantId"=t."tenantId")) AND (t."diperiksaById" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."diperiksaById" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_klaimpetugas(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_chatpesan(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."ChatPesan" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."petugasId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Petugas" p WHERE p."id"=t."petugasId" AND p."tenantId"=t."tenantId")) AND (t."userId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."userId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_chatpesan(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_artikel(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Artikel" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."penulisId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."penulisId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_artikel(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_produk(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Produk" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_produk(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_shopeeaffiliateproduct(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."ShopeeAffiliateProduct" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_shopeeaffiliateproduct(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_marketplaceorder(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."MarketplaceOrder" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_marketplaceorder(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_marketplaceorderitem(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."MarketplaceOrderItem" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."orderId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."MarketplaceOrder" p WHERE p."id"=t."orderId" AND p."tenantId"=t."tenantId")) AND (t."produkId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Produk" p WHERE p."id"=t."produkId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_marketplaceorderitem(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_kategoripickup(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."KategoriPickup" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_kategoripickup(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_pesananpickup(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."PesananPickup" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."kategoriPickupId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."KategoriPickup" p WHERE p."id"=t."kategoriPickupId" AND p."tenantId"=t."tenantId")) AND (t."petugasId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Petugas" p WHERE p."id"=t."petugasId" AND p."tenantId"=t."tenantId")) AND (t."kendaraanId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Kendaraan" p WHERE p."id"=t."kendaraanId" AND p."tenantId"=t."tenantId")) AND (t."pelangganId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."pelangganId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_pesananpickup(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tenantdomain(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TenantDomain" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_tenantdomain(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_mitraregistration(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."MitraRegistration" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_mitraregistration(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tenantwhatsappconfig(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TenantWhatsAppConfig" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_tenantwhatsappconfig(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tenantquotausage(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TenantQuotaUsage" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_tenantquotausage(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tenantpaymentconfig(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TenantPaymentConfig" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_tenantpaymentconfig(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tenantledger(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TenantLedger" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_tenantledger(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tenantpayout(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TenantPayout" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_tenantpayout(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tenantmembership(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TenantMembership" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."userId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."User" p WHERE p."id"=t."userId" AND p."tenantId"=t."tenantId")) AND (t."estateId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Estate" p WHERE p."id"=t."estateId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_tenantmembership(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tenantsubscription(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TenantSubscription" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_tenantsubscription(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_tenantkecamatanallocation(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."TenantKecamatanAllocation" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_tenantkecamatanallocation(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_estate(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Estate" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''))
$fn$;
ALTER FUNCTION wastepay_authz.row_estate(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_estatearea(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."EstateArea" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."estateId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Estate" p WHERE p."id"=t."estateId" AND p."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_estatearea(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_house(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."House" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."estateId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Estate" p WHERE p."id"=t."estateId" AND p."tenantId"=t."tenantId")) AND (t."areaId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."EstateArea" p WHERE p."id"=t."areaId" AND p."tenantId"=t."tenantId")) AND (t."areaId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."EstateArea" a WHERE a.id=t."areaId" AND a."estateId"=t."estateId" AND a."tenantId"=t."tenantId")))
$fn$;
ALTER FUNCTION wastepay_authz.row_house(text) OWNER TO wastepay_authorizer;
CREATE FUNCTION wastepay_authz.row_occupancy(row_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
SELECT EXISTS(SELECT 1 FROM wastepay_data."Occupancy" t WHERE t.id::text=row_id AND t."tenantId"=NULLIF(current_setting('app.current_tenant_id',true),'') AND (t."houseId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."House" p WHERE p."id"=t."houseId" AND p."tenantId"=t."tenantId")) AND (t."estateId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Estate" p WHERE p."id"=t."estateId" AND p."tenantId"=t."tenantId")) AND (t."pelangganId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."id"=t."pelangganId" AND p."tenantId"=t."tenantId")) AND EXISTS(SELECT 1 FROM wastepay_data."House" h WHERE h.id=t."houseId" AND h."estateId"=t."estateId" AND h."tenantId"=t."tenantId"))
$fn$;
ALTER FUNCTION wastepay_authz.row_occupancy(text) OWNER TO wastepay_authorizer;

-- Enforce ENABLE + FORCE RLS and ownership on all 68 wastepay_data tables
ALTER TABLE wastepay_data."Absensi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Absensi" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Absensi" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Artikel" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Artikel" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Artikel" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."AuditLog" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."AuditLog" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Cart" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Cart" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Cart" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."CartItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."CartItem" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."CartItem" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Category" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Category" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Category" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."ChatPesan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."ChatPesan" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."ChatPesan" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."DuitkuTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."DuitkuTransaction" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."DuitkuTransaction" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Estate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Estate" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Estate" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."EstateArea" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."EstateArea" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."EstateArea" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."House" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."House" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."House" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Jadwal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Jadwal" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Jadwal" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."KategoriPickup" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."KategoriPickup" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."KategoriPickup" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."KategoriTarif" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."KategoriTarif" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."KategoriTarif" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."KecamatanQuota" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."KecamatanQuota" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."KecamatanQuota" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Kelurahan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Kelurahan" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Kelurahan" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Kendaraan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Kendaraan" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Kendaraan" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."KlaimPetugas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."KlaimPetugas" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."KlaimPetugas" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Komplain" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Komplain" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Komplain" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."LiburSementara" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."LiburSementara" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."LiburSementara" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."LokasiKendaraan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."LokasiKendaraan" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."LokasiKendaraan" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."LokasiPetugas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."LokasiPetugas" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."LokasiPetugas" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."MarketplaceOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."MarketplaceOrder" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."MarketplaceOrder" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."MarketplaceOrderItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."MarketplaceOrderItem" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."MarketplaceOrderItem" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."MitraRegistration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."MitraRegistration" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."MitraRegistration" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Notifikasi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Notifikasi" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Notifikasi" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Occupancy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Occupancy" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Occupancy" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Order" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Order" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."OrderItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."OrderItem" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."OrderItem" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Paket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Paket" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Paket" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Payment" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Payment" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Pelanggan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pelanggan" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pelanggan" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Pembayaran" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pembayaran" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pembayaran" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Pengangkutan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pengangkutan" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pengangkutan" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Pengaturan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pengaturan" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pengaturan" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Pengeluaran" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pengeluaran" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pengeluaran" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Pengumuman" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pengumuman" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Pengumuman" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."PesananPickup" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."PesananPickup" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."PesananPickup" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Petugas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Petugas" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Petugas" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Product" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Product" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Product" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."ProductImage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."ProductImage" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."ProductImage" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Produk" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Produk" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Produk" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Rekonsiliasi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Rekonsiliasi" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Rekonsiliasi" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Rute" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Rute" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Rute" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."SellerOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."SellerOrder" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."SellerOrder" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."SellerProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."SellerProfile" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."SellerProfile" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Shipment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Shipment" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Shipment" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."ShopeeAffiliateProduct" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."ShopeeAffiliateProduct" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."ShopeeAffiliateProduct" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Tagihan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Tagihan" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Tagihan" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Tenant" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Tenant" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TenantDomain" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantDomain" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantDomain" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TenantKecamatanAllocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantKecamatanAllocation" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantKecamatanAllocation" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TenantLedger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantLedger" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantLedger" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TenantMembership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantMembership" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantMembership" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TenantPaymentConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantPaymentConfig" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantPaymentConfig" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TenantPayout" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantPayout" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantPayout" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TenantQuotaUsage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantQuotaUsage" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantQuotaUsage" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TenantSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantSubscription" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantSubscription" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TenantWhatsAppConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantWhatsAppConfig" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TenantWhatsAppConfig" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."TitikTransit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TitikTransit" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."TitikTransit" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Tpa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Tpa" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Tpa" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."User" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."User" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Wilayah" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Wilayah" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Wilayah" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."Zona" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Zona" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."Zona" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."ZonaPetugas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."ZonaPetugas" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."ZonaPetugas" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."_RuteKelurahans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."_RuteKelurahans" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."_RuteKelurahans" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."_RuteZonas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."_RuteZonas" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."_RuteZonas" OWNER TO wastepay_migration;
ALTER TABLE wastepay_data."_prisma_migrations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."_prisma_migrations" FORCE ROW LEVEL SECURITY;
ALTER TABLE wastepay_data."_prisma_migrations" OWNER TO wastepay_migration;

-- Create approved allow + restrictive gate policies across wastepay_data
CREATE POLICY wp_migration_history ON wastepay_data."_prisma_migrations" FOR ALL TO wastepay_migration USING(true) WITH CHECK(true);
CREATE POLICY wp_identity_allow ON wastepay_data."User" FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_identity_gate ON wastepay_data."User" AS RESTRICTIVE FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_identity_allow ON wastepay_data."TenantMembership" FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_identity_gate ON wastepay_data."TenantMembership" AS RESTRICTIVE FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_identity_allow ON wastepay_data."Tenant" FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_identity_gate ON wastepay_data."Tenant" AS RESTRICTIVE FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_identity_allow ON wastepay_data."TenantDomain" FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_identity_gate ON wastepay_data."TenantDomain" AS RESTRICTIVE FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_identity_allow ON wastepay_data."Petugas" FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_identity_gate ON wastepay_data."Petugas" AS RESTRICTIVE FOR SELECT TO wastepay_identity USING(true);
CREATE POLICY wp_authz_allow ON wastepay_data."User" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."User" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Wilayah" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Wilayah" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Zona" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Zona" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."ZonaPetugas" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."ZonaPetugas" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."KategoriTarif" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."KategoriTarif" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Paket" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Paket" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Pelanggan" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Pelanggan" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Petugas" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Petugas" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."LokasiPetugas" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."LokasiPetugas" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Kendaraan" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Kendaraan" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."LokasiKendaraan" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."LokasiKendaraan" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."TitikTransit" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TitikTransit" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Rute" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Rute" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Jadwal" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Jadwal" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Tagihan" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Tagihan" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Pembayaran" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Pembayaran" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Pengangkutan" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Pengangkutan" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Komplain" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Komplain" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."LiburSementara" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."LiburSementara" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Pengumuman" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Pengumuman" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Pengeluaran" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Pengeluaran" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Tpa" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Tpa" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."AuditLog" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."AuditLog" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Notifikasi" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Notifikasi" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Rekonsiliasi" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Rekonsiliasi" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Pengaturan" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Pengaturan" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."DuitkuTransaction" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."DuitkuTransaction" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Absensi" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Absensi" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."KlaimPetugas" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."KlaimPetugas" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."ChatPesan" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."ChatPesan" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Artikel" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Artikel" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Produk" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Produk" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."ShopeeAffiliateProduct" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."ShopeeAffiliateProduct" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."MarketplaceOrder" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."MarketplaceOrder" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."MarketplaceOrderItem" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."MarketplaceOrderItem" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."KategoriPickup" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."KategoriPickup" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."PesananPickup" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."PesananPickup" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Tenant" FOR SELECT TO wastepay_authorizer USING (true);
CREATE POLICY wp_authz_gate ON wastepay_data."Tenant" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING (true);
CREATE POLICY wp_authz_allow ON wastepay_data."TenantDomain" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TenantDomain" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."MitraRegistration" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."MitraRegistration" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."TenantWhatsAppConfig" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TenantWhatsAppConfig" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."TenantQuotaUsage" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TenantQuotaUsage" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."TenantPaymentConfig" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TenantPaymentConfig" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."TenantLedger" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TenantLedger" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."TenantPayout" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TenantPayout" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."TenantMembership" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TenantMembership" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."TenantSubscription" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TenantSubscription" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."TenantKecamatanAllocation" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."TenantKecamatanAllocation" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Estate" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Estate" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."EstateArea" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."EstateArea" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."House" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."House" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_allow ON wastepay_data."Occupancy" FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_authz_gate ON wastepay_data."Occupancy" AS RESTRICTIVE FOR SELECT TO wastepay_authorizer USING ("tenantId"=NULLIF(current_setting('app.current_tenant_id',true),''));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Pelanggan" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Pelanggan" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."House" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_house(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."House" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_house(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Estate" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_estate(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Estate" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_estate(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."EstateArea" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_estatearea(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."EstateArea" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_estatearea(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Tagihan" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_tagihan(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Tagihan" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_tagihan(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Pembayaran" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_pembayaran(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Pembayaran" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_pembayaran(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Pengangkutan" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_pengangkutan(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Pengangkutan" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_pengangkutan(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Petugas" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_petugas(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Petugas" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_petugas(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Jadwal" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_jadwal(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Jadwal" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_jadwal(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Rute" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_rute(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Rute" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_rute(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Wilayah" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_wilayah(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Wilayah" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_wilayah(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Zona" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_zona(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Zona" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_zona(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."ZonaPetugas" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_zonapetugas(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."ZonaPetugas" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_zonapetugas(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Occupancy" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_occupancy(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Occupancy" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_occupancy(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."KategoriTarif" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_kategoritarif(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."KategoriTarif" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_kategoritarif(id::text));
CREATE POLICY wp_app_runtime_allow ON wastepay_data."Paket" FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_paket(id::text));
CREATE POLICY wp_app_runtime_gate ON wastepay_data."Paket" AS RESTRICTIVE FOR SELECT TO "wastepay_app_runtime" USING (wastepay_authz.actor_role()='admin' AND wastepay_authz.row_paket(id::text));
CREATE POLICY wp_customer_read_allow ON wastepay_data."Pelanggan" FOR SELECT TO "wastepay_customer_read" USING (wastepay_authz.actor_role()='pelanggan' AND id=wastepay_authz.context_int('app.actor_customer_id') AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_customer_read_gate ON wastepay_data."Pelanggan" AS RESTRICTIVE FOR SELECT TO "wastepay_customer_read" USING (wastepay_authz.actor_role()='pelanggan' AND id=wastepay_authz.context_int('app.actor_customer_id') AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_customer_read_allow ON wastepay_data."Tagihan" FOR SELECT TO "wastepay_customer_read" USING (wastepay_authz.actor_role()='pelanggan' AND "pelangganId"=wastepay_authz.context_int('app.actor_customer_id') AND wastepay_authz.row_tagihan(id::text));
CREATE POLICY wp_customer_read_gate ON wastepay_data."Tagihan" AS RESTRICTIVE FOR SELECT TO "wastepay_customer_read" USING (wastepay_authz.actor_role()='pelanggan' AND "pelangganId"=wastepay_authz.context_int('app.actor_customer_id') AND wastepay_authz.row_tagihan(id::text));
CREATE POLICY wp_operations_read_allow ON wastepay_data."Pelanggan" FOR SELECT TO "wastepay_operations_read" USING (wastepay_authz.actor_role()='operasional' AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_operations_read_gate ON wastepay_data."Pelanggan" AS RESTRICTIVE FOR SELECT TO "wastepay_operations_read" USING (wastepay_authz.actor_role()='operasional' AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_operations_read_allow ON wastepay_data."House" FOR SELECT TO "wastepay_operations_read" USING (wastepay_authz.actor_role()='operasional' AND "estateId"=wastepay_authz.context_int('app.current_estate_id') AND wastepay_authz.row_house(id::text));
CREATE POLICY wp_operations_read_gate ON wastepay_data."House" AS RESTRICTIVE FOR SELECT TO "wastepay_operations_read" USING (wastepay_authz.actor_role()='operasional' AND "estateId"=wastepay_authz.context_int('app.current_estate_id') AND wastepay_authz.row_house(id::text));
CREATE POLICY wp_cashier_read_allow ON wastepay_data."Pelanggan" FOR SELECT TO "wastepay_cashier_read" USING (wastepay_authz.actor_role()='kasir' AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_cashier_read_gate ON wastepay_data."Pelanggan" AS RESTRICTIVE FOR SELECT TO "wastepay_cashier_read" USING (wastepay_authz.actor_role()='kasir' AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_cashier_read_allow ON wastepay_data."House" FOR SELECT TO "wastepay_cashier_read" USING (wastepay_authz.actor_role()='kasir' AND "estateId"=wastepay_authz.context_int('app.current_estate_id') AND wastepay_authz.row_house(id::text));
CREATE POLICY wp_cashier_read_gate ON wastepay_data."House" AS RESTRICTIVE FOR SELECT TO "wastepay_cashier_read" USING (wastepay_authz.actor_role()='kasir' AND "estateId"=wastepay_authz.context_int('app.current_estate_id') AND wastepay_authz.row_house(id::text));
CREATE POLICY wp_operations_read_allow ON wastepay_data."Pengangkutan" FOR SELECT TO "wastepay_operations_read" USING (wastepay_authz.actor_role()='operasional' AND wastepay_authz.customer_in_estate("pelangganId") AND wastepay_authz.row_pengangkutan(id::text));
CREATE POLICY wp_operations_read_gate ON wastepay_data."Pengangkutan" AS RESTRICTIVE FOR SELECT TO "wastepay_operations_read" USING (wastepay_authz.actor_role()='operasional' AND wastepay_authz.customer_in_estate("pelangganId") AND wastepay_authz.row_pengangkutan(id::text));
CREATE POLICY wp_cashier_read_allow ON wastepay_data."Tagihan" FOR SELECT TO "wastepay_cashier_read" USING (wastepay_authz.actor_role()='kasir' AND wastepay_authz.customer_in_estate("pelangganId") AND ("houseId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."House" h WHERE h.id="Tagihan"."houseId" AND h."estateId"=wastepay_authz.context_int('app.current_estate_id'))) AND wastepay_authz.row_tagihan(id::text));
CREATE POLICY wp_cashier_read_gate ON wastepay_data."Tagihan" AS RESTRICTIVE FOR SELECT TO "wastepay_cashier_read" USING (wastepay_authz.actor_role()='kasir' AND wastepay_authz.customer_in_estate("pelangganId") AND ("houseId" IS NULL OR EXISTS(SELECT 1 FROM wastepay_data."House" h WHERE h.id="Tagihan"."houseId" AND h."estateId"=wastepay_authz.context_int('app.current_estate_id'))) AND wastepay_authz.row_tagihan(id::text));
CREATE POLICY wp_cashier_read_allow ON wastepay_data."Pembayaran" FOR SELECT TO "wastepay_cashier_read" USING (wastepay_authz.actor_role()='kasir' AND wastepay_authz.customer_in_estate("pelangganId") AND EXISTS(SELECT 1 FROM wastepay_data."Tagihan" b WHERE b.id="Pembayaran"."tagihanId" AND b."pelangganId"="Pembayaran"."pelangganId") AND wastepay_authz.row_pembayaran(id::text));
CREATE POLICY wp_cashier_read_gate ON wastepay_data."Pembayaran" AS RESTRICTIVE FOR SELECT TO "wastepay_cashier_read" USING (wastepay_authz.actor_role()='kasir' AND wastepay_authz.customer_in_estate("pelangganId") AND EXISTS(SELECT 1 FROM wastepay_data."Tagihan" b WHERE b.id="Pembayaran"."tagihanId" AND b."pelangganId"="Pembayaran"."pelangganId") AND wastepay_authz.row_pembayaran(id::text));
CREATE POLICY wp_driver_read_allow ON wastepay_data."Pelanggan" FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND wastepay_authz.driver_task(NULL,id) AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_driver_read_gate ON wastepay_data."Pelanggan" AS RESTRICTIVE FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND wastepay_authz.driver_task(NULL,id) AND wastepay_authz.row_pelanggan(id::text));
CREATE POLICY wp_driver_read_allow ON wastepay_data."Pengangkutan" FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND wastepay_authz.driver_task(id,"pelangganId") AND wastepay_authz.row_pengangkutan(id::text));
CREATE POLICY wp_driver_read_gate ON wastepay_data."Pengangkutan" AS RESTRICTIVE FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND wastepay_authz.driver_task(id,"pelangganId") AND wastepay_authz.row_pengangkutan(id::text));
CREATE POLICY wp_driver_read_allow ON wastepay_data."Petugas" FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND "userId"=wastepay_authz.context_int('app.actor_user_id') AND wastepay_authz.row_petugas(id::text));
CREATE POLICY wp_driver_read_gate ON wastepay_data."Petugas" AS RESTRICTIVE FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND "userId"=wastepay_authz.context_int('app.actor_user_id') AND wastepay_authz.row_petugas(id::text));
CREATE POLICY wp_driver_read_allow ON wastepay_data."Rute" FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND EXISTS(SELECT 1 FROM wastepay_data."Jadwal" j WHERE j."ruteId"="Rute".id) AND wastepay_authz.row_rute(id::text));
CREATE POLICY wp_driver_read_gate ON wastepay_data."Rute" AS RESTRICTIVE FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND EXISTS(SELECT 1 FROM wastepay_data."Jadwal" j WHERE j."ruteId"="Rute".id) AND wastepay_authz.row_rute(id::text));
CREATE POLICY wp_driver_read_allow ON wastepay_data."Jadwal" FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND EXISTS(SELECT 1 FROM wastepay_data."Pengangkutan" x WHERE x."jadwalId"="Jadwal".id) AND wastepay_authz.row_jadwal(id::text));
CREATE POLICY wp_driver_read_gate ON wastepay_data."Jadwal" AS RESTRICTIVE FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND EXISTS(SELECT 1 FROM wastepay_data."Pengangkutan" x WHERE x."jadwalId"="Jadwal".id) AND wastepay_authz.row_jadwal(id::text));
CREATE POLICY wp_driver_read_allow ON wastepay_data."House" FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."houseId"="House".id) AND wastepay_authz.row_house(id::text));
CREATE POLICY wp_driver_read_gate ON wastepay_data."House" AS RESTRICTIVE FOR SELECT TO "wastepay_driver_read" USING (wastepay_authz.actor_role()='petugas' AND EXISTS(SELECT 1 FROM wastepay_data."Pelanggan" p WHERE p."houseId"="House".id) AND wastepay_authz.row_house(id::text));
CREATE POLICY wp_core_allow ON wastepay_data."Tenant" FOR SELECT TO "wastepay_core" USING (wastepay_authz.actor_role()='superadmin');
CREATE POLICY wp_core_gate ON wastepay_data."Tenant" AS RESTRICTIVE FOR SELECT TO "wastepay_core" USING (wastepay_authz.actor_role()='superadmin');
COMMIT;
