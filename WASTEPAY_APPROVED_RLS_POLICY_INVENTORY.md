# WASTEPAY_APPROVED_RLS_POLICY_INVENTORY.md

**LOCAL VALIDATION ONLY — OBSERVED ON DISPOSABLE POSTGRESQL 18.7 AFTER PHASE 6 REMEDIATION SQL `01`–`05`**

- **Expected Tables in `wastepay_data`:** `68` (`65` Prisma models + `_RuteKelurahans` + `_RuteZonas` + `_prisma_migrations`)
- **Total Approved Policies in `pg_policies`:** `180` (`179` on `wastepay_data`, `1` on `wastepay_authz.cutover_receipt`)
- **Legacy `tenant_isolation_policy` Count:** `0` (remediated and removed by `01_P0_01_RLS_POLICY_REMEDIATION.sql`; admission fails closed if reintroduced)
- **Default-Deny Tables (0 runtime policies, RLS + FORCE RLS enabled):** `14` tables (e.g., `_RuteKelurahans`, `_RuteZonas`, `Cart`, `CartItem`, `Category`, `KecamatanQuota`, `Kelurahan`, `LiburSementara`, `Occupancy` / join & admin-only tables with no runtime `SELECT` policy remain default-deny)

## 1. Complete 68-Table Ownership, RLS & FORCE RLS Inventory (`wastepay_data`)

| # | Table (`wastepay_data`) | Owner | RLS | FORCE RLS | Policy Count |
|---|---|---|---|---|---|
| 1 | `Absensi` | `wastepay_migration` | `True` | `True` | 2 |
| 2 | `Artikel` | `wastepay_migration` | `True` | `True` | 2 |
| 3 | `AuditLog` | `wastepay_migration` | `True` | `True` | 2 |
| 4 | `Cart` | `wastepay_migration` | `True` | `True` | 0 |
| 5 | `CartItem` | `wastepay_migration` | `True` | `True` | 0 |
| 6 | `Category` | `wastepay_migration` | `True` | `True` | 0 |
| 7 | `ChatPesan` | `wastepay_migration` | `True` | `True` | 2 |
| 8 | `DuitkuTransaction` | `wastepay_migration` | `True` | `True` | 2 |
| 9 | `Estate` | `wastepay_migration` | `True` | `True` | 4 |
| 10 | `EstateArea` | `wastepay_migration` | `True` | `True` | 4 |
| 11 | `House` | `wastepay_migration` | `True` | `True` | 10 |
| 12 | `Jadwal` | `wastepay_migration` | `True` | `True` | 6 |
| 13 | `KategoriPickup` | `wastepay_migration` | `True` | `True` | 2 |
| 14 | `KategoriTarif` | `wastepay_migration` | `True` | `True` | 4 |
| 15 | `KecamatanQuota` | `wastepay_migration` | `True` | `True` | 0 |
| 16 | `Kelurahan` | `wastepay_migration` | `True` | `True` | 0 |
| 17 | `Kendaraan` | `wastepay_migration` | `True` | `True` | 2 |
| 18 | `KlaimPetugas` | `wastepay_migration` | `True` | `True` | 2 |
| 19 | `Komplain` | `wastepay_migration` | `True` | `True` | 2 |
| 20 | `LiburSementara` | `wastepay_migration` | `True` | `True` | 2 |
| 21 | `LokasiKendaraan` | `wastepay_migration` | `True` | `True` | 2 |
| 22 | `LokasiPetugas` | `wastepay_migration` | `True` | `True` | 2 |
| 23 | `MarketplaceOrder` | `wastepay_migration` | `True` | `True` | 2 |
| 24 | `MarketplaceOrderItem` | `wastepay_migration` | `True` | `True` | 2 |
| 25 | `MitraRegistration` | `wastepay_migration` | `True` | `True` | 2 |
| 26 | `Notifikasi` | `wastepay_migration` | `True` | `True` | 2 |
| 27 | `Occupancy` | `wastepay_migration` | `True` | `True` | 4 |
| 28 | `Order` | `wastepay_migration` | `True` | `True` | 0 |
| 29 | `OrderItem` | `wastepay_migration` | `True` | `True` | 0 |
| 30 | `Paket` | `wastepay_migration` | `True` | `True` | 4 |
| 31 | `Payment` | `wastepay_migration` | `True` | `True` | 0 |
| 32 | `Pelanggan` | `wastepay_migration` | `True` | `True` | 12 |
| 33 | `Pembayaran` | `wastepay_migration` | `True` | `True` | 6 |
| 34 | `Pengangkutan` | `wastepay_migration` | `True` | `True` | 8 |
| 35 | `Pengaturan` | `wastepay_migration` | `True` | `True` | 2 |
| 36 | `Pengeluaran` | `wastepay_migration` | `True` | `True` | 2 |
| 37 | `Pengumuman` | `wastepay_migration` | `True` | `True` | 2 |
| 38 | `PesananPickup` | `wastepay_migration` | `True` | `True` | 2 |
| 39 | `Petugas` | `wastepay_migration` | `True` | `True` | 8 |
| 40 | `Product` | `wastepay_migration` | `True` | `True` | 0 |
| 41 | `ProductImage` | `wastepay_migration` | `True` | `True` | 0 |
| 42 | `Produk` | `wastepay_migration` | `True` | `True` | 2 |
| 43 | `Rekonsiliasi` | `wastepay_migration` | `True` | `True` | 2 |
| 44 | `Rute` | `wastepay_migration` | `True` | `True` | 6 |
| 45 | `SellerOrder` | `wastepay_migration` | `True` | `True` | 0 |
| 46 | `SellerProfile` | `wastepay_migration` | `True` | `True` | 0 |
| 47 | `Shipment` | `wastepay_migration` | `True` | `True` | 0 |
| 48 | `ShopeeAffiliateProduct` | `wastepay_migration` | `True` | `True` | 2 |
| 49 | `Tagihan` | `wastepay_migration` | `True` | `True` | 8 |
| 50 | `Tenant` | `wastepay_migration` | `True` | `True` | 6 |
| 51 | `TenantDomain` | `wastepay_migration` | `True` | `True` | 4 |
| 52 | `TenantKecamatanAllocation` | `wastepay_migration` | `True` | `True` | 2 |
| 53 | `TenantLedger` | `wastepay_migration` | `True` | `True` | 2 |
| 54 | `TenantMembership` | `wastepay_migration` | `True` | `True` | 4 |
| 55 | `TenantPaymentConfig` | `wastepay_migration` | `True` | `True` | 2 |
| 56 | `TenantPayout` | `wastepay_migration` | `True` | `True` | 2 |
| 57 | `TenantQuotaUsage` | `wastepay_migration` | `True` | `True` | 2 |
| 58 | `TenantSubscription` | `wastepay_migration` | `True` | `True` | 2 |
| 59 | `TenantWhatsAppConfig` | `wastepay_migration` | `True` | `True` | 2 |
| 60 | `TitikTransit` | `wastepay_migration` | `True` | `True` | 2 |
| 61 | `Tpa` | `wastepay_migration` | `True` | `True` | 2 |
| 62 | `User` | `wastepay_migration` | `True` | `True` | 4 |
| 63 | `Wilayah` | `wastepay_migration` | `True` | `True` | 4 |
| 64 | `Zona` | `wastepay_migration` | `True` | `True` | 4 |
| 65 | `ZonaPetugas` | `wastepay_migration` | `True` | `True` | 4 |
| 66 | `_RuteKelurahans` | `wastepay_migration` | `True` | `True` | 0 |
| 67 | `_RuteZonas` | `wastepay_migration` | `True` | `True` | 0 |
| 68 | `_prisma_migrations` | `wastepay_migration` | `True` | `True` | 1 |

## 2. Complete Approved `pg_policy` Inventory (`180` Policies)

| Table | Policy Name | Cmd | Permissive | Applicable Roles | `USING` Expression | `WITH CHECK` |
|---|---|---|---|---|---|---|
| `cutover_receipt` | `wp_receipt_read` | `SELECT` | `PERMISSIVE` | `wastepay_admin,wastepay_app_runtime,wastepay_authorizer,wastepay_cashier_read,wastepay_core,wastepay_customer_read,wastepay_driver_read,wastepay_identity,wastepay_operations_read,wastepay_worker` | `((policy_version = 'p0-managed-readonly-v3'::text) AND (schema_name = 'wastepay_data'::text))` | `NULL` |
| `Absensi` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Absensi` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Artikel` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Artikel` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `AuditLog` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `AuditLog` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `ChatPesan` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `ChatPesan` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `DuitkuTransaction` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `DuitkuTransaction` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Estate` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_estate((id)::text))` | `NULL` |
| `Estate` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_estate((id)::text))` | `NULL` |
| `Estate` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Estate` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `EstateArea` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_estatearea((id)::text))` | `NULL` |
| `EstateArea` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_estatearea((id)::text))` | `NULL` |
| `EstateArea` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `EstateArea` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `House` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_house((id)::text))` | `NULL` |
| `House` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_house((id)::text))` | `NULL` |
| `House` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `House` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `House` | `wp_cashier_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_cashier_read` | `((wastepay_authz.actor_role() = 'kasir'::text) AND ("estateId" = wastepay_authz.context_int('app.current_estate_id'::text)) AND wastepay_authz.row_house((id)::text))` | `NULL` |
| `House` | `wp_cashier_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_cashier_read` | `((wastepay_authz.actor_role() = 'kasir'::text) AND ("estateId" = wastepay_authz.context_int('app.current_estate_id'::text)) AND wastepay_authz.row_house((id)::text))` | `NULL` |
| `House` | `wp_driver_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND (EXISTS ( SELECT 1    FROM wastepay_data."Pelanggan" p   WHERE (p."houseId" = "House".id))) AND wastepay_authz.row_house((id)::text))` | `NULL` |
| `House` | `wp_driver_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND (EXISTS ( SELECT 1    FROM wastepay_data."Pelanggan" p   WHERE (p."houseId" = "House".id))) AND wastepay_authz.row_house((id)::text))` | `NULL` |
| `House` | `wp_operations_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_operations_read` | `((wastepay_authz.actor_role() = 'operasional'::text) AND ("estateId" = wastepay_authz.context_int('app.current_estate_id'::text)) AND wastepay_authz.row_house((id)::text))` | `NULL` |
| `House` | `wp_operations_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_operations_read` | `((wastepay_authz.actor_role() = 'operasional'::text) AND ("estateId" = wastepay_authz.context_int('app.current_estate_id'::text)) AND wastepay_authz.row_house((id)::text))` | `NULL` |
| `Jadwal` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_jadwal((id)::text))` | `NULL` |
| `Jadwal` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_jadwal((id)::text))` | `NULL` |
| `Jadwal` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Jadwal` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Jadwal` | `wp_driver_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND (EXISTS ( SELECT 1    FROM wastepay_data."Pengangkutan" x   WHERE (x."jadwalId" = "Jadwal".id))) AND wastepay_authz.row_jadwal((id)::text))` | `NULL` |
| `Jadwal` | `wp_driver_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND (EXISTS ( SELECT 1    FROM wastepay_data."Pengangkutan" x   WHERE (x."jadwalId" = "Jadwal".id))) AND wastepay_authz.row_jadwal((id)::text))` | `NULL` |
| `KategoriPickup` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `KategoriPickup` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `KategoriTarif` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_kategoritarif((id)::text))` | `NULL` |
| `KategoriTarif` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_kategoritarif((id)::text))` | `NULL` |
| `KategoriTarif` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `KategoriTarif` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Kendaraan` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Kendaraan` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `KlaimPetugas` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `KlaimPetugas` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Komplain` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Komplain` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `LiburSementara` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `LiburSementara` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `LokasiKendaraan` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `LokasiKendaraan` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `LokasiPetugas` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `LokasiPetugas` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `MarketplaceOrder` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `MarketplaceOrder` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `MarketplaceOrderItem` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `MarketplaceOrderItem` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `MitraRegistration` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `MitraRegistration` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Notifikasi` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Notifikasi` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Occupancy` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_occupancy((id)::text))` | `NULL` |
| `Occupancy` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_occupancy((id)::text))` | `NULL` |
| `Occupancy` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Occupancy` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Paket` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_paket((id)::text))` | `NULL` |
| `Paket` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_paket((id)::text))` | `NULL` |
| `Paket` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Paket` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pelanggan` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pelanggan` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pelanggan` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pelanggan` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pelanggan` | `wp_cashier_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_cashier_read` | `((wastepay_authz.actor_role() = 'kasir'::text) AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pelanggan` | `wp_cashier_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_cashier_read` | `((wastepay_authz.actor_role() = 'kasir'::text) AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pelanggan` | `wp_customer_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_customer_read` | `((wastepay_authz.actor_role() = 'pelanggan'::text) AND (id = wastepay_authz.context_int('app.actor_customer_id'::text)) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pelanggan` | `wp_customer_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_customer_read` | `((wastepay_authz.actor_role() = 'pelanggan'::text) AND (id = wastepay_authz.context_int('app.actor_customer_id'::text)) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pelanggan` | `wp_driver_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND wastepay_authz.driver_task(NULL::integer, id) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pelanggan` | `wp_driver_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND wastepay_authz.driver_task(NULL::integer, id) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pelanggan` | `wp_operations_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_operations_read` | `((wastepay_authz.actor_role() = 'operasional'::text) AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pelanggan` | `wp_operations_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_operations_read` | `((wastepay_authz.actor_role() = 'operasional'::text) AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan((id)::text))` | `NULL` |
| `Pembayaran` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_pembayaran((id)::text))` | `NULL` |
| `Pembayaran` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_pembayaran((id)::text))` | `NULL` |
| `Pembayaran` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pembayaran` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pembayaran` | `wp_cashier_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_cashier_read` | `((wastepay_authz.actor_role() = 'kasir'::text) AND wastepay_authz.customer_in_estate("pelangganId") AND (EXISTS ( SELECT 1    FROM wastepay_data."Tagihan" b   WHERE ((b.id = "Pembayaran"."tagihanId") AND (b."pelangganId" = "Pembayaran"."pelangganId")))) AND wastepay_authz.row_pembayaran((id)::text))` | `NULL` |
| `Pembayaran` | `wp_cashier_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_cashier_read` | `((wastepay_authz.actor_role() = 'kasir'::text) AND wastepay_authz.customer_in_estate("pelangganId") AND (EXISTS ( SELECT 1    FROM wastepay_data."Tagihan" b   WHERE ((b.id = "Pembayaran"."tagihanId") AND (b."pelangganId" = "Pembayaran"."pelangganId")))) AND wastepay_authz.row_pembayaran((id)::text))` | `NULL` |
| `Pengangkutan` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_pengangkutan((id)::text))` | `NULL` |
| `Pengangkutan` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_pengangkutan((id)::text))` | `NULL` |
| `Pengangkutan` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pengangkutan` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pengangkutan` | `wp_driver_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND wastepay_authz.driver_task(id, "pelangganId") AND wastepay_authz.row_pengangkutan((id)::text))` | `NULL` |
| `Pengangkutan` | `wp_driver_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND wastepay_authz.driver_task(id, "pelangganId") AND wastepay_authz.row_pengangkutan((id)::text))` | `NULL` |
| `Pengangkutan` | `wp_operations_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_operations_read` | `((wastepay_authz.actor_role() = 'operasional'::text) AND wastepay_authz.customer_in_estate("pelangganId") AND wastepay_authz.row_pengangkutan((id)::text))` | `NULL` |
| `Pengangkutan` | `wp_operations_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_operations_read` | `((wastepay_authz.actor_role() = 'operasional'::text) AND wastepay_authz.customer_in_estate("pelangganId") AND wastepay_authz.row_pengangkutan((id)::text))` | `NULL` |
| `Pengaturan` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pengaturan` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pengeluaran` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pengeluaran` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pengumuman` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Pengumuman` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `PesananPickup` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `PesananPickup` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Petugas` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_petugas((id)::text))` | `NULL` |
| `Petugas` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_petugas((id)::text))` | `NULL` |
| `Petugas` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Petugas` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Petugas` | `wp_driver_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND ("userId" = wastepay_authz.context_int('app.actor_user_id'::text)) AND wastepay_authz.row_petugas((id)::text))` | `NULL` |
| `Petugas` | `wp_driver_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND ("userId" = wastepay_authz.context_int('app.actor_user_id'::text)) AND wastepay_authz.row_petugas((id)::text))` | `NULL` |
| `Petugas` | `wp_identity_allow` | `SELECT` | `PERMISSIVE` | `wastepay_identity` | `true` | `NULL` |
| `Petugas` | `wp_identity_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_identity` | `true` | `NULL` |
| `Produk` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Produk` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Rekonsiliasi` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Rekonsiliasi` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Rute` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_rute((id)::text))` | `NULL` |
| `Rute` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_rute((id)::text))` | `NULL` |
| `Rute` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Rute` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Rute` | `wp_driver_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND (EXISTS ( SELECT 1    FROM wastepay_data."Jadwal" j   WHERE (j."ruteId" = "Rute".id))) AND wastepay_authz.row_rute((id)::text))` | `NULL` |
| `Rute` | `wp_driver_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_driver_read` | `((wastepay_authz.actor_role() = 'petugas'::text) AND (EXISTS ( SELECT 1    FROM wastepay_data."Jadwal" j   WHERE (j."ruteId" = "Rute".id))) AND wastepay_authz.row_rute((id)::text))` | `NULL` |
| `ShopeeAffiliateProduct` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `ShopeeAffiliateProduct` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Tagihan` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_tagihan((id)::text))` | `NULL` |
| `Tagihan` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_tagihan((id)::text))` | `NULL` |
| `Tagihan` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Tagihan` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Tagihan` | `wp_cashier_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_cashier_read` | `((wastepay_authz.actor_role() = 'kasir'::text) AND wastepay_authz.customer_in_estate("pelangganId") AND (("houseId" IS NULL) OR (EXISTS ( SELECT 1    FROM wastepay_data."House" h   WHERE ((h.id = "Tagihan"."houseId") AND (h."estateId" = wastepay_authz.context_int('app.current_estate_id'::text)))))) AND wastepay_authz.row_tagihan((id)::text))` | `NULL` |
| `Tagihan` | `wp_cashier_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_cashier_read` | `((wastepay_authz.actor_role() = 'kasir'::text) AND wastepay_authz.customer_in_estate("pelangganId") AND (("houseId" IS NULL) OR (EXISTS ( SELECT 1    FROM wastepay_data."House" h   WHERE ((h.id = "Tagihan"."houseId") AND (h."estateId" = wastepay_authz.context_int('app.current_estate_id'::text)))))) AND wastepay_authz.row_tagihan((id)::text))` | `NULL` |
| `Tagihan` | `wp_customer_read_allow` | `SELECT` | `PERMISSIVE` | `wastepay_customer_read` | `((wastepay_authz.actor_role() = 'pelanggan'::text) AND ("pelangganId" = wastepay_authz.context_int('app.actor_customer_id'::text)) AND wastepay_authz.row_tagihan((id)::text))` | `NULL` |
| `Tagihan` | `wp_customer_read_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_customer_read` | `((wastepay_authz.actor_role() = 'pelanggan'::text) AND ("pelangganId" = wastepay_authz.context_int('app.actor_customer_id'::text)) AND wastepay_authz.row_tagihan((id)::text))` | `NULL` |
| `Tenant` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `true` | `NULL` |
| `Tenant` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `true` | `NULL` |
| `Tenant` | `wp_core_allow` | `SELECT` | `PERMISSIVE` | `wastepay_core` | `(wastepay_authz.actor_role() = 'superadmin'::text)` | `NULL` |
| `Tenant` | `wp_core_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_core` | `(wastepay_authz.actor_role() = 'superadmin'::text)` | `NULL` |
| `Tenant` | `wp_identity_allow` | `SELECT` | `PERMISSIVE` | `wastepay_identity` | `true` | `NULL` |
| `Tenant` | `wp_identity_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_identity` | `true` | `NULL` |
| `TenantDomain` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantDomain` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantDomain` | `wp_identity_allow` | `SELECT` | `PERMISSIVE` | `wastepay_identity` | `true` | `NULL` |
| `TenantDomain` | `wp_identity_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_identity` | `true` | `NULL` |
| `TenantKecamatanAllocation` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantKecamatanAllocation` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantLedger` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantLedger` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantMembership` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantMembership` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantMembership` | `wp_identity_allow` | `SELECT` | `PERMISSIVE` | `wastepay_identity` | `true` | `NULL` |
| `TenantMembership` | `wp_identity_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_identity` | `true` | `NULL` |
| `TenantPaymentConfig` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantPaymentConfig` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantPayout` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantPayout` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantQuotaUsage` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantQuotaUsage` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantSubscription` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantSubscription` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantWhatsAppConfig` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TenantWhatsAppConfig` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TitikTransit` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `TitikTransit` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Tpa` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Tpa` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `User` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `User` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `User` | `wp_identity_allow` | `SELECT` | `PERMISSIVE` | `wastepay_identity` | `true` | `NULL` |
| `User` | `wp_identity_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_identity` | `true` | `NULL` |
| `Wilayah` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_wilayah((id)::text))` | `NULL` |
| `Wilayah` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_wilayah((id)::text))` | `NULL` |
| `Wilayah` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Wilayah` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Zona` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_zona((id)::text))` | `NULL` |
| `Zona` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_zona((id)::text))` | `NULL` |
| `Zona` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `Zona` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `ZonaPetugas` | `wp_app_runtime_allow` | `SELECT` | `PERMISSIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_zonapetugas((id)::text))` | `NULL` |
| `ZonaPetugas` | `wp_app_runtime_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_app_runtime` | `((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_zonapetugas((id)::text))` | `NULL` |
| `ZonaPetugas` | `wp_authz_allow` | `SELECT` | `PERMISSIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `ZonaPetugas` | `wp_authz_gate` | `SELECT` | `RESTRICTIVE` | `wastepay_authorizer` | `("tenantId" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))` | `NULL` |
| `_prisma_migrations` | `wp_migration_history` | `ALL` | `PERMISSIVE` | `wastepay_migration` | `true` | `true` |
