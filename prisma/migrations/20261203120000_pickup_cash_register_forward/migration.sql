-- Idempotent DDL for Pickup Insidental Cash Register & Forward Order Detail Audit
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "biayaTambahan" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "diskon" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "alasanPenyesuaianHarga" TEXT;
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "metodeBayarAktual" TEXT;
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "setoranStatus" TEXT NOT NULL DEFAULT 'belum_disetor';
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "jumlahDibayar" DOUBLE PRECISION;
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "kembalian" DOUBLE PRECISION;
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "verifiedPaymentAt" TIMESTAMP(3);
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "verifiedPaymentById" INTEGER;
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "cashSettledAt" TIMESTAMP(3);
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "cashSettledById" INTEGER;
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "lastForwardedAt" TIMESTAMP(3);
ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "lastForwardedTo" TEXT;

-- Backfill setoranStatus for existing paid non-cash orders
UPDATE "PesananPickup"
SET "setoranStatus" = 'non_tunai'
WHERE "statusBayar" = 'lunas'
  AND LOWER(COALESCE("metodeBayarAktual", "metodeBayar", 'cod')) NOT IN ('cod', 'tunai')
  AND "setoranStatus" = 'belum_disetor';

CREATE INDEX IF NOT EXISTS "PesananPickup_tenantId_status_tanggalJemput_idx"
  ON "PesananPickup"("tenantId", "status", "tanggalJemput");

CREATE INDEX IF NOT EXISTS "PesananPickup_tenantId_statusBayar_setoranStatus_idx"
  ON "PesananPickup"("tenantId", "statusBayar", "setoranStatus");
