-- Fixture PostgreSQL untuk test integrasi RLS (SEC-02…SEC-09).
--
-- BUKAN salinan schema produksi. Kolom yang dipakai test dipilih minimal
-- supaya policy dari prisma/migrations/20261127000000_vps_rls_hardening
-- dapat diuji apa adanya. Tidak ada data nyata di sini; seluruh baris
-- sintetis dibuat oleh test.
--
-- Dijalankan pada cluster PostgreSQL disposable (lihat tests/rls-postgres.integration.test.ts).

CREATE TABLE "Tenant" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "slug" TEXT NOT NULL,
  "namaMitra" TEXT NOT NULL
);

CREATE TABLE "User" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL UNIQUE,
  "nama" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'admin',
  "tenantId" TEXT,
  CONSTRAINT "User_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL
);

CREATE TABLE "Pelanggan" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "nama" TEXT NOT NULL,
  "noTelepon" TEXT,
  "status" TEXT NOT NULL DEFAULT 'aktif',
  "tenantId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Tagihan" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "noInvoice" TEXT,
  "jumlah" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'belum_lunas',
  "tenantId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Tabel tambahan yang dirujuk blok indeks pada migrasi RLS asli.
CREATE TABLE "Pembayaran" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "jumlah" INTEGER NOT NULL DEFAULT 0,
  "tenantId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Pengangkutan" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "tenantId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Komplain" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "status" TEXT NOT NULL DEFAULT 'baru',
  "tenantId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "AuditLog" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "aksi" TEXT NOT NULL,
  "entitas" TEXT NOT NULL,
  "tenantId" TEXT
);

CREATE TABLE "Estate" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "kode" TEXT NOT NULL,
  "nama" TEXT NOT NULL,
  CONSTRAINT "Estate_tenantId_kode_key" UNIQUE ("tenantId", "kode")
);

CREATE TABLE "EstateArea" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "estateId" INTEGER NOT NULL,
  "nama" TEXT NOT NULL
);

CREATE TABLE "House" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "estateId" INTEGER NOT NULL,
  "areaId" INTEGER,
  "kode" TEXT NOT NULL,
  "qrToken" TEXT,
  CONSTRAINT "House_tenantId_kode_key" UNIQUE ("tenantId", "kode"),
  CONSTRAINT "House_qrToken_key" UNIQUE ("qrToken")
);

CREATE TABLE "Occupancy" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "houseId" INTEGER NOT NULL,
  "pelangganId" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'aktif'
);

CREATE TABLE "TenantMembership" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "userId" INTEGER NOT NULL,
  "tenantId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'admin',
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "TenantMembership_userId_tenantId_key" UNIQUE ("userId", "tenantId")
);
