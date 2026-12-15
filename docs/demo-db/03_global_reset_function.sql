-- WastePay Isolated Demo Database — Step 03: Atomic Cross-Instance Global Reset
-- TARGET: Isolated PostgreSQL / Supabase DEMO project ONLY.
-- Provides an advisory-locked atomic reset function so multiple serverless instances
-- observe one shared persistent reset transition without race conditions.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF current_setting('wastepay.demo_db_init', true) IS DISTINCT FROM 'isolated-demo-only' THEN
    RAISE EXCEPTION 'Refusing execution without wastepay.demo_db_init = isolated-demo-only';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS wastepay_authz.demo_reset_log (
  id BIGSERIAL PRIMARY KEY,
  reset_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor TEXT NOT NULL,
  reset_epoch BIGINT NOT NULL
);
ALTER TABLE wastepay_authz.demo_reset_log OWNER TO wastepay_demo_authorizer;

DROP FUNCTION IF EXISTS wastepay_authz.demo_global_reset(text);
CREATE FUNCTION wastepay_authz.demo_global_reset(p_actor text DEFAULT 'demo-reset')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_epoch BIGINT;
  v_tbl text;
  v_seq text;
  v_tables text[] := ARRAY[
    'AuditLog',
    'Notifikasi',
    'ChatPesan',
    'KlaimPetugas',
    'Absensi',
    'Komplain',
    'Pengangkutan',
    'Jadwal',
    'Rute',
    'Kendaraan',
    'Petugas',
    'TitikTransit',
    'Tpa',
    'PesananPickup',
    'LiburSementara',
    'Pengeluaran',
    'Pengumuman',
    'Rekonsiliasi',
    'Pengaturan',
    'DuitkuTransaction',
    'Pembayaran',
    'Tagihan',
    'Occupancy',
    'House',
    'EstateArea',
    'Estate',
    'TenantMembership',
    'User',
    'Pelanggan',
    'Wilayah',
    'ZonaPetugas',
    'Zona',
    'Kelurahan',
    'Paket',
    'KategoriTarif',
    'TenantLedger',
    'TenantPayout',
    'TenantKecamatanAllocation',
    'KecamatanQuota',
    'TenantPaymentConfig',
    'TenantSubscription',
    'TenantDomain',
    'MitraRegistration',
    'KategoriPickup',
    'ShopeeAffiliateProduct',
    'Tenant'
  ];
BEGIN
  -- Serialize concurrent resets across serverless instances using transaction advisory lock
  PERFORM pg_advisory_xact_lock(9021091);

  FOREACH v_tbl IN ARRAY v_tables LOOP
    EXECUTE format('DELETE FROM public.%I', v_tbl);
    v_seq := pg_get_serial_sequence(format('public.%I', v_tbl), 'id');
    IF v_seq IS NOT NULL THEN
      EXECUTE format('SELECT setval(%L, 1, false)', v_seq);
    END IF;
  END LOOP;

  INSERT INTO wastepay_authz.demo_reset_log(actor, reset_epoch)
  VALUES (coalesce(NULLIF(p_actor, ''), 'demo-reset'), extract(epoch FROM clock_timestamp())::bigint)
  RETURNING reset_epoch INTO v_epoch;

  RETURN jsonb_build_object(
    'ok', true,
    'clearedTables', array_length(v_tables, 1),
    'resetEpoch', v_epoch,
    'reseedRequired', true
  );
END;
$$;

ALTER FUNCTION wastepay_authz.demo_global_reset(text) OWNER TO wastepay_demo_authorizer;
REVOKE ALL ON FUNCTION wastepay_authz.demo_global_reset(text) FROM PUBLIC, wastepay_demo_runtime;
GRANT EXECUTE ON FUNCTION wastepay_authz.demo_global_reset(text) TO wastepay_demo_reset;

COMMIT;
