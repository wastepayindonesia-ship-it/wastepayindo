-- ============================================================================
-- GENERATED FILE — JANGAN EDIT MANUAL
-- ============================================================================
-- Dihasilkan oleh: scripts/generate-test-schema-pg.mjs
--
-- TUJUAN: skema PostgreSQL lengkap untuk pengujian integrasi (B3/B4 workaround).
--
-- SUMBER: prisma/migrations/* (otoritatif). 13 migrasi pertama ditranslasi
--         sintaksis dari dialek SQLite; 7 migrasi terakhir dipakai apa adanya.
--
-- BATASAN:
--   * BUKAN baseline migrasi kanonik.
--   * BUKAN pengganti rekonsiliasi B3.
--   * TIDAK boleh disalin ke prisma/migrations/.
--   * Wajib diverifikasi terhadap prisma/schema.prisma (jumlah tabel/kolom)
--     sebelum dipakai sebagai dasar klaim keamanan.
--
-- Urutan migrasi (20):
--   01. 20260725180552_init
--   02. 20260726172533_add_paket
--   03. 20260726173542_add_kategori_penanggungjawab_referal
--   04. 20260726174241_add_coordinates
--   05. 20260726204947_add_kode_pelanggan_tarif_kategori
--   06. 20260726214110_audit_volume_notifikasi_rbac
--   07. 20260726214839_add_deleted_at_pengangkutan
--   08. 20260805160854_add_geotag_metadata
--   09. 20260805163543_add_midtrans_transaction
--   10. 20260806020000_add_no_invoice
--   11. 20260806030000_replace_midtrans_with_duitku
--   12. 20260806053931_pelanggan_wilayah_nullable_status_calon
--   13. 20260807180125_add_query_indexes
--   14. 20260921203000_add_artikel_table
--   15. 20261125200000_multi_tenant_rls
--   16. 20261127000000_vps_rls_hardening
--   17. 20261202210000_shopee_affiliate_clean
--   18. 20261203120000_pickup_cash_register_forward
--   19. 20261209000000_wastepay_unified_kecamatan_commission
--   20. 20261210180000_perumahan_foundation
-- ============================================================================

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260725180552_init/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'admin',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Wilayah" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "rt" TEXT,
    "rw" TEXT,
    "kelurahan" TEXT,
    "kecamatan" TEXT,
    "kota" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Pelanggan" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "noTelepon" TEXT NOT NULL,
    "alamat" TEXT NOT NULL,
    "rtRw" TEXT,
    "fotoRumah" TEXT,
    "patokanLokasi" TEXT,
    "status" TEXT NOT NULL DEFAULT 'aktif',
    "catatan" TEXT,
    "wilayahId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Petugas" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "noTelepon" TEXT NOT NULL,
    "foto" TEXT,
    "email" TEXT,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "wilayahId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Rute" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "hari" TEXT NOT NULL,
    "jam" TEXT,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "wilayahId" INTEGER NOT NULL,
    "petugasId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Jadwal" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "hari" TEXT NOT NULL,
    "jam" TEXT,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "pelangganId" INTEGER NOT NULL,
    "ruteId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Tagihan" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "bulan" INTEGER NOT NULL,
    "tahun" INTEGER NOT NULL,
    "jumlah" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'belum_bayar',
    "jatuhTempo" TIMESTAMP(3) NOT NULL,
    "tanggalLunas" TIMESTAMP(3),
    "keterangan" TEXT,
    "pelangganId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Pembayaran" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "jumlah" DOUBLE PRECISION NOT NULL,
    "metode" TEXT NOT NULL,
    "buktiBayar" TEXT,
    "status" TEXT NOT NULL DEFAULT 'terverifikasi',
    "catatan" TEXT,
    "tagihanId" INTEGER NOT NULL,
    "pelangganId" INTEGER NOT NULL,
    "verifiedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Pengangkutan" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'terjadwal',
    "catatan" TEXT,
    "fotoBukti" TEXT,
    "pelangganId" INTEGER NOT NULL,
    "petugasId" INTEGER,
    "jadwalId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Komplain" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "jenis" TEXT NOT NULL DEFAULT 'tidak_diangkut',
    "deskripsi" TEXT NOT NULL,
    "foto" TEXT,
    "status" TEXT NOT NULL DEFAULT 'baru',
    "tanggapan" TEXT,
    "pelangganId" INTEGER NOT NULL,
    "resolvedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "LiburSementara" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "tanggalMulai" TIMESTAMP(3) NOT NULL,
    "tanggalSelesai" TIMESTAMP(3) NOT NULL,
    "alasan" TEXT NOT NULL,
    "pelangganId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Pengumuman" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "judul" TEXT NOT NULL,
    "isi" TEXT NOT NULL,
    "penting" BOOLEAN NOT NULL DEFAULT false,
    "untukWilayahId" INTEGER,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Pengeluaran" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kategori" TEXT NOT NULL,
    "jumlah" DOUBLE PRECISION NOT NULL,
    "keterangan" TEXT NOT NULL,
    "bukti" TEXT,
    "dicatatById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Pengaturan" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Jadwal_pelangganId_ruteId_hari_key" ON "Jadwal"("pelangganId", "ruteId", "hari");

-- CreateIndex
CREATE UNIQUE INDEX "Tagihan_pelangganId_bulan_tahun_key" ON "Tagihan"("pelangganId", "bulan", "tahun");

-- CreateIndex
CREATE UNIQUE INDEX "Pengaturan_key_key" ON "Pengaturan"("key");

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260726172533_add_paket/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- CreateTable
CREATE TABLE "Paket" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "harga" DOUBLE PRECISION NOT NULL,
    "deskripsi" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- RedefineTables
DROP TABLE IF EXISTS "Pelanggan";
CREATE TABLE "Pelanggan" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "noTelepon" TEXT NOT NULL,
    "alamat" TEXT NOT NULL,
    "rtRw" TEXT,
    "fotoRumah" TEXT,
    "patokanLokasi" TEXT,
    "status" TEXT NOT NULL DEFAULT 'aktif',
    "catatan" TEXT,
    "wilayahId" INTEGER NOT NULL,
    "paketId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260726173542_add_kategori_penanggungjawab_referal/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- RedefineTables
DROP TABLE IF EXISTS "Pelanggan";
CREATE TABLE "Pelanggan" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "noTelepon" TEXT NOT NULL,
    "kategori" TEXT NOT NULL DEFAULT 'rumah_tangga',
    "alamat" TEXT NOT NULL,
    "rtRw" TEXT,
    "fotoRumah" TEXT,
    "patokanLokasi" TEXT,
    "penanggungjawab" TEXT,
    "referal" TEXT,
    "status" TEXT NOT NULL DEFAULT 'aktif',
    "catatan" TEXT,
    "wilayahId" INTEGER NOT NULL,
    "paketId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260726174241_add_coordinates/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- AlterTable
ALTER TABLE "Pelanggan" ADD COLUMN "latitude" DOUBLE PRECISION;
ALTER TABLE "Pelanggan" ADD COLUMN "longitude" DOUBLE PRECISION;

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260726204947_add_kode_pelanggan_tarif_kategori/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
/*
  Warnings:

  - Added the required column `kodePelanggan` to the `Pelanggan` table without a default value. This is not possible if the table is not empty.

*/
-- CreateTable
CREATE TABLE "KategoriTarif" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "kategori" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "tarif" DOUBLE PRECISION NOT NULL,
    "deskripsi" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- RedefineTables
DROP TABLE IF EXISTS "Pelanggan";
CREATE TABLE "Pelanggan" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "noTelepon" TEXT NOT NULL,
    "kategori" TEXT NOT NULL DEFAULT 'rumah_tangga',
    "alamat" TEXT NOT NULL,
    "rtRw" TEXT,
    "kodePelanggan" TEXT NOT NULL,
    "fotoRumah" TEXT,
    "patokanLokasi" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "penanggungjawab" TEXT,
    "referal" TEXT,
    "customTarif" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'aktif',
    "catatan" TEXT,
    "wilayahId" INTEGER NOT NULL,
    "paketId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "Pelanggan_kodePelanggan_key" ON "Pelanggan"("kodePelanggan");

-- CreateIndex
CREATE UNIQUE INDEX "KategoriTarif_kategori_key" ON "KategoriTarif"("kategori");

-- Seed KategoriTarif defaults
INSERT INTO "KategoriTarif" ("kategori", "label", "tarif", "deskripsi", "createdAt", "updatedAt") VALUES
  ('rumah_tangga', 'Rumah Tangga', 30000.0, 'Iuran sampah rumah tangga reguler', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('bisnis', 'Bisnis / Toko', 75000.0, 'Toko, warung, usaha kecil', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('kost', 'Kost / Kontrakan', 50000.0, 'Kost dan kontrakan', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sekolah', 'Sekolah', 100000.0, 'Sekolah dan lembaga pendidikan', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('rm_makan', 'Rumah Makan', 100000.0, 'Rumah makan, warteg, katering', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('perkantoran', 'Perkantoran', 75000.0, 'Kantor dan perkantoran', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('industri', 'Industri', 150000.0, 'Industri dan pabrik kecil', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('lainnya', 'Lainnya', 30000.0, 'Kategori lainnya', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260726214110_audit_volume_notifikasi_rbac/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- AlterTable
ALTER TABLE "Pelanggan" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Petugas" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Tagihan" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "Tagihan" ADD COLUMN "denda" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "Tpa" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "alamat" TEXT,
    "kota" TEXT,
    "jarak" DOUBLE PRECISION,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "aksi" TEXT NOT NULL,
    "entitas" TEXT NOT NULL,
    "entitasId" INTEGER NOT NULL,
    "dataLama" TEXT,
    "dataBaru" TEXT,
    "userId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Notifikasi" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "tipe" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "pesan" TEXT NOT NULL,
    "penerima" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "pelangganId" INTEGER,
    "dikirimPada" TIMESTAMP(3),
    "error" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Rekonsiliasi" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totalPemasukan" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalPengeluaran" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalTunaiSistem" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalTunaiFisik" DOUBLE PRECISION,
    "selisih" DOUBLE PRECISION,
    "catatan" TEXT,
    "userId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RedefineTables
DROP TABLE IF EXISTS "Pengangkutan";
CREATE TABLE "Pengangkutan" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'terjadwal',
    "volume" DOUBLE PRECISION,
    "berat" DOUBLE PRECISION,
    "jenisSampah" TEXT,
    "catatan" TEXT,
    "fotoBukti" TEXT,
    "pelangganId" INTEGER NOT NULL,
    "petugasId" INTEGER,
    "jadwalId" INTEGER,
    "tpaId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);
DROP TABLE IF EXISTS "User";
CREATE TABLE "User" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'admin',
    "noTelepon" TEXT,
    "foto" TEXT,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260726214839_add_deleted_at_pengangkutan/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- AlterTable
ALTER TABLE "Pengangkutan" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260805160854_add_geotag_metadata/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- AlterTable
ALTER TABLE "Pelanggan" ADD COLUMN "koordinatAkurasi" DOUBLE PRECISION;
ALTER TABLE "Pelanggan" ADD COLUMN "koordinatSumber" TEXT;

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260805163543_add_midtrans_transaction/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- CreateTable
CREATE TABLE "MidtransTransaction" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "pembayaranId" INTEGER NOT NULL,
    "snapToken" TEXT,
    "redirectUrl" TEXT,
    "transactionId" TEXT,
    "transactionStatus" TEXT,
    "paymentType" TEXT,
    "fraudStatus" TEXT,
    "grossAmount" DOUBLE PRECISION,
    "rawResponse" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "MidtransTransaction_orderId_key" ON "MidtransTransaction"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "MidtransTransaction_pembayaranId_key" ON "MidtransTransaction"("pembayaranId");

-- CreateIndex
CREATE INDEX "MidtransTransaction_pembayaranId_idx" ON "MidtransTransaction"("pembayaranId");

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260806020000_add_no_invoice/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- AlterTable
ALTER TABLE "Tagihan" ADD COLUMN "noInvoice" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Tagihan_noInvoice_key" ON "Tagihan"("noInvoice");

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260806030000_replace_midtrans_with_duitku/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- CreateTable
CREATE TABLE "DuitkuTransaction" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "pembayaranId" INTEGER NOT NULL,
    "paymentUrl" TEXT,
    "reference" TEXT,
    "paymentMethod" TEXT,
    "statusCode" TEXT,
    "statusMessage" TEXT,
    "amount" DOUBLE PRECISION,
    "rawResponse" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "DuitkuTransaction_orderId_key" ON "DuitkuTransaction"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "DuitkuTransaction_pembayaranId_key" ON "DuitkuTransaction"("pembayaranId");

-- CreateIndex
CREATE INDEX "DuitkuTransaction_pembayaranId_idx" ON "DuitkuTransaction"("pembayaranId");

-- DropTable (Midtrans diganti Duitku)

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260806053931_pelanggan_wilayah_nullable_status_calon/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- RedefineTables
DROP TABLE IF EXISTS "Pelanggan";
CREATE TABLE "Pelanggan" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "noTelepon" TEXT NOT NULL,
    "kategori" TEXT NOT NULL DEFAULT 'rumah_tangga',
    "alamat" TEXT NOT NULL,
    "rtRw" TEXT,
    "kodePelanggan" TEXT NOT NULL,
    "fotoRumah" TEXT,
    "patokanLokasi" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "koordinatSumber" TEXT,
    "koordinatAkurasi" DOUBLE PRECISION,
    "penanggungjawab" TEXT,
    "referal" TEXT,
    "customTarif" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'aktif',
    "catatan" TEXT,
    "wilayahId" INTEGER,
    "paketId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "Pelanggan_kodePelanggan_key" ON "Pelanggan"("kodePelanggan");

-- ============================================================================
-- TRANSLATED FROM prisma/migrations/20260807180125_add_query_indexes/migration.sql
-- Dialek asal: SQLite. Translasi sintaksis untuk pengujian PostgreSQL.
-- ============================================================================
-- DropIndex
DROP INDEX "DuitkuTransaction_pembayaranId_idx";

-- CreateIndex
CREATE INDEX "Jadwal_pelangganId_idx" ON "Jadwal"("pelangganId");

-- CreateIndex
CREATE INDEX "Jadwal_ruteId_idx" ON "Jadwal"("ruteId");

-- CreateIndex
CREATE INDEX "Komplain_status_idx" ON "Komplain"("status");

-- CreateIndex
CREATE INDEX "Komplain_pelangganId_idx" ON "Komplain"("pelangganId");

-- CreateIndex
CREATE INDEX "Pembayaran_tagihanId_idx" ON "Pembayaran"("tagihanId");

-- CreateIndex
CREATE INDEX "Pembayaran_pelangganId_idx" ON "Pembayaran"("pelangganId");

-- CreateIndex
CREATE INDEX "Pembayaran_status_createdAt_idx" ON "Pembayaran"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Pengangkutan_tanggal_status_idx" ON "Pengangkutan"("tanggal", "status");

-- CreateIndex
CREATE INDEX "Pengangkutan_pelangganId_idx" ON "Pengangkutan"("pelangganId");

-- CreateIndex
CREATE INDEX "Pengangkutan_petugasId_idx" ON "Pengangkutan"("petugasId");

-- CreateIndex
CREATE INDEX "Petugas_wilayahId_idx" ON "Petugas"("wilayahId");

-- CreateIndex
CREATE INDEX "Petugas_aktif_idx" ON "Petugas"("aktif");

-- CreateIndex
CREATE INDEX "Tagihan_bulan_tahun_status_idx" ON "Tagihan"("bulan", "tahun", "status");

-- CreateIndex
CREATE INDEX "Tagihan_status_idx" ON "Tagihan"("status");

-- ============================================================================
-- NATIVE PostgreSQL: prisma/migrations/20260921203000_add_artikel_table/migration.sql
-- ============================================================================
-- CreateTable
CREATE TABLE "Artikel" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "isi" TEXT NOT NULL,
    "kategori" TEXT NOT NULL DEFAULT 'edukasi',
    "gambar" TEXT,
    "diterbitkan" BOOLEAN NOT NULL DEFAULT false,
    "penulisId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Artikel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Artikel_slug_key" ON "Artikel"("slug");

-- CreateIndex
CREATE INDEX "Artikel_slug_idx" ON "Artikel"("slug");

-- CreateIndex
CREATE INDEX "Artikel_diterbitkan_createdAt_idx" ON "Artikel"("diterbitkan", "createdAt");

-- AddForeignKey

-- ============================================================================
-- NATIVE PostgreSQL: prisma/migrations/20261125200000_multi_tenant_rls/migration.sql
-- ============================================================================
-- CreateTable TenantMembership
CREATE TABLE IF NOT EXISTS "TenantMembership" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "tenantId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'admin',
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable TenantSubscription
CREATE TABLE IF NOT EXISTS "TenantSubscription" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "planName" TEXT NOT NULL DEFAULT 'basic',
    "status" TEXT NOT NULL DEFAULT 'aktif',
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endDate" TIMESTAMP(3),
    "billingCycle" TEXT NOT NULL DEFAULT 'monthly',
    "pricePerMonth" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "domainSetupFee" DOUBLE PRECISION NOT NULL DEFAULT 2000000,
    "setupFeePaid" BOOLEAN NOT NULL DEFAULT false,
    "autoRenew" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantSubscription_pkey" PRIMARY KEY ("id")
);

-- Indexes for TenantMembership
CREATE UNIQUE INDEX IF NOT EXISTS "TenantMembership_userId_tenantId_key" ON "TenantMembership"("userId", "tenantId");
CREATE INDEX IF NOT EXISTS "TenantMembership_tenantId_idx" ON "TenantMembership"("tenantId");
CREATE INDEX IF NOT EXISTS "TenantMembership_userId_idx" ON "TenantMembership"("userId");

-- Indexes for TenantSubscription
CREATE INDEX IF NOT EXISTS "TenantSubscription_tenantId_idx" ON "TenantSubscription"("tenantId");
CREATE INDEX IF NOT EXISTS "TenantSubscription_status_idx" ON "TenantSubscription"("status");

-- Idempotent foreign keys for new tables & User
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TenantMembership_userId_fkey') THEN

  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TenantMembership_tenantId_fkey') THEN

  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TenantSubscription_tenantId_fkey') THEN

  END IF;
END $$;

ALTER TABLE "TenantSubscription" ADD COLUMN IF NOT EXISTS "domainSetupFee" DOUBLE PRECISION NOT NULL DEFAULT 2000000;
ALTER TABLE "TenantSubscription" ADD COLUMN IF NOT EXISTS "setupFeePaid" BOOLEAN NOT NULL DEFAULT false;

-- Ensure dynamic fee columns exist on TenantPaymentConfig if table exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'TenantPaymentConfig') THEN
    ALTER TABLE "TenantPaymentConfig" ADD COLUMN IF NOT EXISTS "platformFeeRate" DOUBLE PRECISION NOT NULL DEFAULT 0;
  END IF;
END $$;

-- Add tenantId column and indexes to tenant-owned models (IF NOT EXISTS pattern for backward-compatibility)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "User_tenantId_idx" ON "User"("tenantId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_tenantId_fkey') THEN

  END IF;
END $$;

ALTER TABLE "Pelanggan" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Pelanggan_tenantId_idx" ON "Pelanggan"("tenantId");

ALTER TABLE "Petugas" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Petugas_tenantId_idx" ON "Petugas"("tenantId");

ALTER TABLE "LokasiPetugas" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "LokasiPetugas_tenantId_idx" ON "LokasiPetugas"("tenantId");

ALTER TABLE "Kendaraan" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Kendaraan_tenantId_idx" ON "Kendaraan"("tenantId");

ALTER TABLE "LokasiKendaraan" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "LokasiKendaraan_tenantId_idx" ON "LokasiKendaraan"("tenantId");

ALTER TABLE "TitikTransit" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "TitikTransit_tenantId_idx" ON "TitikTransit"("tenantId");

ALTER TABLE "Rute" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Rute_tenantId_idx" ON "Rute"("tenantId");

ALTER TABLE "Jadwal" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Jadwal_tenantId_idx" ON "Jadwal"("tenantId");

ALTER TABLE "Tagihan" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Tagihan_tenantId_idx" ON "Tagihan"("tenantId");

ALTER TABLE "Pembayaran" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Pembayaran_tenantId_idx" ON "Pembayaran"("tenantId");

ALTER TABLE "DuitkuTransaction" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "DuitkuTransaction_tenantId_idx" ON "DuitkuTransaction"("tenantId");

ALTER TABLE "Pengangkutan" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Pengangkutan_tenantId_idx" ON "Pengangkutan"("tenantId");

ALTER TABLE "Komplain" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Komplain_tenantId_idx" ON "Komplain"("tenantId");

ALTER TABLE "LiburSementara" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "LiburSementara_tenantId_idx" ON "LiburSementara"("tenantId");

ALTER TABLE "Pengumuman" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Pengumuman_tenantId_idx" ON "Pengumuman"("tenantId");

ALTER TABLE "Pengeluaran" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Pengeluaran_tenantId_idx" ON "Pengeluaran"("tenantId");

ALTER TABLE "Tpa" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Tpa_tenantId_idx" ON "Tpa"("tenantId");

ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "AuditLog_tenantId_idx" ON "AuditLog"("tenantId");

ALTER TABLE "Notifikasi" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Notifikasi_tenantId_idx" ON "Notifikasi"("tenantId");

ALTER TABLE "Rekonsiliasi" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Rekonsiliasi_tenantId_idx" ON "Rekonsiliasi"("tenantId");

ALTER TABLE "Pengaturan" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Pengaturan_tenantId_idx" ON "Pengaturan"("tenantId");

ALTER TABLE "Absensi" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Absensi_tenantId_idx" ON "Absensi"("tenantId");

ALTER TABLE "KlaimPetugas" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "KlaimPetugas_tenantId_idx" ON "KlaimPetugas"("tenantId");

ALTER TABLE "ChatPesan" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "ChatPesan_tenantId_idx" ON "ChatPesan"("tenantId");

ALTER TABLE "Wilayah" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Wilayah_tenantId_idx" ON "Wilayah"("tenantId");

ALTER TABLE "Zona" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Zona_tenantId_idx" ON "Zona"("tenantId");

ALTER TABLE "ZonaPetugas" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "ZonaPetugas_tenantId_idx" ON "ZonaPetugas"("tenantId");

ALTER TABLE "KategoriTarif" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "KategoriTarif_tenantId_idx" ON "KategoriTarif"("tenantId");

ALTER TABLE "Paket" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Paket_tenantId_idx" ON "Paket"("tenantId");

ALTER TABLE "Artikel" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Artikel_tenantId_idx" ON "Artikel"("tenantId");

ALTER TABLE "Produk" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "Produk_tenantId_idx" ON "Produk"("tenantId");

ALTER TABLE "MarketplaceOrder" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "MarketplaceOrder_tenantId_idx" ON "MarketplaceOrder"("tenantId");

ALTER TABLE "MarketplaceOrderItem" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "MarketplaceOrderItem_tenantId_idx" ON "MarketplaceOrderItem"("tenantId");

ALTER TABLE "KategoriPickup" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "KategoriPickup_tenantId_idx" ON "KategoriPickup"("tenantId");

ALTER TABLE "PesananPickup" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
CREATE INDEX IF NOT EXISTS "PesananPickup_tenantId_idx" ON "PesananPickup"("tenantId");

-- ============================================================================
-- NATIVE PostgreSQL: prisma/migrations/20261127000000_vps_rls_hardening/migration.sql
-- ============================================================================
-- ==============================================================================
-- O2W HERO & UPS HERU — ADVANCED POSTGRESQL ROW LEVEL SECURITY (RLS) HARDENING
-- Target: 1 VPS + 1 Multi-Tenant PostgreSQL Database
-- Tanggal: 27 November 2026
-- ==============================================================================

-- 1. Backfill seluruh data legacy NULL -> 'tenant-pilot-upsheru'
DO $$
DECLARE
  pilot_id TEXT := 'tenant-pilot-upsheru';
  t TEXT;
  tables_to_backfill TEXT[] := ARRAY[
    'User', 'Wilayah', 'Zona', 'ZonaPetugas', 'KategoriTarif', 'Paket',
    'Pelanggan', 'Petugas', 'LokasiPetugas', 'Kendaraan', 'LokasiKendaraan',
    'TitikTransit', 'Rute', 'Jadwal', 'Tagihan', 'Pembayaran',
    'DuitkuTransaction', 'Pengangkutan', 'Absensi', 'KlaimPetugas', 'Komplain',
    'LiburSementara', 'Pengumuman', 'Pengeluaran', 'Tpa', 'AuditLog',
    'Notifikasi', 'Rekonsiliasi', 'Pengaturan', 'ChatPesan', 'Artikel',
    'Produk', 'MarketplaceOrder', 'MarketplaceOrderItem', 'KategoriPickup',
    'PesananPickup'
  ];
BEGIN
  FOREACH t IN ARRAY tables_to_backfill LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND column_name = 'tenantId'
    ) THEN
      EXECUTE format('UPDATE public.%I SET "tenantId" = %L WHERE "tenantId" IS NULL;', t, pilot_id);
    END IF;
  END LOOP;
END $$;

-- 2. Konfigurasi ROW LEVEL SECURITY pada tabel operasional
DO $$
DECLARE
  t TEXT;
  core_tables TEXT[] := ARRAY[
    'Pelanggan', 'Tagihan', 'Pembayaran', 'DuitkuTransaction', 'Pengangkutan',
    'Komplain', 'Pengaturan', 'User', 'Petugas', 'Kendaraan', 'Rute', 'Jadwal',
    'Pengeluaran', 'Rekonsiliasi', 'Absensi', 'Notifikasi', 'AuditLog',
    'MarketplaceOrder', 'Produk'
  ];
BEGIN
  FOREACH t IN ARRAY core_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
      -- Pastikan NO FORCE agar query internal/pemeliharaan tidak terblokir
      EXECUTE format('ALTER TABLE public.%I NO FORCE ROW LEVEL SECURITY;', t);
    END IF;
  END LOOP;
END $$;

-- 3. Terapkan Policy Isolasi Tenant (tenant_isolation_policy)
-- Mendukung isolasi ketat per app.current_tenant_id dengan fallback aman untuk query pooler tanpa session var
DO $$
DECLARE
  t TEXT;
  core_tables TEXT[] := ARRAY[
    'Pelanggan', 'Tagihan', 'Pembayaran', 'DuitkuTransaction', 'Pengangkutan',
    'Komplain', 'Pengaturan', 'User', 'Petugas', 'Kendaraan', 'Rute', 'Jadwal',
    'Pengeluaran', 'Rekonsiliasi', 'Absensi', 'Notifikasi', 'AuditLog',
    'MarketplaceOrder', 'Produk'
  ];
BEGIN
  FOREACH t IN ARRAY core_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I;', t);
      EXECUTE format('
        CREATE POLICY tenant_isolation_policy ON public.%I
        FOR ALL
        USING (
          current_setting(''app.is_core_superadmin'', true) = ''true''
          OR current_setting(''app.is_superadmin'', true) = ''true''
          OR NULLIF(current_setting(''app.current_tenant_id'', true), '''') IS NULL
          OR "tenantId" = current_setting(''app.current_tenant_id'', true)
        )
        WITH CHECK (
          current_setting(''app.is_core_superadmin'', true) = ''true''
          OR current_setting(''app.is_superadmin'', true) = ''true''
          OR NULLIF(current_setting(''app.current_tenant_id'', true), '''') IS NULL
          OR "tenantId" = current_setting(''app.current_tenant_id'', true)
        );
      ', t);
    END IF;
  END LOOP;
END $$;

-- 4. Indeks Komposit untuk Performa Tinggi pada 1 Database Multi-Tenant
CREATE INDEX IF NOT EXISTS "Tagihan_tenantId_createdAt_idx" ON "Tagihan"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "Tagihan_tenantId_status_idx" ON "Tagihan"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "Pembayaran_tenantId_createdAt_idx" ON "Pembayaran"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "Pengangkutan_tenantId_createdAt_idx" ON "Pengangkutan"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "Pelanggan_tenantId_createdAt_idx" ON "Pelanggan"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "Pelanggan_tenantId_status_idx" ON "Pelanggan"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "Komplain_tenantId_createdAt_idx" ON "Komplain"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "Komplain_tenantId_status_idx" ON "Komplain"("tenantId", "status");

-- ============================================================================
-- NATIVE PostgreSQL: prisma/migrations/20261202210000_shopee_affiliate_clean/migration.sql
-- ============================================================================
-- Idempotent DDL for Pure Shopee Affiliate Marketplace
CREATE TABLE IF NOT EXISTS "ShopeeAffiliateProduct" (
  "id" SERIAL NOT NULL,
  "tenantId" TEXT NOT NULL,
  "kodeBarang" TEXT,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "imageUrl" TEXT NOT NULL,
  "affiliateUrl" TEXT NOT NULL,
  "originalUrl" TEXT,
  "shopId" TEXT,
  "itemId" TEXT,
  "shopName" TEXT,
  "category" TEXT NOT NULL DEFAULT 'tempat_sampah',
  "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "priceMax" DOUBLE PRECISION,
  "rating" DOUBLE PRECISION,
  "salesCount" INTEGER,
  "commissionRate" TEXT,
  "badge" TEXT,
  "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "clicks" INTEGER NOT NULL DEFAULT 0,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ShopeeAffiliateProduct_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ShopeeAffiliateProduct_tenantId_fkey'
  ) THEN

  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "ShopeeAffiliateProduct_tenantId_slug_key"
  ON "ShopeeAffiliateProduct"("tenantId", "slug");

CREATE INDEX IF NOT EXISTS "ShopeeAffiliateProduct_tenantId_isActive_isFeatured_sortOrder_idx"
  ON "ShopeeAffiliateProduct"("tenantId", "isActive", "isFeatured", "sortOrder");

CREATE INDEX IF NOT EXISTS "ShopeeAffiliateProduct_tenantId_category_isActive_idx"
  ON "ShopeeAffiliateProduct"("tenantId", "category", "isActive");

-- Multi-tenant Row Level Security (consistent with core tables)
ALTER TABLE public."ShopeeAffiliateProduct" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ShopeeAffiliateProduct" NO FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON public."ShopeeAffiliateProduct";
CREATE POLICY tenant_isolation_policy ON public."ShopeeAffiliateProduct"
FOR ALL
USING (
  current_setting('app.is_core_superadmin', true) = 'true'
  OR current_setting('app.is_superadmin', true) = 'true'
  OR NULLIF(current_setting('app.current_tenant_id', true), '') IS NULL
  OR "tenantId" = current_setting('app.current_tenant_id', true)
)
WITH CHECK (
  current_setting('app.is_core_superadmin', true) = 'true'
  OR current_setting('app.is_superadmin', true) = 'true'
  OR NULLIF(current_setting('app.current_tenant_id', true), '') IS NULL
  OR "tenantId" = current_setting('app.current_tenant_id', true)
);

-- Seed 2 initial verified Shopee Affiliate items once if pilot tenant exists and catalog is empty
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Tenant" WHERE "id" = 'tenant-pilot-upsheru'
  ) AND NOT EXISTS (
    SELECT 1 FROM "ShopeeAffiliateProduct" WHERE "tenantId" = 'tenant-pilot-upsheru'
  ) THEN
    INSERT INTO "ShopeeAffiliateProduct" (
      "tenantId", "kodeBarang", "title", "slug", "description", "imageUrl", "affiliateUrl",
      "shopId", "itemId", "category", "price", "rating", "badge", "isFeatured", "isActive", "sortOrder", "updatedAt"
    ) VALUES (
      'tenant-pilot-upsheru',
      'TS-01',
      'Tong Sampah Injak Pedal Dustbin (40 Liter) Anti Kucing & Lalat',
      'tong-sampah-injak-pedal-dustbin-40l',
      'Tong sampah sistem injak kaki berpenutup rapat kedap bau. Direkomendasikan untuk teras rumah atau dapur agar kucing dan lalat tidak mengacak-acak sampah.',
      'https://images.unsplash.com/photo-1611284446314-60a58ac0deb9?auto=format&fit=crop&w=800&q=80',
      'https://s.shopee.co.id/907B0Fth3a?exp_info=tt_pV3oZrB2',
      '1058906924',
      '24956698925',
      'tempat_sampah',
      58000,
      4.9,
      'Rekomendasi Utama',
      true,
      true,
      1,
      NOW()
    );

    INSERT INTO "ShopeeAffiliateProduct" (
      "tenantId", "kodeBarang", "title", "slug", "description", "imageUrl", "affiliateUrl",
      "category", "price", "rating", "badge", "isFeatured", "isActive", "sortOrder", "updatedAt"
    ) VALUES (
      'tenant-pilot-upsheru',
      'TS-02',
      'Tempat Sampah Pilah 2 in 1 (40 Liter) Organik & Anorganik',
      'tempat-sampah-pilah-2in1-40l',
      'Dua ruang terpisah khusus sampah basah (organik) dan kering (anorganik/plastik). Memudahkan pemilahan sampah langsung dari rumah.',
      'https://images.unsplash.com/photo-1532996122724-e3c354a0b15b?auto=format&fit=crop&w=800&q=80',
      'https://s.shopee.co.id/1gKaGp5tTh',
      'tempat_sampah',
      85000,
      4.9,
      'Favorit Pilah Sampah',
      true,
      true,
      2,
      NOW()
    );
  END IF;
END $$;

-- ============================================================================
-- NATIVE PostgreSQL: prisma/migrations/20261203120000_pickup_cash_register_forward/migration.sql
-- ============================================================================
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

-- ============================================================================
-- NATIVE PostgreSQL: prisma/migrations/20261209000000_wastepay_unified_kecamatan_commission/migration.sql
-- ============================================================================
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
  CONSTRAINT "TenantKecamatanAllocation_pkey" PRIMARY KEY ("id")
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

-- ============================================================================
-- NATIVE PostgreSQL: prisma/migrations/20261210180000_perumahan_foundation/migration.sql
-- ============================================================================
-- Modul WastePay Perumahan — fondasi additive (Estate / Area / House / Occupancy).
-- Semua kolom baru nullable dan semua tabel baru belum dipakai jalur baca lama,
-- sehingga migrasi ini tidak mengubah perilaku aplikasi yang sedang berjalan.
-- Rollback: DROP tabel baru + DROP kolom baru; tidak ada kolom lama yang dihapus.

-- 1. Perumahan (estate) sebagai unit operasional di bawah tenant
CREATE TABLE IF NOT EXISTS "Estate" (
  "id" SERIAL NOT NULL,
  "tenantId" TEXT NOT NULL,
  "kode" TEXT NOT NULL,
  "nama" TEXT NOT NULL,
  "alamat" TEXT,
  "kota" TEXT,
  "kecamatan" TEXT,
  "status" TEXT NOT NULL DEFAULT 'aktif',
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Estate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Estate_tenantId_kode_key" ON "Estate"("tenantId", "kode");
CREATE INDEX IF NOT EXISTS "Estate_tenantId_status_idx" ON "Estate"("tenantId", "status");

-- 2. Area: blok / cluster / RT-RW / gang (opsional per perumahan)
CREATE TABLE IF NOT EXISTS "EstateArea" (
  "id" SERIAL NOT NULL,
  "tenantId" TEXT NOT NULL,
  "estateId" INTEGER NOT NULL,
  "tipe" TEXT NOT NULL DEFAULT 'blok',
  "nama" TEXT NOT NULL,
  "urutan" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EstateArea_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EstateArea_estateId_nama_key" ON "EstateArea"("estateId", "nama");
CREATE INDEX IF NOT EXISTS "EstateArea_tenantId_estateId_idx" ON "EstateArea"("tenantId", "estateId");

-- 3. Rumah/unit: identitas fisik stabil, terpisah dari penghuni
CREATE TABLE IF NOT EXISTS "House" (
  "id" SERIAL NOT NULL,
  "tenantId" TEXT NOT NULL,
  "estateId" INTEGER NOT NULL,
  "areaId" INTEGER,
  "kode" TEXT NOT NULL,
  "alamat" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "status" TEXT NOT NULL DEFAULT 'aktif',
  "qrToken" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "House_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "House_tenantId_kode_key" ON "House"("tenantId", "kode");
CREATE UNIQUE INDEX IF NOT EXISTS "House_qrToken_key" ON "House"("qrToken");
CREATE INDEX IF NOT EXISTS "House_tenantId_estateId_status_idx" ON "House"("tenantId", "estateId", "status");
CREATE INDEX IF NOT EXISTS "House_areaId_idx" ON "House"("areaId");

-- 4. Okupansi: siapa menanggung rumah pada rentang waktu tertentu
CREATE TABLE IF NOT EXISTS "Occupancy" (
  "id" SERIAL NOT NULL,
  "tenantId" TEXT NOT NULL,
  "houseId" INTEGER NOT NULL,
  "estateId" INTEGER,
  "pelangganId" INTEGER NOT NULL,
  "mulai" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "selesai" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'aktif',
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Occupancy_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Occupancy_tenantId_houseId_status_idx" ON "Occupancy"("tenantId", "houseId", "status");
CREATE INDEX IF NOT EXISTS "Occupancy_pelangganId_idx" ON "Occupancy"("pelangganId");

-- 5. Kolom relasi nullable pada tabel existing (backward-compatible)
ALTER TABLE "Pelanggan" ADD COLUMN IF NOT EXISTS "houseId" INTEGER;
CREATE INDEX IF NOT EXISTS "Pelanggan_houseId_idx" ON "Pelanggan"("houseId");

ALTER TABLE "Tagihan" ADD COLUMN IF NOT EXISTS "houseId" INTEGER;
CREATE INDEX IF NOT EXISTS "Tagihan_houseId_idx" ON "Tagihan"("houseId");

ALTER TABLE "TenantMembership" ADD COLUMN IF NOT EXISTS "estateId" INTEGER;
CREATE INDEX IF NOT EXISTS "TenantMembership_estateId_idx" ON "TenantMembership"("estateId");

-- 6. Foreign key

-- ============================================================================
-- DEFERRED FOREIGN KEYS (40)
-- Dikumpulkan dari seluruh migrasi dan ditempatkan di akhir agar DROP TABLE
-- pada blok RedefineTables tidak gagal. Semua tabel final sudah ada di titik ini.
-- ============================================================================

ALTER TABLE "Pelanggan" ADD CONSTRAINT "Pelanggan_wilayahId_fkey" FOREIGN KEY ("wilayahId") REFERENCES "Wilayah" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Petugas" ADD CONSTRAINT "Petugas_wilayahId_fkey" FOREIGN KEY ("wilayahId") REFERENCES "Wilayah" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Rute" ADD CONSTRAINT "Rute_wilayahId_fkey" FOREIGN KEY ("wilayahId") REFERENCES "Wilayah" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Rute" ADD CONSTRAINT "Rute_petugasId_fkey" FOREIGN KEY ("petugasId") REFERENCES "Petugas" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Jadwal" ADD CONSTRAINT "Jadwal_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Jadwal" ADD CONSTRAINT "Jadwal_ruteId_fkey" FOREIGN KEY ("ruteId") REFERENCES "Rute" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Tagihan" ADD CONSTRAINT "Tagihan_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Pembayaran" ADD CONSTRAINT "Pembayaran_tagihanId_fkey" FOREIGN KEY ("tagihanId") REFERENCES "Tagihan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Pembayaran" ADD CONSTRAINT "Pembayaran_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Pembayaran" ADD CONSTRAINT "Pembayaran_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Pengangkutan" ADD CONSTRAINT "Pengangkutan_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Pengangkutan" ADD CONSTRAINT "Pengangkutan_petugasId_fkey" FOREIGN KEY ("petugasId") REFERENCES "Petugas" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Pengangkutan" ADD CONSTRAINT "Pengangkutan_jadwalId_fkey" FOREIGN KEY ("jadwalId") REFERENCES "Jadwal" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Komplain" ADD CONSTRAINT "Komplain_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Komplain" ADD CONSTRAINT "Komplain_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LiburSementara" ADD CONSTRAINT "LiburSementara_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Pengumuman" ADD CONSTRAINT "Pengumuman_untukWilayahId_fkey" FOREIGN KEY ("untukWilayahId") REFERENCES "Wilayah" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Pengumuman" ADD CONSTRAINT "Pengumuman_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Pengeluaran" ADD CONSTRAINT "Pengeluaran_dicatatById_fkey" FOREIGN KEY ("dicatatById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Pelanggan" ADD CONSTRAINT "Pelanggan_paketId_fkey" FOREIGN KEY ("paketId") REFERENCES "Paket" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Notifikasi" ADD CONSTRAINT "Notifikasi_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Notifikasi" ADD CONSTRAINT "Notifikasi_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Rekonsiliasi" ADD CONSTRAINT "Rekonsiliasi_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Pengangkutan" ADD CONSTRAINT "Pengangkutan_tpaId_fkey" FOREIGN KEY ("tpaId") REFERENCES "Tpa" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MidtransTransaction" ADD CONSTRAINT "MidtransTransaction_pembayaranId_fkey" FOREIGN KEY ("pembayaranId") REFERENCES "Pembayaran" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DuitkuTransaction" ADD CONSTRAINT "DuitkuTransaction_pembayaranId_fkey" FOREIGN KEY ("pembayaranId") REFERENCES "Pembayaran" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Artikel" ADD CONSTRAINT "Artikel_penulisId_fkey" FOREIGN KEY ("penulisId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TenantMembership" ADD CONSTRAINT "TenantMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantMembership" ADD CONSTRAINT "TenantMembership_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantSubscription" ADD CONSTRAINT "TenantSubscription_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "User" ADD CONSTRAINT "User_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShopeeAffiliateProduct" ADD CONSTRAINT "ShopeeAffiliateProduct_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Estate" ADD CONSTRAINT "Estate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EstateArea" ADD CONSTRAINT "EstateArea_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "EstateArea_estateId_fkey" FOREIGN KEY ("estateId") REFERENCES "Estate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "House" ADD CONSTRAINT "House_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "House_estateId_fkey" FOREIGN KEY ("estateId") REFERENCES "Estate"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "House_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "EstateArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Occupancy" ADD CONSTRAINT "Occupancy_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Occupancy_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Occupancy_estateId_fkey" FOREIGN KEY ("estateId") REFERENCES "Estate"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Occupancy_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Pelanggan" ADD CONSTRAINT "Pelanggan_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Tagihan" ADD CONSTRAINT "Tagihan_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TenantMembership" ADD CONSTRAINT "TenantMembership_estateId_fkey" FOREIGN KEY ("estateId") REFERENCES "Estate" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
