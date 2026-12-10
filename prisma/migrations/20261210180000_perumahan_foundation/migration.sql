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
ALTER TABLE "Estate"
  ADD CONSTRAINT "Estate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EstateArea"
  ADD CONSTRAINT "EstateArea_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "EstateArea_estateId_fkey" FOREIGN KEY ("estateId") REFERENCES "Estate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "House"
  ADD CONSTRAINT "House_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "House_estateId_fkey" FOREIGN KEY ("estateId") REFERENCES "Estate"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "House_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "EstateArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Occupancy"
  ADD CONSTRAINT "Occupancy_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Occupancy_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Occupancy_estateId_fkey" FOREIGN KEY ("estateId") REFERENCES "Estate"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Occupancy_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Pelanggan"
  ADD CONSTRAINT "Pelanggan_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Tagihan"
  ADD CONSTRAINT "Tagihan_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TenantMembership"
  ADD CONSTRAINT "TenantMembership_estateId_fkey" FOREIGN KEY ("estateId") REFERENCES "Estate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
