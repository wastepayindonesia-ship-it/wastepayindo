-- WastePay Unified Single Platform: Dual Commission (10% WastePay / 5% Mitra, Rp 0/bln)
-- & Depok District Partner Quota (Min 1 - Max 5 Mitra per Kecamatan)

ALTER TABLE "Pelanggan"
  ADD COLUMN IF NOT EXISTS "sumberAkuisisi" TEXT NOT NULL DEFAULT 'MITRA',
  ADD COLUMN IF NOT EXISTS "komisiRate" DOUBLE PRECISION NOT NULL DEFAULT 5;

ALTER TABLE "Tenant"
  ADD COLUMN IF NOT EXISTS "kecamatanUtama" TEXT;

ALTER TABLE "MitraRegistration"
  ADD COLUMN IF NOT EXISTS "kecamatan" TEXT;

ALTER TABLE "TenantPaymentConfig"
  ALTER COLUMN "platformFeeNominal" SET DEFAULT 0,
  ALTER COLUMN "platformFeeRate" SET DEFAULT 10,
  ADD COLUMN IF NOT EXISTS "commissionRateWastepay" DOUBLE PRECISION NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS "commissionRateMitra" DOUBLE PRECISION NOT NULL DEFAULT 5;

ALTER TABLE "TenantLedger"
  ADD COLUMN IF NOT EXISTS "sumberAkuisisi" TEXT,
  ADD COLUMN IF NOT EXISTS "komisiPersen" DOUBLE PRECISION;

ALTER TABLE "TenantSubscription"
  ALTER COLUMN "domainSetupFee" SET DEFAULT 0,
  ALTER COLUMN "setupFeePaid" SET DEFAULT true;

CREATE TABLE IF NOT EXISTS "KecamatanQuota" (
  "id" SERIAL NOT NULL,
  "kota" TEXT NOT NULL DEFAULT 'Kota Depok',
  "kecamatan" TEXT NOT NULL,
  "kodeKemendagri" TEXT,
  "minMitra" INTEGER NOT NULL DEFAULT 1,
  "maxMitra" INTEGER NOT NULL DEFAULT 5,
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KecamatanQuota_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "KecamatanQuota_kecamatan_key" ON "KecamatanQuota"("kecamatan");
CREATE INDEX IF NOT EXISTS "KecamatanQuota_kota_aktif_idx" ON "KecamatanQuota"("kota", "aktif");

CREATE TABLE IF NOT EXISTS "TenantKecamatanAllocation" (
  "id" SERIAL NOT NULL,
  "tenantId" TEXT NOT NULL,
  "kecamatanQuotaId" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'AKTIF',
  "kelurahanFokus" TEXT,
  "prioritasUrut" INTEGER NOT NULL DEFAULT 0,
  "activatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TenantKecamatanAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TenantKecamatanAllocation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TenantKecamatanAllocation_kecamatanQuotaId_fkey" FOREIGN KEY ("kecamatanQuotaId") REFERENCES "KecamatanQuota"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "TenantKecamatanAllocation_tenantId_kecamatanQuotaId_key"
  ON "TenantKecamatanAllocation"("tenantId", "kecamatanQuotaId");
CREATE INDEX IF NOT EXISTS "TenantKecamatanAllocation_kecamatanQuotaId_status_idx"
  ON "TenantKecamatanAllocation"("kecamatanQuotaId", "status");
CREATE INDEX IF NOT EXISTS "TenantKecamatanAllocation_tenantId_status_idx"
  ON "TenantKecamatanAllocation"("tenantId", "status");

-- Seed 11 Kecamatan Kota Depok (Min 1 - Max 5 Mitra)
INSERT INTO "KecamatanQuota" ("kota", "kecamatan", "minMitra", "maxMitra", "aktif") VALUES
  ('Kota Depok', 'Beji', 1, 5, true),
  ('Kota Depok', 'Bojongsari', 1, 5, true),
  ('Kota Depok', 'Cilodong', 1, 5, true),
  ('Kota Depok', 'Cimanggis', 1, 5, true),
  ('Kota Depok', 'Cinere', 1, 5, true),
  ('Kota Depok', 'Cipayung', 1, 5, true),
  ('Kota Depok', 'Limo', 1, 5, true),
  ('Kota Depok', 'Pancoran Mas', 1, 5, true),
  ('Kota Depok', 'Sawangan', 1, 5, true),
  ('Kota Depok', 'Sukmajaya', 1, 5, true),
  ('Kota Depok', 'Tapos', 1, 5, true)
ON CONFLICT ("kecamatan") DO NOTHING;
