-- WastePay Isolated Demo Database — Step 01: Roles & Schema Privileges
-- TARGET: Isolated PostgreSQL / Supabase DEMO project ONLY.
-- NEVER execute against live Production Supabase or operational DATABASE_URL.
-- Requires: Prisma schema already pushed (`WASTEPAY_DEMO_DATABASE_URL=... npx prisma db push --schema=prisma/schema.prisma`)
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

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wastepay_demo_authorizer') THEN
    CREATE ROLE wastepay_demo_authorizer NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wastepay_demo_runtime') THEN
    CREATE ROLE wastepay_demo_runtime NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wastepay_demo_reset') THEN
    CREATE ROLE wastepay_demo_reset NOLOGIN NOBYPASSRLS NOSUPERUSER;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS wastepay_authz AUTHORIZATION wastepay_demo_authorizer;
REVOKE ALL ON SCHEMA wastepay_authz FROM PUBLIC;
GRANT USAGE ON SCHEMA wastepay_authz TO wastepay_demo_runtime, wastepay_demo_reset;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM wastepay_demo_runtime;

GRANT USAGE ON SCHEMA public TO wastepay_demo_authorizer, wastepay_demo_runtime, wastepay_demo_reset;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wastepay_demo_authorizer;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO wastepay_demo_authorizer, wastepay_demo_runtime, wastepay_demo_reset;

-- Standard DML for operational tables inside the isolated demo database
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "Tenant",
  "TenantDomain",
  "TenantWhatsAppConfig",
  "TenantQuotaUsage",
  "TenantSubscription",
  "TenantLedger",
  "TenantPayout",
  "KecamatanQuota",
  "TenantKecamatanAllocation",
  "MitraRegistration",
  "User",
  "TenantMembership",
  "Estate",
  "EstateArea",
  "House",
  "Occupancy",
  "Kelurahan",
  "Zona",
  "ZonaPetugas",
  "Wilayah",
  "Paket",
  "KategoriTarif",
  "Pelanggan",
  "Tagihan",
  "Pembayaran",
  "DuitkuTransaction",
  "Petugas",
  "Kendaraan",
  "TitikTransit",
  "Tpa",
  "Rute",
  "Jadwal",
  "Pengangkutan",
  "Komplain",
  "LiburSementara",
  "Pengumuman",
  "Pengeluaran",
  "AuditLog",
  "Notifikasi",
  "Rekonsiliasi",
  "Pengaturan",
  "Absensi",
  "KlaimPetugas",
  "ChatPesan",
  "KategoriPickup",
  "PesananPickup",
  "ShopeeAffiliateProduct"
TO wastepay_demo_runtime;

-- Narrow column-level protection on TenantPaymentConfig (never expose merchantCode / apiKey columns to runtime queries)
REVOKE ALL ON "TenantPaymentConfig" FROM wastepay_demo_runtime;
GRANT SELECT (
  "id",
  "tenantId",
  "gatewayMode",
  "feeBearerPolicy",
  "adminFeeQris",
  "adminFeeVa",
  "adminFeeEwallet",
  "platformFeeNominal",
  "platformFeeRate",
  "commissionRateWastepay",
  "commissionRateMitra",
  "bankName",
  "bankAccountNumber",
  "bankAccountHolder",
  "payoutSchedule",
  "aktif",
  "createdAt",
  "updatedAt"
) ON "TenantPaymentConfig" TO wastepay_demo_runtime;

COMMIT;
