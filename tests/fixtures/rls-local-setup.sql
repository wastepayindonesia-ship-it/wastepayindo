-- ============================================================================
-- LOCAL TEST SETUP — runtime roles + fail-closed RLS
-- ============================================================================
-- Dieksekusi HANYA pada cluster PostgreSQL disposable (mkdtemp, Unix socket),
-- oleh tests/p0-rls-runtime.integration.test.ts.
--
-- Turunan dari:
--   docs/security/p0/sql/02_runtime_roles.DRAFT.sql
--   docs/security/p0/sql/03_runtime_rls.DRAFT.sql
--
-- Perbedaan dengan draft (dan alasannya):
--   * Draft memakai daftar tabel literal; di sini daftar diturunkan dari katalog
--     (`information_schema.columns`) agar mencakup SELURUH tabel yang punya
--     kolom "tenantId" pada skema hasil rekonstruksi. Ini menghindari tabel
--     terlewat saat skema bertambah.
--   * Identity tables (User/Tenant/TenantMembership/TenantDomain) TIDAK memakai
--     RLS. Aksesnya dibatasi oleh GRANT per-role, bukan policy — karena login
--     berjalan sebelum tenant context ada. Ini keputusan klasifikasi, bukan
--     kelalaian; lihat WASTEPAY_P0_RUNTIME_ROLE_MATRIX.md.
--   * Password login principal diberikan lewat parameter (bukan literal) agar
--     tidak ada kredensial di file.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Peran group (NOLOGIN) — tidak ada yang login langsung.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wastepay_app_runtime') THEN
    CREATE ROLE wastepay_app_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wastepay_identity') THEN
    CREATE ROLE wastepay_identity NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wastepay_worker') THEN
    CREATE ROLE wastepay_worker NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wastepay_core') THEN
    CREATE ROLE wastepay_core NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
  END IF;
END $$;

-- Guard: role aplikasi tidak boleh mewarisi role privileged.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT m.rolname AS member, p.rolname AS privileged
    FROM pg_auth_members am
    JOIN pg_roles m ON m.oid = am.member
    JOIN pg_roles p ON p.oid = am.roleid
    WHERE m.rolname LIKE 'wastepay_%'
      AND p.rolname IN ('postgres', 'supabase_admin', 'service_role')
  LOOP
    RAISE EXCEPTION 'Role % masih mewarisi % — cabut sebelum melanjutkan.', r.member, r.privileged;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 1. Login principal (dibuat oleh pemanggil dengan password acak).
-- ---------------------------------------------------------------------------
-- CREATE ROLE wastepay_runtime_login LOGIN PASSWORD '...' IN ROLE wastepay_app_runtime;
-- (dieksekusi oleh test helper, bukan di file ini)

-- ---------------------------------------------------------------------------
-- 2. Schema usage
-- ---------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO wastepay_app_runtime, wastepay_identity, wastepay_core, wastepay_worker;

-- ---------------------------------------------------------------------------
-- 3. Identity role — hanya 4 tabel identitas, TANPA data bisnis.
-- ---------------------------------------------------------------------------
GRANT SELECT ON TABLE public."Tenant" TO wastepay_identity;
GRANT SELECT ON TABLE public."TenantMembership" TO wastepay_identity;
GRANT SELECT ON TABLE public."TenantDomain" TO wastepay_identity;
GRANT SELECT ON TABLE public."User" TO wastepay_identity;
-- Satu-satunya kolom yang boleh diubah identity: pencabutan sesi.
GRANT UPDATE ("tokenVersion") ON TABLE public."User" TO wastepay_identity;

-- Identity TIDAK mendapat akses ke data bisnis/finansial. Ditegakkan eksplisit
-- agar tetap benar walau tabel baru bertambah.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'Pelanggan','Tagihan','Pembayaran','Pengangkutan','DuitkuTransaction',
    'TenantLedger','TenantPayout','TenantPaymentConfig','TenantWhatsAppConfig'
  ] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables
               WHERE table_schema='public' AND table_name=t) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM wastepay_identity;', t);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Runtime role — DML pada SELURUH tabel ber-tenantId, TANPA DDL.
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN
    SELECT table_name FROM information_schema.tables
    WHERE table_schema='public' AND table_type='BASE TABLE'
      AND table_name NOT IN ('Tenant','TenantDomain','TenantMembership','User')
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO wastepay_app_runtime;', t);
  END LOOP;
END $$;

-- AuditLog append-only.
GRANT SELECT, INSERT ON TABLE public."AuditLog" TO wastepay_app_runtime;
REVOKE UPDATE, DELETE ON TABLE public."AuditLog" FROM wastepay_app_runtime;

-- Kredensial gateway TIDAK untuk runtime.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='TenantPaymentConfig') THEN
    REVOKE ALL PRIVILEGES ON TABLE public."TenantPaymentConfig" FROM wastepay_app_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='TenantWhatsAppConfig') THEN
    REVOKE ALL PRIVILEGES ON TABLE public."TenantWhatsAppConfig" FROM wastepay_app_runtime;
  END IF;
END $$;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wastepay_app_runtime;

-- ---------------------------------------------------------------------------
-- 5. Worker & core — grant OPERASIONAL, bukan blanket SELECT ON ALL TABLES.
--
-- Daftar tabel di bawah diturunkan dari pemakaian nyata:
--   worker → src/app/api/cron/billing, src/lib/wa.ts
--   core   → src/app/api/core/**
-- Menambah grant blanket kembali akan menggagalkan review: setiap tabel baru
-- harus ditambahkan eksplisit beserta alasannya.
-- ---------------------------------------------------------------------------
GRANT SELECT ON TABLE
  public."Tagihan",
  public."Pembayaran",
  public."Pelanggan",
  public."Tenant",
  public."Pengaturan",
  public."KategoriTarif",
  public."TenantQuotaUsage",
  public."TenantWhatsAppConfig"
TO wastepay_worker;
GRANT INSERT, UPDATE ON TABLE public."Tagihan" TO wastepay_worker;
GRANT INSERT, UPDATE ON TABLE public."Notifikasi" TO wastepay_worker;
GRANT INSERT, UPDATE ON TABLE public."TenantQuotaUsage" TO wastepay_worker;
GRANT INSERT ON TABLE public."AuditLog" TO wastepay_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wastepay_worker;

GRANT SELECT ON TABLE
  public."Tenant",
  public."TenantDomain",
  public."TenantMembership",
  public."User",
  public."TenantLedger",
  public."TenantPayout",
  public."TenantSubscription",
  public."TenantPaymentConfig",
  public."TenantWhatsAppConfig",
  public."TenantQuotaUsage",
  public."MitraRegistration",
  public."KecamatanQuota",
  public."TenantKecamatanAllocation",
  public."AuditLog",
  public."DuitkuTransaction",
  public."Notifikasi",
  public."Pelanggan",
  public."Pembayaran",
  public."Tagihan",
  public."Pengangkutan"
TO wastepay_core;
GRANT INSERT, UPDATE, DELETE ON TABLE public."Tenant" TO wastepay_core;
GRANT INSERT, UPDATE, DELETE ON TABLE public."TenantDomain" TO wastepay_core;
GRANT INSERT ON TABLE public."TenantLedger" TO wastepay_core;
GRANT INSERT, UPDATE ON TABLE public."TenantPayout" TO wastepay_core;
GRANT INSERT ON TABLE public."TenantSubscription" TO wastepay_core;
GRANT INSERT, UPDATE ON TABLE public."TenantPaymentConfig" TO wastepay_core;
GRANT INSERT, UPDATE ON TABLE public."TenantWhatsAppConfig" TO wastepay_core;
GRANT INSERT, UPDATE ON TABLE public."TenantQuotaUsage" TO wastepay_core;
GRANT INSERT, UPDATE ON TABLE public."MitraRegistration" TO wastepay_core;
GRANT INSERT ON TABLE public."AuditLog" TO wastepay_core;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wastepay_core;

-- Migrasi: role terpisah, HANYA untuk DDL. Tidak punya grant DML aplikasi dan
-- tidak boleh menjadi member role runtime (lihat B9 test 6).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wastepay_migration') THEN
    CREATE ROLE wastepay_migration NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
  END IF;
END $$;
GRANT USAGE, CREATE ON SCHEMA public TO wastepay_migration;

-- ---------------------------------------------------------------------------
-- 6. Helper konteks — fail-closed.
--
-- `wp_current_tenant_id()` mengembalikan NULL bila GUC tidak diset. Perbandingan
-- `tenantId = NULL` selalu FALSE, sehingga baris TIDAK terlihat. Tidak ada
-- klausa `IS NULL` sebagai izin — itulah sumber kebocoran pada policy lama.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wp_current_tenant_id()
RETURNS TEXT
LANGUAGE sql
STABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')
$$;

REVOKE EXECUTE ON FUNCTION public.wp_current_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wp_current_tenant_id() TO wastepay_app_runtime, wastepay_worker, wastepay_core;

CREATE OR REPLACE FUNCTION public.wp_current_estate_id()
RETURNS INTEGER
LANGUAGE sql
STABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $$
  SELECT NULLIF(current_setting('app.current_estate_id', true), '')::INTEGER
$$;

REVOKE EXECUTE ON FUNCTION public.wp_current_estate_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wp_current_estate_id() TO wastepay_app_runtime, wastepay_worker;

-- ---------------------------------------------------------------------------
-- 6b. HAPUS policy lama.
--
-- Skema hasil rekonstruksi memuat policy fail-open dari migrasi repo
-- (`tenant_isolation_policy`, roles {public}) yang memberi akses ketika
-- `app.current_tenant_id` kosong. Policy itu berlaku untuk SEMUA role, sehingga
-- menambah policy baru tidak cukup: akses tetap terbuka lewat OR.
--
-- Ini juga bukti mengapa cutover draft 03 langkah (c) wajib: policy lama harus
-- di-DROP, bukan sekadar ditimpa nama lain.
-- ---------------------------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND policyname <> 'wp_tenant_scope'
      AND policyname NOT LIKE 'wp_auditlog_%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 6c. Tabel identitas: RLS tetap AKTIF, dengan policy khusus identity role.
--
-- Migrasi RLS lama mengaktifkan RLS pada "User" (19 tabel). Karena identity
-- role bukan owner, tanpa policy ia membaca 0 baris — login akan selalu gagal.
--
-- Solusi yang dipilih BUKAN mematikan RLS, melainkan policy eksplisit untuk
-- role identity saja. Batas aksesnya ditegakkan oleh GRANT (hanya User,
-- Tenant, TenantMembership, TenantDomain), sehingga policy `USING (true)` tidak
-- memberi akses ke tabel lain.
--
-- Tabel identitas sengaja TIDAK tenant-scoped: login berjalan sebelum tenant
-- context ada. Ini keputusan klasifikasi, bukan kelalaian.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='User') THEN
    EXECUTE 'ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS wp_identity_user_select ON public."User"';
    EXECUTE 'CREATE POLICY wp_identity_user_select ON public."User" FOR SELECT TO wastepay_identity USING (true)';
    EXECUTE 'DROP POLICY IF EXISTS wp_identity_user_update ON public."User"';
    EXECUTE 'CREATE POLICY wp_identity_user_update ON public."User" FOR UPDATE TO wastepay_identity USING (true) WITH CHECK (true)';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='Tenant') THEN
    EXECUTE 'ALTER TABLE public."Tenant" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS wp_identity_tenant_select ON public."Tenant"';
    EXECUTE 'CREATE POLICY wp_identity_tenant_select ON public."Tenant" FOR SELECT TO wastepay_identity USING (true)';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='TenantMembership') THEN
    EXECUTE 'ALTER TABLE public."TenantMembership" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS wp_identity_membership_select ON public."TenantMembership"';
    EXECUTE 'CREATE POLICY wp_identity_membership_select ON public."TenantMembership" FOR SELECT TO wastepay_identity USING (true)';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='TenantDomain') THEN
    EXECUTE 'ALTER TABLE public."TenantDomain" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS wp_identity_domain_select ON public."TenantDomain"';
    EXECUTE 'CREATE POLICY wp_identity_domain_select ON public."TenantDomain" FOR SELECT TO wastepay_identity USING (true)';
  END IF;

  -- Core membaca daftar akun staf untuk control tower. Tabel identitas TIDAK
  -- tenant-scoped (login berjalan sebelum konteks ada), sehingga policy-nya
  -- eksplisit untuk role core dan dibatasi oleh GRANT kolom/tabel di §5.
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='User') THEN
    EXECUTE 'ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS wp_core_user_select ON public."User"';
    EXECUTE 'CREATE POLICY wp_core_user_select ON public."User" FOR SELECT TO wastepay_core USING (true)';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 7. Policy fail-closed untuk setiap tabel ber-tenantId.
--
-- AuditLog dan tabel estate diperlakukan khusus (lihat §8).
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tb
      ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'tenantId'
      AND tb.table_type = 'BASE TABLE'
      AND c.table_name NOT IN (
        'AuditLog', 'Estate', 'EstateArea', 'House', 'Occupancy',
        'Tenant', 'TenantDomain', 'TenantMembership', 'User'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS wp_tenant_scope ON public.%I;', t);
    EXECUTE format($f$
      CREATE POLICY wp_tenant_scope ON public.%I
      FOR ALL
      TO wastepay_app_runtime, wastepay_worker, wastepay_core
      USING ("tenantId" = public.wp_current_tenant_id())
      WITH CHECK ("tenantId" = public.wp_current_tenant_id());
    $f$, t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 8. Policy khusus: AuditLog (append-only) dan tabel estate (tenant + estate).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='AuditLog') THEN
    -- `AuditLog` pada skema hasil rekonstruksi mungkin tidak punya tenantId.
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema='public' AND table_name='AuditLog' AND column_name='tenantId') THEN
      EXECUTE 'ALTER TABLE public."AuditLog" ENABLE ROW LEVEL SECURITY';
      EXECUTE 'DROP POLICY IF EXISTS wp_auditlog_read ON public."AuditLog"';
      EXECUTE 'DROP POLICY IF EXISTS wp_auditlog_insert ON public."AuditLog"';
      EXECUTE $f$
        CREATE POLICY wp_auditlog_read ON public."AuditLog"
        FOR SELECT TO wastepay_app_runtime, wastepay_core
        USING ("tenantId" = public.wp_current_tenant_id())
      $f$;
      EXECUTE $f$
        CREATE POLICY wp_auditlog_insert ON public."AuditLog"
        FOR INSERT TO wastepay_app_runtime, wastepay_worker
        WITH CHECK ("tenantId" = public.wp_current_tenant_id())
      $f$;
      -- Core menulis jejak audit platform pada tenant yang sedang diproses.
      -- TenantId tetap wajib terisi: konteks eksplisit, bukan bypass.
      EXECUTE $f$
        CREATE POLICY wp_auditlog_core_insert ON public."AuditLog"
        FOR INSERT TO wastepay_core
        WITH CHECK ("tenantId" = public.wp_current_tenant_id())
      $f$;
      -- Tidak ada policy UPDATE/DELETE → operasi ditolak.
    END IF;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='Estate') THEN
    EXECUTE 'ALTER TABLE public."Estate" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS wp_tenant_scope ON public."Estate"';
    EXECUTE $f$
      CREATE POLICY wp_tenant_scope ON public."Estate"
      FOR ALL TO wastepay_app_runtime
      USING (
        "tenantId" = public.wp_current_tenant_id()
        AND (public.wp_current_estate_id() IS NULL OR "id" = public.wp_current_estate_id())
      )
      WITH CHECK ("tenantId" = public.wp_current_tenant_id())
    $f$;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='EstateArea') THEN
    EXECUTE 'ALTER TABLE public."EstateArea" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS wp_tenant_scope ON public."EstateArea"';
    EXECUTE $f$
      CREATE POLICY wp_tenant_scope ON public."EstateArea"
      FOR ALL TO wastepay_app_runtime
      USING (
        "tenantId" = public.wp_current_tenant_id()
        AND (public.wp_current_estate_id() IS NULL OR "estateId" = public.wp_current_estate_id())
      )
      WITH CHECK ("tenantId" = public.wp_current_tenant_id())
    $f$;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='House') THEN
    EXECUTE 'ALTER TABLE public."House" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS wp_tenant_scope ON public."House"';
    EXECUTE $f$
      CREATE POLICY wp_tenant_scope ON public."House"
      FOR ALL TO wastepay_app_runtime
      USING (
        "tenantId" = public.wp_current_tenant_id()
        AND (public.wp_current_estate_id() IS NULL OR "estateId" = public.wp_current_estate_id())
      )
      WITH CHECK ("tenantId" = public.wp_current_tenant_id())
    $f$;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='Occupancy') THEN
    EXECUTE 'ALTER TABLE public."Occupancy" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS wp_tenant_scope ON public."Occupancy"';
    EXECUTE $f$
      CREATE POLICY wp_tenant_scope ON public."Occupancy"
      FOR ALL TO wastepay_app_runtime
      USING (
        "tenantId" = public.wp_current_tenant_id()
        AND (public.wp_current_estate_id() IS NULL OR "estateId" = public.wp_current_estate_id())
      )
      WITH CHECK ("tenantId" = public.wp_current_tenant_id())
    $f$;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 9. FORCE RLS — owner tabel juga tunduk policy.
--    Diuji terpisah: tanpa ini, koneksi sebagai owner tetap menembus policy.
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tb
      ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema='public' AND c.column_name='tenantId'
      AND tb.table_type='BASE TABLE'
      AND c.table_name NOT IN ('Tenant','TenantDomain','TenantMembership','User')
  LOOP
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;
