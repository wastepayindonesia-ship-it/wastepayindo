-- ============================================================================
-- GENERATED FILE — JANGAN EDIT MANUAL
-- ============================================================================
-- Dihasilkan oleh: scripts/generate-schema-derived-tables.mjs
--
-- TUJUAN: DDL untuk 34 tabel yang ada di prisma/schema.prisma
--         tetapi TIDAK dibuat oleh migrasi mana pun di repo (bukti B3).
--
-- STATUS: TURUNAN SCHEMA — BUKAN MIGRASI KANONIK.
--   * Tidak membuktikan bentuk database produksi.
--   * Tidak menggantikan rekonsiliasi B3.
--   * Hanya untuk pengujian integrasi lokal yang terisolasi.
--
-- Model yang dicakup (34):
--   - Absensi
--   - Cart
--   - CartItem
--   - Category
--   - ChatPesan
--   - KategoriPickup
--   - Kelurahan
--   - Kendaraan
--   - KlaimPetugas
--   - LokasiKendaraan
--   - LokasiPetugas
--   - MarketplaceOrder
--   - MarketplaceOrderItem
--   - MitraRegistration
--   - Order
--   - OrderItem
--   - Payment
--   - PesananPickup
--   - Product
--   - ProductImage
--   - Produk
--   - SellerOrder
--   - SellerProfile
--   - Shipment
--   - Tenant
--   - TenantDomain
--   - TenantLedger
--   - TenantPaymentConfig
--   - TenantPayout
--   - TenantQuotaUsage
--   - TenantWhatsAppConfig
--   - TitikTransit
--   - Zona
--   - ZonaPetugas
-- ============================================================================

CREATE TABLE IF NOT EXISTS "Absensi" (
  "id" SERIAL PRIMARY KEY,
  "petugasId" INTEGER NOT NULL,
  "waktuMasuk" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lokasiMasuk" TEXT,
  "waktuSelesai" TIMESTAMP(3),
  "lokasiSelesai" TEXT,
  "catatan" TEXT,
  "status" TEXT NOT NULL DEFAULT 'hadir',
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "Absensi_tenantId_idx" ON "Absensi" ("tenantId");

CREATE TABLE IF NOT EXISTS "Cart" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "userId" INTEGER,
  "sessionId" TEXT UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "Cart_userId_idx" ON "Cart" ("userId");

CREATE INDEX IF NOT EXISTS "Cart_sessionId_idx" ON "Cart" ("sessionId");

CREATE TABLE IF NOT EXISTS "CartItem" (
  "id" SERIAL PRIMARY KEY,
  "cartId" INTEGER NOT NULL,
  "productId" INTEGER NOT NULL,
  "jumlah" INTEGER NOT NULL DEFAULT 1,
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "CartItem_cartId_idx" ON "CartItem" ("cartId");

CREATE INDEX IF NOT EXISTS "CartItem_productId_idx" ON "CartItem" ("productId");

CREATE TABLE IF NOT EXISTS "Category" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "nama" TEXT NOT NULL,
  "slug" TEXT NOT NULL UNIQUE,
  "deskripsi" TEXT,
  "icon" TEXT,
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "Category_slug_aktif_idx" ON "Category" ("slug", "aktif");

CREATE TABLE IF NOT EXISTS "ChatPesan" (
  "id" SERIAL PRIMARY KEY,
  "petugasId" INTEGER NOT NULL,
  "userId" INTEGER,
  "dariPetugas" BOOLEAN NOT NULL,
  "isi" TEXT NOT NULL,
  "dibaca" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "ChatPesan_petugasId_createdAt_idx" ON "ChatPesan" ("petugasId", "createdAt");

CREATE INDEX IF NOT EXISTS "ChatPesan_userId_idx" ON "ChatPesan" ("userId");

CREATE INDEX IF NOT EXISTS "ChatPesan_tenantId_idx" ON "ChatPesan" ("tenantId");

CREATE TABLE IF NOT EXISTS "KategoriPickup" (
  "id" SERIAL PRIMARY KEY,
  "kode" TEXT NOT NULL UNIQUE,
  "nama" TEXT NOT NULL,
  "deskripsi" TEXT,
  "satuanMuatan" TEXT NOT NULL,
  "tarifDasar" DOUBLE PRECISION NOT NULL,
  "tarifPerUnit" DOUBLE PRECISION,
  "armadaStandar" TEXT,
  "icon" TEXT,
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "KategoriPickup_tenantId_idx" ON "KategoriPickup" ("tenantId");

CREATE TABLE IF NOT EXISTS "Kelurahan" (
  "id" SERIAL PRIMARY KEY,
  "nama" TEXT NOT NULL UNIQUE,
  "kode" TEXT UNIQUE,
  "kecamatan" TEXT,
  "kota" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE IF NOT EXISTS "Kendaraan" (
  "id" SERIAL PRIMARY KEY,
  "nama" TEXT NOT NULL,
  "platNomor" TEXT,
  "jenis" TEXT NOT NULL DEFAULT 'dump_truck',
  "kapasitas" DOUBLE PRECISION,
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  "petugasId" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "Kendaraan_tenantId_idx" ON "Kendaraan" ("tenantId");

CREATE TABLE IF NOT EXISTS "KlaimPetugas" (
  "id" SERIAL PRIMARY KEY,
  "petugasId" INTEGER NOT NULL,
  "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "kategori" TEXT NOT NULL,
  "nominal" DOUBLE PRECISION NOT NULL,
  "keterangan" TEXT NOT NULL,
  "fotoBukti" TEXT,
  "status" TEXT NOT NULL DEFAULT 'menunggu',
  "catatanAdmin" TEXT,
  "diperiksaById" INTEGER,
  "waktuDiperiksa" TIMESTAMP(3),
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "KlaimPetugas_tenantId_idx" ON "KlaimPetugas" ("tenantId");

CREATE TABLE IF NOT EXISTS "LokasiKendaraan" (
  "id" SERIAL PRIMARY KEY,
  "kendaraanId" INTEGER NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "akurasi" DOUBLE PRECISION,
  "sumber" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "LokasiKendaraan_kendaraanId_createdAt_idx" ON "LokasiKendaraan" ("kendaraanId", "createdAt");

CREATE INDEX IF NOT EXISTS "LokasiKendaraan_tenantId_idx" ON "LokasiKendaraan" ("tenantId");

CREATE TABLE IF NOT EXISTS "LokasiPetugas" (
  "id" SERIAL PRIMARY KEY,
  "petugasId" INTEGER NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "akurasi" DOUBLE PRECISION,
  "sumber" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "LokasiPetugas_petugasId_createdAt_idx" ON "LokasiPetugas" ("petugasId", "createdAt");

CREATE INDEX IF NOT EXISTS "LokasiPetugas_tenantId_idx" ON "LokasiPetugas" ("tenantId");

CREATE TABLE IF NOT EXISTS "MarketplaceOrder" (
  "id" SERIAL PRIMARY KEY,
  "noPesanan" TEXT NOT NULL UNIQUE,
  "namaPembeli" TEXT NOT NULL,
  "noTelepon" TEXT NOT NULL,
  "email" TEXT,
  "alamat" TEXT NOT NULL,
  "kelurahan" TEXT,
  "kecamatan" TEXT,
  "catatan" TEXT,
  "totalHarga" DOUBLE PRECISION NOT NULL,
  "ongkir" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'menunggu_pembayaran',
  "metodeBayar" TEXT NOT NULL,
  "buktiBayar" TEXT,
  "tanggalBayar" TIMESTAMP(3),
  "kurirNama" TEXT,
  "noResi" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "MarketplaceOrder_status_createdAt_idx" ON "MarketplaceOrder" ("status", "createdAt");

CREATE INDEX IF NOT EXISTS "MarketplaceOrder_noTelepon_idx" ON "MarketplaceOrder" ("noTelepon");

CREATE INDEX IF NOT EXISTS "MarketplaceOrder_tenantId_idx" ON "MarketplaceOrder" ("tenantId");

CREATE TABLE IF NOT EXISTS "MarketplaceOrderItem" (
  "id" SERIAL PRIMARY KEY,
  "orderId" INTEGER NOT NULL,
  "produkId" INTEGER NOT NULL,
  "jumlah" INTEGER NOT NULL,
  "hargaSatuan" DOUBLE PRECISION NOT NULL,
  "subtotal" DOUBLE PRECISION NOT NULL,
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "MarketplaceOrderItem_orderId_idx" ON "MarketplaceOrderItem" ("orderId");

CREATE INDEX IF NOT EXISTS "MarketplaceOrderItem_produkId_idx" ON "MarketplaceOrderItem" ("produkId");

CREATE INDEX IF NOT EXISTS "MarketplaceOrderItem_tenantId_idx" ON "MarketplaceOrderItem" ("tenantId");

CREATE TABLE IF NOT EXISTS "MitraRegistration" (
  "id" SERIAL PRIMARY KEY,
  "namaLengkap" TEXT NOT NULL,
  "namaInstansi" TEXT NOT NULL,
  "jenisUsaha" TEXT NOT NULL,
  "noWhatsapp" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "kota" TEXT NOT NULL,
  "kecamatan" TEXT,
  "estimasiWarga" INTEGER NOT NULL DEFAULT 0,
  "kebutuhanDb" TEXT NOT NULL DEFAULT 'dedicated',
  "status" TEXT NOT NULL DEFAULT 'menunggu_review',
  "catatanAdmin" TEXT,
  "tenantId" TEXT UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "MitraRegistration_status_idx" ON "MitraRegistration" ("status");

CREATE INDEX IF NOT EXISTS "MitraRegistration_noWhatsapp_idx" ON "MitraRegistration" ("noWhatsapp");

CREATE TABLE IF NOT EXISTS "Order" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "noOrder" TEXT NOT NULL UNIQUE,
  "userId" INTEGER,
  "namaPembeli" TEXT NOT NULL,
  "noTelepon" TEXT NOT NULL,
  "email" TEXT,
  "alamatPengiriman" TEXT NOT NULL,
  "kelurahan" TEXT,
  "kecamatan" TEXT,
  "kodePos" TEXT,
  "totalProduk" DOUBLE PRECISION NOT NULL,
  "totalOngkir" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "totalBayar" DOUBLE PRECISION NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending_payment',
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "Order_status_createdAt_idx" ON "Order" ("status", "createdAt");

CREATE INDEX IF NOT EXISTS "Order_userId_idx" ON "Order" ("userId");

CREATE INDEX IF NOT EXISTS "Order_noOrder_idx" ON "Order" ("noOrder");

CREATE INDEX IF NOT EXISTS "Order_noTelepon_idx" ON "Order" ("noTelepon");

CREATE TABLE IF NOT EXISTS "OrderItem" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "sellerOrderId" INTEGER NOT NULL,
  "productId" INTEGER,
  "namaProduk" TEXT NOT NULL,
  "hargaSatuan" DOUBLE PRECISION NOT NULL,
  "beratGram" INTEGER NOT NULL DEFAULT 1000,
  "satuan" TEXT NOT NULL DEFAULT 'pcs',
  "foto" TEXT,
  "jumlah" INTEGER NOT NULL DEFAULT 1,
  "subtotal" DOUBLE PRECISION NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "OrderItem_sellerOrderId_idx" ON "OrderItem" ("sellerOrderId");

CREATE INDEX IF NOT EXISTS "OrderItem_productId_idx" ON "OrderItem" ("productId");

CREATE TABLE IF NOT EXISTS "Payment" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "orderId" INTEGER NOT NULL,
  "noTransaksi" TEXT NOT NULL UNIQUE,
  "metodeBayar" TEXT NOT NULL,
  "nominal" DOUBLE PRECISION NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "gatewayRef" TEXT,
  "vaNumber" TEXT,
  "qrString" TEXT,
  "waktuExpired" TIMESTAMP(3),
  "waktuBayar" TIMESTAMP(3),
  "rawResponse" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "Payment_orderId_idx" ON "Payment" ("orderId");

CREATE INDEX IF NOT EXISTS "Payment_noTransaksi_idx" ON "Payment" ("noTransaksi");

CREATE INDEX IF NOT EXISTS "Payment_status_idx" ON "Payment" ("status");

CREATE TABLE IF NOT EXISTS "PesananPickup" (
  "id" SERIAL PRIMARY KEY,
  "noOrder" TEXT NOT NULL UNIQUE,
  "namaPemesan" TEXT NOT NULL,
  "noTelepon" TEXT NOT NULL,
  "alamat" TEXT NOT NULL,
  "patokan" TEXT,
  "kelurahan" TEXT,
  "kecamatan" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "kategoriPickupId" INTEGER NOT NULL,
  "estimasiMuatan" TEXT NOT NULL,
  "fotoSampah" TEXT,
  "tanggalJemput" TIMESTAMP(3) NOT NULL,
  "waktuJemput" TEXT,
  "estimasiBiaya" DOUBLE PRECISION NOT NULL,
  "biayaFinal" DOUBLE PRECISION,
  "biayaTambahan" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "diskon" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "alasanPenyesuaianHarga" TEXT,
  "metodeBayar" TEXT NOT NULL DEFAULT 'cod',
  "metodeBayarAktual" TEXT,
  "statusBayar" TEXT NOT NULL DEFAULT 'belum_bayar',
  "setoranStatus" TEXT NOT NULL DEFAULT 'belum_disetor',
  "jumlahDibayar" DOUBLE PRECISION,
  "kembalian" DOUBLE PRECISION,
  "buktiBayar" TEXT,
  "verifiedPaymentAt" TIMESTAMP(3),
  "verifiedPaymentById" INTEGER,
  "cashSettledAt" TIMESTAMP(3),
  "cashSettledById" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'menunggu_konfirmasi',
  "catatanPetugas" TEXT,
  "fotoSelesai" TEXT,
  "lastForwardedAt" TIMESTAMP(3),
  "lastForwardedTo" TEXT,
  "petugasId" INTEGER,
  "kendaraanId" INTEGER,
  "pelangganId" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "selesaiAt" TIMESTAMP(3),
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "PesananPickup_status_tanggalJemput_idx" ON "PesananPickup" ("status", "tanggalJemput");

CREATE INDEX IF NOT EXISTS "PesananPickup_noTelepon_idx" ON "PesananPickup" ("noTelepon");

CREATE INDEX IF NOT EXISTS "PesananPickup_petugasId_idx" ON "PesananPickup" ("petugasId");

CREATE INDEX IF NOT EXISTS "PesananPickup_kategoriPickupId_idx" ON "PesananPickup" ("kategoriPickupId");

CREATE INDEX IF NOT EXISTS "PesananPickup_tenantId_idx" ON "PesananPickup" ("tenantId");

CREATE INDEX IF NOT EXISTS "PesananPickup_tenantId_status_tanggalJemput_idx" ON "PesananPickup" ("tenantId", "status", "tanggalJemput");

CREATE INDEX IF NOT EXISTS "PesananPickup_tenantId_statusBayar_setoranStatus_idx" ON "PesananPickup" ("tenantId", "statusBayar", "setoranStatus");

CREATE TABLE IF NOT EXISTS "Product" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "sellerId" INTEGER NOT NULL,
  "categoryId" INTEGER NOT NULL,
  "nama" TEXT NOT NULL,
  "slug" TEXT NOT NULL UNIQUE,
  "deskripsi" TEXT NOT NULL,
  "harga" DOUBLE PRECISION NOT NULL,
  "stok" INTEGER NOT NULL DEFAULT 0,
  "satuan" TEXT NOT NULL DEFAULT 'pcs',
  "beratGram" INTEGER NOT NULL DEFAULT 1000,
  "status" TEXT NOT NULL DEFAULT 'aktif',
  "rating" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
  "terjual" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "Product_sellerId_status_idx" ON "Product" ("sellerId", "status");

CREATE INDEX IF NOT EXISTS "Product_categoryId_status_idx" ON "Product" ("categoryId", "status");

CREATE INDEX IF NOT EXISTS "Product_status_createdAt_idx" ON "Product" ("status", "createdAt");

CREATE INDEX IF NOT EXISTS "Product_slug_idx" ON "Product" ("slug");

CREATE TABLE IF NOT EXISTS "ProductImage" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "productId" INTEGER NOT NULL,
  "url" TEXT NOT NULL,
  "urutan" INTEGER NOT NULL DEFAULT 0,
  "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "ProductImage_productId_urutan_idx" ON "ProductImage" ("productId", "urutan");

CREATE TABLE IF NOT EXISTS "Produk" (
  "id" SERIAL PRIMARY KEY,
  "nama" TEXT NOT NULL,
  "slug" TEXT NOT NULL UNIQUE,
  "kategori" TEXT NOT NULL,
  "harga" DOUBLE PRECISION NOT NULL,
  "stok" INTEGER NOT NULL DEFAULT 0,
  "satuan" TEXT NOT NULL DEFAULT 'sak',
  "beratGram" INTEGER NOT NULL DEFAULT 1000,
  "deskripsi" TEXT NOT NULL,
  "foto" TEXT,
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "Produk_kategori_aktif_idx" ON "Produk" ("kategori", "aktif");

CREATE INDEX IF NOT EXISTS "Produk_tenantId_idx" ON "Produk" ("tenantId");

CREATE TABLE IF NOT EXISTS "SellerOrder" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "noSubOrder" TEXT NOT NULL UNIQUE,
  "orderId" INTEGER NOT NULL,
  "sellerId" INTEGER NOT NULL,
  "totalHarga" DOUBLE PRECISION NOT NULL,
  "ongkir" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'pending_payment',
  "catatanSeller" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "SellerOrder_orderId_idx" ON "SellerOrder" ("orderId");

CREATE INDEX IF NOT EXISTS "SellerOrder_sellerId_status_idx" ON "SellerOrder" ("sellerId", "status");

CREATE INDEX IF NOT EXISTS "SellerOrder_noSubOrder_idx" ON "SellerOrder" ("noSubOrder");

CREATE TABLE IF NOT EXISTS "SellerProfile" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "userId" INTEGER NOT NULL UNIQUE,
  "namaToko" TEXT NOT NULL,
  "slug" TEXT NOT NULL UNIQUE,
  "deskripsi" TEXT,
  "logo" TEXT,
  "banner" TEXT,
  "alamat" TEXT NOT NULL,
  "kelurahan" TEXT,
  "kecamatan" TEXT,
  "kota" TEXT NOT NULL DEFAULT 'Kota Depok',
  "noTelepon" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "bankNama" TEXT,
  "bankRekening" TEXT,
  "bankAtasNama" TEXT,
  "saldo" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "rating" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "SellerProfile_status_createdAt_idx" ON "SellerProfile" ("status", "createdAt");

CREATE INDEX IF NOT EXISTS "SellerProfile_slug_idx" ON "SellerProfile" ("slug");

CREATE TABLE IF NOT EXISTS "Shipment" (
  "id" SERIAL PRIMARY KEY,
  "uuid" TEXT NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  "sellerOrderId" INTEGER NOT NULL UNIQUE,
  "kurirNama" TEXT NOT NULL DEFAULT 'Kurir Toko',
  "noResi" TEXT,
  "ongkir" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "estimasiTiba" TEXT,
  "status" TEXT NOT NULL DEFAULT 'menunggu_dikirim',
  "dikirimAt" TIMESTAMP(3),
  "diterimaAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "Shipment_status_idx" ON "Shipment" ("status");

CREATE INDEX IF NOT EXISTS "Shipment_noResi_idx" ON "Shipment" ("noResi");

CREATE TABLE IF NOT EXISTS "Tenant" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "slug" TEXT NOT NULL UNIQUE,
  "namaMitra" TEXT NOT NULL,
  "penanggungJawab" TEXT,
  "noTelepon" TEXT,
  "email" TEXT,
  "alamat" TEXT,
  "kota" TEXT DEFAULT 'Depok',
  "kecamatanUtama" TEXT,
  "provinsi" TEXT DEFAULT 'Jawa Barat',
  "tipePengelola" TEXT NOT NULL DEFAULT 'tps3r',
  "status" TEXT NOT NULL DEFAULT 'aktif',
  "paketLangganan" TEXT NOT NULL DEFAULT 'kemitraan_depok',
  "dbConnectionString" TEXT,
  "dbSchemaName" TEXT,
  "customDomain" TEXT UNIQUE,
  "subdomain" TEXT UNIQUE,
  "logoUrl" TEXT,
  "warnaTema" TEXT DEFAULT '#059669',
  "fiturAktif" TEXT,
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "Tenant_slug_idx" ON "Tenant" ("slug");

CREATE INDEX IF NOT EXISTS "Tenant_customDomain_idx" ON "Tenant" ("customDomain");

CREATE INDEX IF NOT EXISTS "Tenant_subdomain_idx" ON "Tenant" ("subdomain");

CREATE INDEX IF NOT EXISTS "Tenant_status_idx" ON "Tenant" ("status");

CREATE TABLE IF NOT EXISTS "TenantDomain" (
  "id" SERIAL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "domain" TEXT NOT NULL UNIQUE,
  "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "isVerified" BOOLEAN NOT NULL DEFAULT true,
  "sslStatus" TEXT NOT NULL DEFAULT 'active',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "TenantDomain_domain_idx" ON "TenantDomain" ("domain");

CREATE INDEX IF NOT EXISTS "TenantDomain_tenantId_idx" ON "TenantDomain" ("tenantId");

CREATE TABLE IF NOT EXISTS "TenantLedger" (
  "id" SERIAL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "pembayaranId" INTEGER,
  "tipe" TEXT NOT NULL,
  "sumberAkuisisi" TEXT,
  "komisiPersen" DOUBLE PRECISION,
  "nominalGross" DOUBLE PRECISION NOT NULL,
  "feeGateway" DOUBLE PRECISION NOT NULL,
  "feePlatform" DOUBLE PRECISION NOT NULL,
  "nominalNet" DOUBLE PRECISION NOT NULL,
  "saldoSetelah" DOUBLE PRECISION NOT NULL,
  "keterangan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "TenantLedger_tenantId_createdAt_idx" ON "TenantLedger" ("tenantId", "createdAt");

CREATE TABLE IF NOT EXISTS "TenantPaymentConfig" (
  "id" SERIAL PRIMARY KEY,
  "tenantId" TEXT NOT NULL UNIQUE,
  "gatewayMode" TEXT NOT NULL DEFAULT 'centralized_pool',
  "merchantCode" TEXT,
  "apiKey" TEXT,
  "feeBearerPolicy" TEXT NOT NULL DEFAULT 'hybrid',
  "adminFeeQris" DOUBLE PRECISION NOT NULL DEFAULT 1500,
  "adminFeeVa" DOUBLE PRECISION NOT NULL DEFAULT 3500,
  "adminFeeEwallet" DOUBLE PRECISION NOT NULL DEFAULT 2000,
  "platformFeeNominal" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "platformFeeRate" DOUBLE PRECISION NOT NULL DEFAULT 10,
  "commissionRateWastepay" DOUBLE PRECISION NOT NULL DEFAULT 10,
  "commissionRateMitra" DOUBLE PRECISION NOT NULL DEFAULT 5,
  "bankName" TEXT,
  "bankAccountNumber" TEXT,
  "bankAccountHolder" TEXT,
  "payoutSchedule" TEXT NOT NULL DEFAULT 'weekly',
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "TenantPaymentConfig_tenantId_idx" ON "TenantPaymentConfig" ("tenantId");

CREATE TABLE IF NOT EXISTS "TenantPayout" (
  "id" SERIAL PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "nomorBatch" TEXT NOT NULL UNIQUE,
  "totalNominal" DOUBLE PRECISION NOT NULL,
  "biayaTransfer" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "nominalDiterima" DOUBLE PRECISION NOT NULL,
  "bankTujuan" TEXT NOT NULL,
  "rekeningTujuan" TEXT NOT NULL,
  "namaPenerima" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'proses',
  "buktiTransfer" TEXT,
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "TenantPayout_tenantId_idx" ON "TenantPayout" ("tenantId");

CREATE INDEX IF NOT EXISTS "TenantPayout_status_idx" ON "TenantPayout" ("status");

CREATE TABLE IF NOT EXISTS "TenantQuotaUsage" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "tenantId" TEXT NOT NULL UNIQUE,
  "kuotaBulanan" INTEGER NOT NULL DEFAULT 1000,
  "kuotaTopup" INTEGER NOT NULL DEFAULT 0,
  "pesanTerkirim" INTEGER NOT NULL DEFAULT 0,
  "pesanGagal" INTEGER NOT NULL DEFAULT 0,
  "overdraftUsed" INTEGER NOT NULL DEFAULT 0,
  "biayaPerPesanOverage" DOUBLE PRECISION NOT NULL DEFAULT 150,
  "periodeMulai" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "periodeBerakhir" TIMESTAMP(3) NOT NULL,
  "alert80SentAt" TIMESTAMP(3),
  "alert100SentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "TenantQuotaUsage_tenantId_idx" ON "TenantQuotaUsage" ("tenantId");

CREATE INDEX IF NOT EXISTS "TenantQuotaUsage_periodeBerakhir_idx" ON "TenantQuotaUsage" ("periodeBerakhir");

CREATE TABLE IF NOT EXISTS "TenantWhatsAppConfig" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "tenantId" TEXT NOT NULL UNIQUE,
  "gatewayMode" TEXT NOT NULL DEFAULT 'dedicated_mitra',
  "provider" TEXT NOT NULL DEFAULT 'fonnte',
  "waNumber1" TEXT,
  "waApiKey1" TEXT,
  "waLabel1" TEXT DEFAULT 'Nomor Utama (Bot & Tagihan)',
  "waNumber2" TEXT,
  "waApiKey2" TEXT,
  "waLabel2" TEXT DEFAULT 'Nomor CS & Pengaduan',
  "adminPhone" TEXT,
  "ownerPhone" TEXT,
  "waGroupTagihan" TEXT,
  "waGroupPengaduan" TEXT,
  "blastDelayMs" INTEGER NOT NULL DEFAULT 1500,
  "autoSendEnabled" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "TenantWhatsAppConfig_tenantId_idx" ON "TenantWhatsAppConfig" ("tenantId");

CREATE INDEX IF NOT EXISTS "TenantWhatsAppConfig_waNumber1_idx" ON "TenantWhatsAppConfig" ("waNumber1");

CREATE INDEX IF NOT EXISTS "TenantWhatsAppConfig_waNumber2_idx" ON "TenantWhatsAppConfig" ("waNumber2");

CREATE TABLE IF NOT EXISTS "TitikTransit" (
  "id" SERIAL PRIMARY KEY,
  "nama" TEXT NOT NULL,
  "alamat" TEXT,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "TitikTransit_tenantId_idx" ON "TitikTransit" ("tenantId");

CREATE TABLE IF NOT EXISTS "Zona" (
  "id" SERIAL PRIMARY KEY,
  "nama" TEXT NOT NULL,
  "keterangan" TEXT,
  "warna" TEXT,
  "kelurahanId" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  "tenantId" TEXT
);

CREATE INDEX IF NOT EXISTS "Zona_kelurahanId_idx" ON "Zona" ("kelurahanId");

CREATE INDEX IF NOT EXISTS "Zona_deletedAt_idx" ON "Zona" ("deletedAt");

CREATE INDEX IF NOT EXISTS "Zona_tenantId_idx" ON "Zona" ("tenantId");

CREATE TABLE IF NOT EXISTS "ZonaPetugas" (
  "id" SERIAL PRIMARY KEY,
  "zonaId" INTEGER NOT NULL,
  "petugasId" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS "ZonaPetugas_zonaId_petugasId_key" ON "ZonaPetugas" ("zonaId", "petugasId");

CREATE INDEX IF NOT EXISTS "ZonaPetugas_petugasId_idx" ON "ZonaPetugas" ("petugasId");

CREATE INDEX IF NOT EXISTS "ZonaPetugas_tenantId_idx" ON "ZonaPetugas" ("tenantId");
