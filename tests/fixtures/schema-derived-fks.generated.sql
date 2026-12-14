-- ============================================================================
-- GENERATED FILE — JANGAN EDIT MANUAL
-- ============================================================================
-- FOREIGN KEY untuk tabel schema-derived (52).
--
-- HARUS dijalankan SETELAH:
--   1. schema-derived-tables.generated.sql  (tabel turunan)
--   2. canonical-schema-pg.generated.sql    (migrasi repo)
-- karena sebagian FK menunjuk tabel yang dibuat migrasi (Petugas, User, dst).
--
-- Turunan schema — bukan migrasi kanonik. Hanya untuk pengujian lokal.
-- ============================================================================

ALTER TABLE "Absensi" ADD CONSTRAINT "Absensi_petugasId_fkey" FOREIGN KEY ("petugasId") REFERENCES "Petugas" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "Absensi" ADD CONSTRAINT "Absensi_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChatPesan" ADD CONSTRAINT "ChatPesan_petugasId_fkey" FOREIGN KEY ("petugasId") REFERENCES "Petugas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChatPesan" ADD CONSTRAINT "ChatPesan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ChatPesan" ADD CONSTRAINT "ChatPesan_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KategoriPickup" ADD CONSTRAINT "KategoriPickup_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Kendaraan" ADD CONSTRAINT "Kendaraan_petugasId_fkey" FOREIGN KEY ("petugasId") REFERENCES "Petugas" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "Kendaraan" ADD CONSTRAINT "Kendaraan_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KlaimPetugas" ADD CONSTRAINT "KlaimPetugas_petugasId_fkey" FOREIGN KEY ("petugasId") REFERENCES "Petugas" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "KlaimPetugas" ADD CONSTRAINT "KlaimPetugas_diperiksaById_fkey" FOREIGN KEY ("diperiksaById") REFERENCES "User" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "KlaimPetugas" ADD CONSTRAINT "KlaimPetugas_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LokasiKendaraan" ADD CONSTRAINT "LokasiKendaraan_kendaraanId_fkey" FOREIGN KEY ("kendaraanId") REFERENCES "Kendaraan" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "LokasiKendaraan" ADD CONSTRAINT "LokasiKendaraan_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LokasiPetugas" ADD CONSTRAINT "LokasiPetugas_petugasId_fkey" FOREIGN KEY ("petugasId") REFERENCES "Petugas" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "LokasiPetugas" ADD CONSTRAINT "LokasiPetugas_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketplaceOrder" ADD CONSTRAINT "MarketplaceOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketplaceOrderItem" ADD CONSTRAINT "MarketplaceOrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketplaceOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketplaceOrderItem" ADD CONSTRAINT "MarketplaceOrderItem_produkId_fkey" FOREIGN KEY ("produkId") REFERENCES "Produk" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "MarketplaceOrderItem" ADD CONSTRAINT "MarketplaceOrderItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MitraRegistration" ADD CONSTRAINT "MitraRegistration_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_sellerOrderId_fkey" FOREIGN KEY ("sellerOrderId") REFERENCES "SellerOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PesananPickup" ADD CONSTRAINT "PesananPickup_kategoriPickupId_fkey" FOREIGN KEY ("kategoriPickupId") REFERENCES "KategoriPickup" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "PesananPickup" ADD CONSTRAINT "PesananPickup_petugasId_fkey" FOREIGN KEY ("petugasId") REFERENCES "Petugas" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "PesananPickup" ADD CONSTRAINT "PesananPickup_kendaraanId_fkey" FOREIGN KEY ("kendaraanId") REFERENCES "Kendaraan" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "PesananPickup" ADD CONSTRAINT "PesananPickup_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "Pelanggan" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "PesananPickup" ADD CONSTRAINT "PesananPickup_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Produk" ADD CONSTRAINT "Produk_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SellerOrder" ADD CONSTRAINT "SellerOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SellerOrder" ADD CONSTRAINT "SellerOrder_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile" ("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "SellerProfile" ADD CONSTRAINT "SellerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_sellerOrderId_fkey" FOREIGN KEY ("sellerOrderId") REFERENCES "SellerOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantDomain" ADD CONSTRAINT "TenantDomain_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantLedger" ADD CONSTRAINT "TenantLedger_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantPaymentConfig" ADD CONSTRAINT "TenantPaymentConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantPayout" ADD CONSTRAINT "TenantPayout_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantQuotaUsage" ADD CONSTRAINT "TenantQuotaUsage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantWhatsAppConfig" ADD CONSTRAINT "TenantWhatsAppConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TitikTransit" ADD CONSTRAINT "TitikTransit_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Zona" ADD CONSTRAINT "Zona_kelurahanId_fkey" FOREIGN KEY ("kelurahanId") REFERENCES "Kelurahan" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Zona" ADD CONSTRAINT "Zona_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ZonaPetugas" ADD CONSTRAINT "ZonaPetugas_zonaId_fkey" FOREIGN KEY ("zonaId") REFERENCES "Zona" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ZonaPetugas" ADD CONSTRAINT "ZonaPetugas_petugasId_fkey" FOREIGN KEY ("petugasId") REFERENCES "Petugas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ZonaPetugas" ADD CONSTRAINT "ZonaPetugas_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
