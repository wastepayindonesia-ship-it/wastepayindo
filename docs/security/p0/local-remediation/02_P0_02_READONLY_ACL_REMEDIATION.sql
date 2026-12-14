-- LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
-- Generated/reviewed for Phase 6 local disposable PostgreSQL remediation only.
-- Purpose: Remediate P0-02 effective read-only ACLs (remove DML/sequence/PUBLIC/role escalation privileges).
-- Prerequisites: Disposable local PG; set wastepay.local_remediation = 'local-only-p0'.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

DO $$
BEGIN
  IF current_setting('wastepay.local_remediation', true) IS DISTINCT FROM 'local-only-p0' THEN
    RAISE EXCEPTION 'Refusing execution without wastepay.local_remediation = local-only-p0';
  END IF;
END $$;

REVOKE CREATE ON SCHEMA public, wastepay_data, wastepay_authz FROM PUBLIC;
REVOKE ALL ON SCHEMA wastepay_data FROM PUBLIC;
GRANT USAGE ON SCHEMA wastepay_data TO
  "wastepay_app_runtime","wastepay_identity","wastepay_admin","wastepay_core","wastepay_worker",
  "wastepay_customer_read","wastepay_operations_read","wastepay_cashier_read","wastepay_driver_read",
  "wastepay_authorizer","wastepay_migration";
GRANT CREATE ON SCHEMA wastepay_data TO "wastepay_migration";

-- Revoke ALL privileges on all wastepay_data tables and sequences from PUBLIC and every read-only group
DO $$
DECLARE
  rname text;
  tbl RECORD;
BEGIN
  FOR tbl IN
    SELECT n.nspname, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'wastepay_data' AND c.relkind IN ('r','p')
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM PUBLIC', tbl.nspname, tbl.relname);
    FOREACH rname IN ARRAY ARRAY[
      'anon','authenticated','service_role',
      'wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker',
      'wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read',
      'wastepay_authorizer'
    ]
    LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rname) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM %I', tbl.nspname, tbl.relname, rname);
      END IF;
    END LOOP;
  END LOOP;
  EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA wastepay_data FROM PUBLIC';
  FOREACH rname IN ARRAY ARRAY[
    'anon','authenticated','service_role',
    'wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker',
    'wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read',
    'wastepay_authorizer'
  ]
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rname) THEN
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA wastepay_data FROM %I', rname);
    END IF;
  END LOOP;
END $$;

-- Re-apply approved column-level SELECT grants ONLY
GRANT SELECT ("id","email","password","nama","role","customerId","noTelepon","aktif","tokenVersion","tenantId") ON wastepay_data."User" TO "wastepay_identity";
GRANT SELECT ("id","userId","tenantId","role","aktif","estateId") ON wastepay_data."TenantMembership" TO "wastepay_identity";
GRANT SELECT ("id","slug","namaMitra","status","customDomain","subdomain","logoUrl","warnaTema","fiturAktif","catatan","alamat","kota","email","noTelepon") ON wastepay_data."Tenant" TO "wastepay_identity";
GRANT SELECT ("id","tenantId","domain","isPrimary","isVerified","sslStatus","createdAt","updatedAt") ON wastepay_data."TenantDomain" TO "wastepay_identity";
GRANT SELECT ("id","userId","noTelepon") ON wastepay_data."Petugas" TO "wastepay_identity";
GRANT SELECT ("id","tenantId","customerId","role","aktif") ON wastepay_data."User" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","kelurahanId","zonaId") ON wastepay_data."Wilayah" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","kelurahanId") ON wastepay_data."Zona" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","zonaId","petugasId") ON wastepay_data."ZonaPetugas" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."KategoriTarif" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."Paket" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","houseId","indukKolektifId","wilayahId","kelurahanId","paketId","deletedAt") ON wastepay_data."Pelanggan" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","wilayahId","kelurahanId","userId","aktif","deletedAt") ON wastepay_data."Petugas" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","petugasId") ON wastepay_data."LokasiPetugas" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","petugasId") ON wastepay_data."Kendaraan" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","kendaraanId") ON wastepay_data."LokasiKendaraan" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."TitikTransit" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","wilayahId","kelurahanId","zonaId","kendaraanId","petugasId","aktif") ON wastepay_data."Rute" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","pelangganId","ruteId","aktif") ON wastepay_data."Jadwal" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","pelangganId","houseId") ON wastepay_data."Tagihan" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","tagihanId","pelangganId","verifiedById") ON wastepay_data."Pembayaran" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","pelangganId","petugasId","kendaraanId","jadwalId","zonaId","tpaId","status","tanggal","deletedAt") ON wastepay_data."Pengangkutan" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","pelangganId","resolvedById") ON wastepay_data."Komplain" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","pelangganId") ON wastepay_data."LiburSementara" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","untukWilayahId","createdById") ON wastepay_data."Pengumuman" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","dicatatById") ON wastepay_data."Pengeluaran" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."Tpa" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","userId") ON wastepay_data."AuditLog" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","pelangganId","createdById") ON wastepay_data."Notifikasi" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","userId") ON wastepay_data."Rekonsiliasi" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."Pengaturan" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","pembayaranId") ON wastepay_data."DuitkuTransaction" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","petugasId") ON wastepay_data."Absensi" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","petugasId","diperiksaById") ON wastepay_data."KlaimPetugas" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","petugasId","userId") ON wastepay_data."ChatPesan" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","penulisId") ON wastepay_data."Artikel" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."Produk" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."ShopeeAffiliateProduct" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."MarketplaceOrder" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","orderId","produkId") ON wastepay_data."MarketplaceOrderItem" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."KategoriPickup" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","kategoriPickupId","petugasId","kendaraanId","pelangganId") ON wastepay_data."PesananPickup" TO "wastepay_authorizer";
GRANT SELECT ("id","slug","status") ON wastepay_data."Tenant" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."TenantDomain" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."MitraRegistration" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."TenantWhatsAppConfig" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."TenantQuotaUsage" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."TenantPaymentConfig" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."TenantLedger" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."TenantPayout" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","userId","estateId","role","aktif") ON wastepay_data."TenantMembership" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."TenantSubscription" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","kecamatanQuotaId") ON wastepay_data."TenantKecamatanAllocation" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId") ON wastepay_data."Estate" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","estateId") ON wastepay_data."EstateArea" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","estateId","areaId") ON wastepay_data."House" TO "wastepay_authorizer";
GRANT SELECT ("id","tenantId","houseId","estateId","pelangganId") ON wastepay_data."Occupancy" TO "wastepay_authorizer";
GRANT SELECT ("id","nama","noTelepon","kategori","alamat","rtRw","kodePelanggan","fotoRumah","patokanLokasi","latitude","longitude","koordinatSumber","koordinatAkurasi","penanggungjawab","referal","customTarif","status","catatan","houseId","skemaBayar","indukKolektifId","namaGrupKolektif","kondisiAkun","alasanKendala","terakhirFollowUp","sumberAkuisisi","komisiRate","wilayahId","kelurahanId","paketId","createdAt","updatedAt","deletedAt","tenantId") ON wastepay_data."Pelanggan" TO "wastepay_app_runtime";
GRANT SELECT ("id","tenantId","estateId","areaId","kode","alamat","latitude","longitude","status","createdAt","updatedAt") ON wastepay_data."House" TO "wastepay_app_runtime";
GRANT SELECT ("id","tenantId","kode","nama","alamat","kota","kecamatan","status","catatan","createdAt","updatedAt") ON wastepay_data."Estate" TO "wastepay_app_runtime";
GRANT SELECT ("id","tenantId","estateId","tipe","nama","urutan","createdAt","updatedAt") ON wastepay_data."EstateArea" TO "wastepay_app_runtime";
GRANT SELECT ("id","noInvoice","bulan","tahun","jumlah","denda","status","jatuhTempo","tanggalLunas","keterangan","pelangganId","houseId","createdAt","updatedAt","deletedAt","tenantId") ON wastepay_data."Tagihan" TO "wastepay_app_runtime";
GRANT SELECT ("id","tanggal","jumlah","metode","buktiBayar","status","catatan","tagihanId","pelangganId","verifiedById","createdAt","updatedAt","tenantId") ON wastepay_data."Pembayaran" TO "wastepay_app_runtime";
GRANT SELECT ("id","tanggal","status","volume","berat","jenisSampah","catatan","fotoBukti","latitude","longitude","pelangganId","petugasId","kendaraanId","jadwalId","zonaId","tpaId","createdAt","updatedAt","deletedAt","tenantId") ON wastepay_data."Pengangkutan" TO "wastepay_app_runtime";
GRANT SELECT ("id","nama","noTelepon","foto","email","jabatan","aktif","wilayahId","kelurahanId","userId","createdAt","updatedAt","deletedAt","tenantId") ON wastepay_data."Petugas" TO "wastepay_app_runtime";
GRANT SELECT ("id","hari","jam","aktif","pelangganId","ruteId","createdAt","updatedAt","tenantId") ON wastepay_data."Jadwal" TO "wastepay_app_runtime";
GRANT SELECT ("id","nama","hari","jam","aktif","wilayahId","kelurahanId","zonaId","kendaraanId","petugasId","createdAt","updatedAt","tenantId") ON wastepay_data."Rute" TO "wastepay_app_runtime";
GRANT SELECT ("id","nama","kode","rt","rw","kelurahan","kecamatan","kota","kelurahanId","zonaId","createdAt","updatedAt","tenantId") ON wastepay_data."Wilayah" TO "wastepay_app_runtime";
GRANT SELECT ("id","nama","keterangan","warna","kelurahanId","createdAt","updatedAt","deletedAt","tenantId") ON wastepay_data."Zona" TO "wastepay_app_runtime";
GRANT SELECT ("id","zonaId","petugasId","createdAt","tenantId") ON wastepay_data."ZonaPetugas" TO "wastepay_app_runtime";
GRANT SELECT ("id","tenantId","houseId","estateId","pelangganId","mulai","selesai","status","catatan","createdAt","updatedAt") ON wastepay_data."Occupancy" TO "wastepay_app_runtime";
GRANT SELECT ("id","kategori","label","tarif","deskripsi","createdAt","updatedAt","tenantId") ON wastepay_data."KategoriTarif" TO "wastepay_app_runtime";
GRANT SELECT ("id","kode","nama","harga","deskripsi","createdAt","updatedAt","tenantId") ON wastepay_data."Paket" TO "wastepay_app_runtime";
GRANT SELECT ("id","tenantId","deletedAt") ON wastepay_data."Pelanggan" TO "wastepay_customer_read";
GRANT SELECT ("id","tenantId","pelangganId","houseId","deletedAt","noInvoice","bulan","tahun","jumlah","denda","status","jatuhTempo") ON wastepay_data."Tagihan" TO "wastepay_customer_read";
GRANT SELECT ("id","tenantId","houseId","deletedAt","nama","alamat","kodePelanggan","patokanLokasi","latitude","longitude","fotoRumah","status") ON wastepay_data."Pelanggan" TO "wastepay_operations_read";
GRANT SELECT ("id","tenantId","estateId") ON wastepay_data."House" TO "wastepay_operations_read";
GRANT SELECT ("id","tenantId","houseId","deletedAt","nama","kodePelanggan","status") ON wastepay_data."Pelanggan" TO "wastepay_cashier_read";
GRANT SELECT ("id","tenantId","estateId") ON wastepay_data."House" TO "wastepay_cashier_read";
GRANT SELECT ("id","tenantId","pelangganId","petugasId","jadwalId","deletedAt","status","tanggal") ON wastepay_data."Pengangkutan" TO "wastepay_operations_read";
GRANT SELECT ("id","tenantId","pelangganId","houseId","deletedAt","noInvoice","bulan","tahun","jumlah","denda","status","jatuhTempo") ON wastepay_data."Tagihan" TO "wastepay_cashier_read";
GRANT SELECT ("id","tenantId","tagihanId","pelangganId","status") ON wastepay_data."Pembayaran" TO "wastepay_cashier_read";
GRANT SELECT ("id","tenantId","houseId","deletedAt","nama","alamat","kodePelanggan","patokanLokasi","latitude","longitude","fotoRumah","status") ON wastepay_data."Pelanggan" TO "wastepay_driver_read";
GRANT SELECT ("id","tenantId","pelangganId","petugasId","jadwalId","deletedAt","status","tanggal") ON wastepay_data."Pengangkutan" TO "wastepay_driver_read";
GRANT SELECT ("id","tenantId","userId","aktif","deletedAt") ON wastepay_data."Petugas" TO "wastepay_driver_read";
GRANT SELECT ("id","tenantId","petugasId","aktif") ON wastepay_data."Rute" TO "wastepay_driver_read";
GRANT SELECT ("id","tenantId","pelangganId","ruteId","aktif") ON wastepay_data."Jadwal" TO "wastepay_driver_read";
GRANT SELECT ("id","tenantId","estateId") ON wastepay_data."House" TO "wastepay_driver_read";
GRANT SELECT ("id","slug","namaMitra","status") ON wastepay_data."Tenant" TO "wastepay_core";
COMMIT;
