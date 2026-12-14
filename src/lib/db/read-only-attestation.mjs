// Metadata-only admission query, before an application query receives a client.
// GUC flags are deliberately not authority for role/ownership separation.
export const READONLY_ATTESTATION_SQL = `SELECT
  pg_has_role(current_user,$1,'USAGE')
  AND NOT EXISTS(SELECT 1 FROM pg_roles r WHERE (pg_has_role(current_user,r.oid,'USAGE') OR pg_has_role(current_user,r.oid,'SET')) AND
    (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolname IN
    ('wastepay_migration','wastepay_authorizer','pg_read_all_data','pg_write_all_data','pg_read_server_files','pg_write_server_files','pg_execute_server_program')))
  AND NOT EXISTS(SELECT 1 FROM pg_class c WHERE pg_has_role(current_user,c.relowner,'USAGE'))
  AND NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN ('wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker') AND r.rolname<>$1 AND (pg_has_role(current_user,r.oid,'USAGE') OR pg_has_role(current_user,r.oid,'SET')))
  AND EXISTS(SELECT 1 FROM wastepay_authz.cutover_receipt WHERE policy_version='p0-readonly-v1') AS safe`;

// Separate receipt and physical namespace prevent accidentally admitting an old
// public-schema client against the managed private-schema cutover.
// Hardened v3 attestation for managed private schema (wastepay_data) + p0-managed-readonly-v3 receipt.
// Preserves MANAGED_READONLY_ATTESTATION_SQL (v2) semantics without silently changing p0-managed-readonly-v2.
const EXPECTED_WASTEPAY_DATA_TABLES = [
  'Absensi', 'Artikel', 'AuditLog', 'Cart', 'CartItem', 'Category', 'ChatPesan', 'DuitkuTransaction',
  'Estate', 'EstateArea', 'House', 'Jadwal', 'KategoriPickup', 'KategoriTarif', 'KecamatanQuota',
  'Kelurahan', 'Kendaraan', 'KlaimPetugas', 'Komplain', 'LiburSementara', 'LokasiKendaraan',
  'LokasiPetugas', 'MarketplaceOrder', 'MarketplaceOrderItem', 'MitraRegistration', 'Notifikasi',
  'Occupancy', 'Order', 'OrderItem', 'Paket', 'Payment', 'Pelanggan', 'Pembayaran', 'Pengangkutan',
  'Pengaturan', 'Pengeluaran', 'Pengumuman', 'PesananPickup', 'Petugas', 'Product', 'ProductImage',
  'Produk', 'Rekonsiliasi', 'Rute', 'SellerOrder', 'SellerProfile', 'Shipment',
  'ShopeeAffiliateProduct', 'Tagihan', 'Tenant', 'TenantDomain', 'TenantKecamatanAllocation',
  'TenantLedger', 'TenantMembership', 'TenantPaymentConfig', 'TenantPayout', 'TenantQuotaUsage',
  'TenantSubscription', 'TenantWhatsAppConfig', 'TitikTransit', 'Tpa', 'User', 'Wilayah', 'Zona',
  'ZonaPetugas', '_RuteKelurahans', '_RuteZonas', '_prisma_migrations',
];

const EXPECTED_TABLES_SQL_ARRAY = `ARRAY[${EXPECTED_WASTEPAY_DATA_TABLES.map((t) => `'${t}'`).join(',')}]::text[]`;

const RUNTIME_AND_SCOPED_GROUPS_SQL_ARRAY = `ARRAY['wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker','wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read']::text[]`;

const READONLY_GROUPS_SQL_ARRAY = `ARRAY['wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker','wastepay_authorizer','wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read']::text[]`;

const ALL_MANAGED_GROUPS_SQL_ARRAY = `ARRAY['wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker','wastepay_migration','wastepay_authorizer','wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read']::text[]`;

const SCOPED_READER_GROUPS_SQL_ARRAY = `ARRAY['wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read']::text[]`;

const APPROVED_AUTHZ_FUNCTIONS_SQL_ARRAY = `ARRAY['actor_role', 'context_int', 'customer_in_estate', 'driver_task', 'row_absensi', 'row_artikel', 'row_auditlog', 'row_chatpesan', 'row_duitkutransaction', 'row_estate', 'row_estatearea', 'row_house', 'row_jadwal', 'row_kategoripickup', 'row_kategoritarif', 'row_kendaraan', 'row_klaimpetugas', 'row_komplain', 'row_libursementara', 'row_lokasikendaraan', 'row_lokasipetugas', 'row_marketplaceorder', 'row_marketplaceorderitem', 'row_mitraregistration', 'row_notifikasi', 'row_occupancy', 'row_paket', 'row_pelanggan', 'row_pembayaran', 'row_pengangkutan', 'row_pengaturan', 'row_pengeluaran', 'row_pengumuman', 'row_pesananpickup', 'row_petugas', 'row_produk', 'row_rekonsiliasi', 'row_rute', 'row_shopeeaffiliateproduct', 'row_tagihan', 'row_tenantdomain', 'row_tenantkecamatanallocation', 'row_tenantledger', 'row_tenantmembership', 'row_tenantpaymentconfig', 'row_tenantpayout', 'row_tenantquotausage', 'row_tenantsubscription', 'row_tenantwhatsappconfig', 'row_titiktransit', 'row_tpa', 'row_user', 'row_wilayah', 'row_zona', 'row_zonapetugas']::text[]`;

const APPROVED_POLICY_EXPRS = [
  "((policy_version = 'p0-managed-readonly-v3'::text) AND (schema_name = 'wastepay_data'::text))",
  "",
  "(\"tenantId\" = NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_estate((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_estatearea((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_house((id)::text))",
  "((wastepay_authz.actor_role() = 'kasir'::text) AND (\"estateId\" = wastepay_authz.context_int('app.current_estate_id'::text)) AND wastepay_authz.row_house((id)::text))",
  "((wastepay_authz.actor_role() = 'petugas'::text) AND (EXISTS ( SELECT 1 FROM wastepay_data.\"Pelanggan\" p WHERE (p.\"houseId\" = \"House\".id))) AND wastepay_authz.row_house((id)::text))",
  "((wastepay_authz.actor_role() = 'operasional'::text) AND (\"estateId\" = wastepay_authz.context_int('app.current_estate_id'::text)) AND wastepay_authz.row_house((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_jadwal((id)::text))",
  "((wastepay_authz.actor_role() = 'petugas'::text) AND (EXISTS ( SELECT 1 FROM wastepay_data.\"Pengangkutan\" x WHERE (x.\"jadwalId\" = \"Jadwal\".id))) AND wastepay_authz.row_jadwal((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_kategoritarif((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_occupancy((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_paket((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_pelanggan((id)::text))",
  "((wastepay_authz.actor_role() = 'kasir'::text) AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan((id)::text))",
  "((wastepay_authz.actor_role() = 'pelanggan'::text) AND (id = wastepay_authz.context_int('app.actor_customer_id'::text)) AND wastepay_authz.row_pelanggan((id)::text))",
  "((wastepay_authz.actor_role() = 'petugas'::text) AND wastepay_authz.driver_task(NULL::integer, id) AND wastepay_authz.row_pelanggan((id)::text))",
  "((wastepay_authz.actor_role() = 'operasional'::text) AND wastepay_authz.customer_in_estate(id) AND wastepay_authz.row_pelanggan((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_pembayaran((id)::text))",
  "((wastepay_authz.actor_role() = 'kasir'::text) AND wastepay_authz.customer_in_estate(\"pelangganId\") AND (EXISTS ( SELECT 1 FROM wastepay_data.\"Tagihan\" b WHERE ((b.id = \"Pembayaran\".\"tagihanId\") AND (b.\"pelangganId\" = \"Pembayaran\".\"pelangganId\")))) AND wastepay_authz.row_pembayaran((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_pengangkutan((id)::text))",
  "((wastepay_authz.actor_role() = 'petugas'::text) AND wastepay_authz.driver_task(id, \"pelangganId\") AND wastepay_authz.row_pengangkutan((id)::text))",
  "((wastepay_authz.actor_role() = 'operasional'::text) AND wastepay_authz.customer_in_estate(\"pelangganId\") AND wastepay_authz.row_pengangkutan((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_petugas((id)::text))",
  "((wastepay_authz.actor_role() = 'petugas'::text) AND (\"userId\" = wastepay_authz.context_int('app.actor_user_id'::text)) AND wastepay_authz.row_petugas((id)::text))",
  "true",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_rute((id)::text))",
  "((wastepay_authz.actor_role() = 'petugas'::text) AND (EXISTS ( SELECT 1 FROM wastepay_data.\"Jadwal\" j WHERE (j.\"ruteId\" = \"Rute\".id))) AND wastepay_authz.row_rute((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_tagihan((id)::text))",
  "((wastepay_authz.actor_role() = 'kasir'::text) AND wastepay_authz.customer_in_estate(\"pelangganId\") AND ((\"houseId\" IS NULL) OR (EXISTS ( SELECT 1 FROM wastepay_data.\"House\" h WHERE ((h.id = \"Tagihan\".\"houseId\") AND (h.\"estateId\" = wastepay_authz.context_int('app.current_estate_id'::text)))))) AND wastepay_authz.row_tagihan((id)::text))",
  "((wastepay_authz.actor_role() = 'pelanggan'::text) AND (\"pelangganId\" = wastepay_authz.context_int('app.actor_customer_id'::text)) AND wastepay_authz.row_tagihan((id)::text))",
  "(wastepay_authz.actor_role() = 'superadmin'::text)",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_wilayah((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_zona((id)::text))",
  "((wastepay_authz.actor_role() = 'admin'::text) AND wastepay_authz.row_zonapetugas((id)::text))"
];

const APPROVED_POLICY_EXPRS_VALUES = APPROVED_POLICY_EXPRS
  .map((expr, idx) => `(${idx}, '${expr.replace(/'/g, "''")}')`)
  .join(',');

const APPROVED_POLICIES = [
  ["wastepay_authz", "cutover_receipt", "wp_receipt_read", "r", "t", "wastepay_admin,wastepay_app_runtime,wastepay_authorizer,wastepay_cashier_read,wastepay_core,wastepay_customer_read,wastepay_driver_read,wastepay_identity,wastepay_operations_read,wastepay_worker", 0, 1],
  ["wastepay_data", "Absensi", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Absensi", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Artikel", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Artikel", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "AuditLog", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "AuditLog", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "ChatPesan", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "ChatPesan", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "DuitkuTransaction", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "DuitkuTransaction", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Estate", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 3, 1],
  ["wastepay_data", "Estate", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 3, 1],
  ["wastepay_data", "Estate", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Estate", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "EstateArea", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 4, 1],
  ["wastepay_data", "EstateArea", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 4, 1],
  ["wastepay_data", "EstateArea", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "EstateArea", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "House", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 5, 1],
  ["wastepay_data", "House", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 5, 1],
  ["wastepay_data", "House", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "House", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "House", "wp_cashier_read_allow", "r", "t", "wastepay_cashier_read", 6, 1],
  ["wastepay_data", "House", "wp_cashier_read_gate", "r", "f", "wastepay_cashier_read", 6, 1],
  ["wastepay_data", "House", "wp_driver_read_allow", "r", "t", "wastepay_driver_read", 7, 1],
  ["wastepay_data", "House", "wp_driver_read_gate", "r", "f", "wastepay_driver_read", 7, 1],
  ["wastepay_data", "House", "wp_operations_read_allow", "r", "t", "wastepay_operations_read", 8, 1],
  ["wastepay_data", "House", "wp_operations_read_gate", "r", "f", "wastepay_operations_read", 8, 1],
  ["wastepay_data", "Jadwal", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 9, 1],
  ["wastepay_data", "Jadwal", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 9, 1],
  ["wastepay_data", "Jadwal", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Jadwal", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Jadwal", "wp_driver_read_allow", "r", "t", "wastepay_driver_read", 10, 1],
  ["wastepay_data", "Jadwal", "wp_driver_read_gate", "r", "f", "wastepay_driver_read", 10, 1],
  ["wastepay_data", "KategoriPickup", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "KategoriPickup", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "KategoriTarif", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 11, 1],
  ["wastepay_data", "KategoriTarif", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 11, 1],
  ["wastepay_data", "KategoriTarif", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "KategoriTarif", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Kendaraan", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Kendaraan", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "KlaimPetugas", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "KlaimPetugas", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Komplain", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Komplain", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "LiburSementara", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "LiburSementara", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "LokasiKendaraan", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "LokasiKendaraan", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "LokasiPetugas", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "LokasiPetugas", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "MarketplaceOrder", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "MarketplaceOrder", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "MarketplaceOrderItem", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "MarketplaceOrderItem", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "MitraRegistration", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "MitraRegistration", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Notifikasi", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Notifikasi", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Occupancy", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 12, 1],
  ["wastepay_data", "Occupancy", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 12, 1],
  ["wastepay_data", "Occupancy", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Occupancy", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Paket", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 13, 1],
  ["wastepay_data", "Paket", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 13, 1],
  ["wastepay_data", "Paket", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Paket", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pelanggan", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 14, 1],
  ["wastepay_data", "Pelanggan", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 14, 1],
  ["wastepay_data", "Pelanggan", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pelanggan", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pelanggan", "wp_cashier_read_allow", "r", "t", "wastepay_cashier_read", 15, 1],
  ["wastepay_data", "Pelanggan", "wp_cashier_read_gate", "r", "f", "wastepay_cashier_read", 15, 1],
  ["wastepay_data", "Pelanggan", "wp_customer_read_allow", "r", "t", "wastepay_customer_read", 16, 1],
  ["wastepay_data", "Pelanggan", "wp_customer_read_gate", "r", "f", "wastepay_customer_read", 16, 1],
  ["wastepay_data", "Pelanggan", "wp_driver_read_allow", "r", "t", "wastepay_driver_read", 17, 1],
  ["wastepay_data", "Pelanggan", "wp_driver_read_gate", "r", "f", "wastepay_driver_read", 17, 1],
  ["wastepay_data", "Pelanggan", "wp_operations_read_allow", "r", "t", "wastepay_operations_read", 18, 1],
  ["wastepay_data", "Pelanggan", "wp_operations_read_gate", "r", "f", "wastepay_operations_read", 18, 1],
  ["wastepay_data", "Pembayaran", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 19, 1],
  ["wastepay_data", "Pembayaran", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 19, 1],
  ["wastepay_data", "Pembayaran", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pembayaran", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pembayaran", "wp_cashier_read_allow", "r", "t", "wastepay_cashier_read", 20, 1],
  ["wastepay_data", "Pembayaran", "wp_cashier_read_gate", "r", "f", "wastepay_cashier_read", 20, 1],
  ["wastepay_data", "Pengangkutan", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 21, 1],
  ["wastepay_data", "Pengangkutan", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 21, 1],
  ["wastepay_data", "Pengangkutan", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pengangkutan", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pengangkutan", "wp_driver_read_allow", "r", "t", "wastepay_driver_read", 22, 1],
  ["wastepay_data", "Pengangkutan", "wp_driver_read_gate", "r", "f", "wastepay_driver_read", 22, 1],
  ["wastepay_data", "Pengangkutan", "wp_operations_read_allow", "r", "t", "wastepay_operations_read", 23, 1],
  ["wastepay_data", "Pengangkutan", "wp_operations_read_gate", "r", "f", "wastepay_operations_read", 23, 1],
  ["wastepay_data", "Pengaturan", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pengaturan", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pengeluaran", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pengeluaran", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pengumuman", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Pengumuman", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "PesananPickup", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "PesananPickup", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Petugas", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 24, 1],
  ["wastepay_data", "Petugas", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 24, 1],
  ["wastepay_data", "Petugas", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Petugas", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Petugas", "wp_driver_read_allow", "r", "t", "wastepay_driver_read", 25, 1],
  ["wastepay_data", "Petugas", "wp_driver_read_gate", "r", "f", "wastepay_driver_read", 25, 1],
  ["wastepay_data", "Petugas", "wp_identity_allow", "r", "t", "wastepay_identity", 26, 1],
  ["wastepay_data", "Petugas", "wp_identity_gate", "r", "f", "wastepay_identity", 26, 1],
  ["wastepay_data", "Produk", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Produk", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Rekonsiliasi", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Rekonsiliasi", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Rute", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 27, 1],
  ["wastepay_data", "Rute", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 27, 1],
  ["wastepay_data", "Rute", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Rute", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Rute", "wp_driver_read_allow", "r", "t", "wastepay_driver_read", 28, 1],
  ["wastepay_data", "Rute", "wp_driver_read_gate", "r", "f", "wastepay_driver_read", 28, 1],
  ["wastepay_data", "ShopeeAffiliateProduct", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "ShopeeAffiliateProduct", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Tagihan", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 29, 1],
  ["wastepay_data", "Tagihan", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 29, 1],
  ["wastepay_data", "Tagihan", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Tagihan", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Tagihan", "wp_cashier_read_allow", "r", "t", "wastepay_cashier_read", 30, 1],
  ["wastepay_data", "Tagihan", "wp_cashier_read_gate", "r", "f", "wastepay_cashier_read", 30, 1],
  ["wastepay_data", "Tagihan", "wp_customer_read_allow", "r", "t", "wastepay_customer_read", 31, 1],
  ["wastepay_data", "Tagihan", "wp_customer_read_gate", "r", "f", "wastepay_customer_read", 31, 1],
  ["wastepay_data", "Tenant", "wp_authz_allow", "r", "t", "wastepay_authorizer", 26, 1],
  ["wastepay_data", "Tenant", "wp_authz_gate", "r", "f", "wastepay_authorizer", 26, 1],
  ["wastepay_data", "Tenant", "wp_core_allow", "r", "t", "wastepay_core", 32, 1],
  ["wastepay_data", "Tenant", "wp_core_gate", "r", "f", "wastepay_core", 32, 1],
  ["wastepay_data", "Tenant", "wp_identity_allow", "r", "t", "wastepay_identity", 26, 1],
  ["wastepay_data", "Tenant", "wp_identity_gate", "r", "f", "wastepay_identity", 26, 1],
  ["wastepay_data", "TenantDomain", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantDomain", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantDomain", "wp_identity_allow", "r", "t", "wastepay_identity", 26, 1],
  ["wastepay_data", "TenantDomain", "wp_identity_gate", "r", "f", "wastepay_identity", 26, 1],
  ["wastepay_data", "TenantKecamatanAllocation", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantKecamatanAllocation", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantLedger", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantLedger", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantMembership", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantMembership", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantMembership", "wp_identity_allow", "r", "t", "wastepay_identity", 26, 1],
  ["wastepay_data", "TenantMembership", "wp_identity_gate", "r", "f", "wastepay_identity", 26, 1],
  ["wastepay_data", "TenantPaymentConfig", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantPaymentConfig", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantPayout", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantPayout", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantQuotaUsage", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantQuotaUsage", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantSubscription", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantSubscription", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantWhatsAppConfig", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TenantWhatsAppConfig", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TitikTransit", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "TitikTransit", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Tpa", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Tpa", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "User", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "User", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "User", "wp_identity_allow", "r", "t", "wastepay_identity", 26, 1],
  ["wastepay_data", "User", "wp_identity_gate", "r", "f", "wastepay_identity", 26, 1],
  ["wastepay_data", "Wilayah", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 33, 1],
  ["wastepay_data", "Wilayah", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 33, 1],
  ["wastepay_data", "Wilayah", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Wilayah", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Zona", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 34, 1],
  ["wastepay_data", "Zona", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 34, 1],
  ["wastepay_data", "Zona", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "Zona", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "ZonaPetugas", "wp_app_runtime_allow", "r", "t", "wastepay_app_runtime", 35, 1],
  ["wastepay_data", "ZonaPetugas", "wp_app_runtime_gate", "r", "f", "wastepay_app_runtime", 35, 1],
  ["wastepay_data", "ZonaPetugas", "wp_authz_allow", "r", "t", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "ZonaPetugas", "wp_authz_gate", "r", "f", "wastepay_authorizer", 2, 1],
  ["wastepay_data", "_prisma_migrations", "wp_migration_history", "*", "t", "wastepay_migration", 26, 26]
];

const APPROVED_POLICIES_VALUES = APPROVED_POLICIES
  .map(([s, t, n, c, p, r, q, w]) => `('${s}','${t}','${n}','${c}',${p === 't' ? 'true' : 'false'},'${r}',${q},${w})`)
  .join(',');

export const MANAGED_READONLY_V3_ATTESTATION_SQL = `SELECT
  -- 1. Strict role membership & privilege graph (exact allowlist + SET/USAGE ownership + transitive admin_option guard)
  pg_has_role(current_user, $1, 'USAGE')
  AND (SELECT count(*) FROM pg_roles r WHERE r.rolname = ANY(${ALL_MANAGED_GROUPS_SQL_ARRAY})
       AND NOT r.rolcanlogin AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolbypassrls
       AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication) = 11
  AND NOT EXISTS(SELECT 1 FROM pg_auth_members am
       WHERE am.admin_option AND (
         am.member = current_user::regrole
         OR pg_has_role(current_user, am.member, 'USAGE')
         OR pg_has_role(current_user, am.member, 'SET')
       ))
  AND NOT EXISTS(SELECT 1 FROM pg_roles r WHERE (pg_has_role(current_user, r.oid, 'USAGE') OR pg_has_role(current_user, r.oid, 'SET')) AND
       (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolname IN
       ('wastepay_migration','wastepay_authorizer','pg_read_all_data','pg_write_all_data','pg_read_server_files','pg_write_server_files','pg_execute_server_program')))
  AND NOT EXISTS(SELECT 1 FROM pg_roles r
       WHERE (pg_has_role(current_user, r.oid, 'USAGE') OR pg_has_role(current_user, r.oid, 'SET'))
         AND r.rolname <> current_user
         AND r.rolname <> $1
         AND NOT ($1 = 'wastepay_app_runtime' AND r.rolname = ANY(${SCOPED_READER_GROUPS_SQL_ARRAY})))
  AND NOT EXISTS(SELECT 1 FROM pg_auth_members am JOIN pg_roles r ON r.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
       WHERE m.rolname = ANY(${ALL_MANAGED_GROUPS_SQL_ARRAY})
         AND NOT (m.rolname = 'wastepay_app_runtime' AND r.rolname = ANY(${SCOPED_READER_GROUPS_SQL_ARRAY})))
  AND NOT EXISTS(SELECT 1 FROM pg_class c WHERE pg_has_role(current_user, c.relowner, 'USAGE') OR pg_has_role(current_user, c.relowner, 'SET'))
  AND NOT EXISTS(SELECT 1 FROM pg_proc p WHERE pg_has_role(current_user, p.proowner, 'USAGE') OR pg_has_role(current_user, p.proowner, 'SET'))
  AND NOT EXISTS(SELECT 1 FROM pg_namespace n WHERE pg_has_role(current_user, n.nspowner, 'USAGE') OR pg_has_role(current_user, n.nspowner, 'SET'))
  AND (CASE WHEN $1 = 'wastepay_app_runtime' THEN
        (SELECT count(*) FROM pg_roles r WHERE r.rolname = ANY(${SCOPED_READER_GROUPS_SQL_ARRAY})
          AND NOT pg_has_role(current_user, r.oid, 'USAGE')
          AND pg_has_role(current_user, r.oid, 'SET')
          AND NOT EXISTS(SELECT 1 FROM pg_auth_members am JOIN pg_roles m ON m.oid = am.member
               WHERE am.roleid = r.oid AND m.rolname = current_user AND am.admin_option)) = 4
       ELSE NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname = ANY(${SCOPED_READER_GROUPS_SQL_ARRAY})
          AND (pg_has_role(current_user, r.oid, 'USAGE') OR pg_has_role(current_user, r.oid, 'SET')))
       END)

  -- 2. Receipt provenance & anti-forgery (wastepay_authz owned by wastepay_authorizer, p0-managed-readonly-v3 + wastepay_data)
  AND EXISTS(SELECT 1 FROM pg_namespace n JOIN pg_roles r ON r.oid = n.nspowner
       WHERE n.nspname = 'wastepay_authz' AND r.rolname = 'wastepay_authorizer'
         AND NOT has_schema_privilege('public', n.oid, 'USAGE')
         AND NOT has_schema_privilege('public', n.oid, 'CREATE')
         AND NOT has_schema_privilege('wastepay_migration', n.oid, 'CREATE')
         AND NOT has_schema_privilege('wastepay_authorizer', n.oid, 'CREATE')
         AND NOT has_schema_privilege(current_user, n.oid, 'CREATE')
         AND NOT EXISTS(SELECT 1 FROM pg_roles gr WHERE gr.rolname = ANY(${READONLY_GROUPS_SQL_ARRAY})
              AND has_schema_privilege(gr.oid, n.oid, 'CREATE')))
  AND EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles r ON r.oid = c.relowner
       WHERE n.nspname = 'wastepay_authz' AND c.relname = 'cutover_receipt' AND c.relkind = 'r'
         AND c.relrowsecurity AND c.relforcerowsecurity AND r.rolname = 'wastepay_authorizer'
         AND NOT has_any_column_privilege('public', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
         AND NOT has_table_privilege('public', c.oid, 'DELETE,TRUNCATE,TRIGGER')
         AND NOT has_any_column_privilege(current_user, c.oid, 'INSERT,UPDATE,REFERENCES')
         AND NOT has_table_privilege(current_user, c.oid, 'DELETE,TRUNCATE,TRIGGER')
         AND NOT has_any_column_privilege('wastepay_migration', c.oid, 'INSERT,UPDATE,REFERENCES')
         AND NOT has_table_privilege('wastepay_migration', c.oid, 'DELETE,TRUNCATE,TRIGGER')
         AND NOT EXISTS(SELECT 1 FROM pg_roles gr WHERE gr.rolname = ANY(${RUNTIME_AND_SCOPED_GROUPS_SQL_ARRAY})
              AND (has_any_column_privilege(gr.oid, c.oid, 'INSERT,UPDATE,REFERENCES')
                   OR has_table_privilege(gr.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER'))))
  AND EXISTS(SELECT 1 FROM wastepay_authz.cutover_receipt WHERE policy_version = 'p0-managed-readonly-v3' AND schema_name = 'wastepay_data')
  AND NOT EXISTS(SELECT 1 FROM wastepay_authz.cutover_receipt WHERE policy_version <> 'p0-managed-readonly-v3' OR schema_name IS DISTINCT FROM 'wastepay_data')

  -- 3. Exact 68 wastepay_data tables, exact 1 cutover_receipt in wastepay_authz, zero rogue user objects in public/wastepay_authz
  AND (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles r ON r.oid = c.relowner
       WHERE n.nspname = 'wastepay_data' AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity
         AND r.rolname = 'wastepay_migration' AND c.relname = ANY(${EXPECTED_TABLES_SQL_ARRAY})) = 68
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'wastepay_data' AND c.relkind IN ('r','p') AND
       (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner) <> 'wastepay_migration' OR c.relname <> ALL(${EXPECTED_TABLES_SQL_ARRAY})))
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'wastepay_data' AND (c.relkind IN ('m','f') OR (c.relkind = 'v' AND NOT COALESCE('security_invoker=true' = ANY(c.reloptions), false))))
  AND (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'wastepay_authz' AND c.relkind IN ('r','p','v','m','f','S')) = 1
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','f')
         AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e'))

  -- 4. Exact 180-policy allowlist across wastepay_data & wastepay_authz (forbids extra policies, OR true, 1=1, PUBLIC, missing gates)
  AND (SELECT count(*) FROM pg_policy pol JOIN pg_class c ON c.oid = pol.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname IN ('wastepay_data','wastepay_authz')) = 180
  AND NOT EXISTS(
       WITH expr_map(idx, txt) AS (VALUES ${APPROVED_POLICY_EXPRS_VALUES}),
            allowed(sch, tbl, pname, cmd, perm, roles_csv, qi, wi) AS (VALUES ${APPROVED_POLICIES_VALUES})
       SELECT 1
       FROM pg_policy pol
       JOIN pg_class c ON c.oid = pol.polrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname IN ('wastepay_data','wastepay_authz')
         AND (
           0::oid = ANY(pol.polroles)
           OR NOT EXISTS(
           SELECT 1 FROM allowed a
           JOIN expr_map eq ON eq.idx = a.qi
           JOIN expr_map ew ON ew.idx = a.wi
           WHERE a.sch = n.nspname
             AND a.tbl = c.relname
             AND a.pname = pol.polname
             AND a.cmd = pol.polcmd::text
             AND a.perm = pol.polpermissive
             AND a.roles_csv = COALESCE((SELECT string_agg(r.rolname, ',' ORDER BY r.rolname) FROM unnest(pol.polroles) AS rid JOIN pg_roles r ON r.oid = rid), '')
             AND replace(eq.txt, 'wastepay_data.', '') = replace(regexp_replace(COALESCE(pg_get_expr(pol.polqual, pol.polrelid), ''), '\\s+', ' ', 'g'), 'wastepay_data.', '')
             AND replace(ew.txt, 'wastepay_data.', '') = replace(regexp_replace(COALESCE(pg_get_expr(pol.polwithcheck, pol.polrelid), ''), '\\s+', ' ', 'g'), 'wastepay_data.', '')
         )))

  -- 5. Effective read-only ACLs (no DML, no sequence mutation, sensitive column protections)
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'wastepay_data' AND c.relkind IN ('r','p') AND (
         has_any_column_privilege('public', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
         OR has_table_privilege('public', c.oid, 'DELETE,TRUNCATE,TRIGGER')
         OR has_any_column_privilege(current_user, c.oid, 'INSERT,UPDATE,REFERENCES')
         OR has_table_privilege(current_user, c.oid, 'DELETE,TRUNCATE,TRIGGER')
         OR EXISTS(SELECT 1 FROM pg_roles gr WHERE gr.rolname = ANY(${READONLY_GROUPS_SQL_ARRAY})
              AND (has_any_column_privilege(gr.oid, c.oid, 'INSERT,UPDATE,REFERENCES')
                   OR has_table_privilege(gr.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER')))
       ))
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'wastepay_data' AND c.relname = 'User' AND c.relkind = 'r' AND (
         ($1 <> 'wastepay_identity' AND (has_column_privilege(current_user, c.oid, 'password', 'SELECT')
              OR has_column_privilege(current_user, c.oid, 'tokenVersion', 'SELECT')))
         OR EXISTS(SELECT 1 FROM pg_roles gr WHERE gr.rolname IN ('wastepay_app_runtime','wastepay_admin','wastepay_core','wastepay_worker','wastepay_authorizer','wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read')
              AND (has_column_privilege(gr.oid, c.oid, 'password', 'SELECT') OR has_column_privilege(gr.oid, c.oid, 'tokenVersion', 'SELECT')))
       ))
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'wastepay_data' AND c.relname = 'Pelanggan' AND c.relkind = 'r' AND (
         has_column_privilege('wastepay_driver_read', c.oid, 'noTelepon', 'SELECT')
         OR has_column_privilege('wastepay_cashier_read', c.oid, 'noTelepon', 'SELECT')
         OR has_column_privilege('wastepay_operations_read', c.oid, 'noTelepon', 'SELECT')
         OR has_column_privilege('wastepay_customer_read', c.oid, 'noTelepon', 'SELECT')
       ))
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'wastepay_data' AND c.relkind = 'S' AND (
         has_sequence_privilege('public', c.oid, 'USAGE,UPDATE')
         OR has_sequence_privilege(current_user, c.oid, 'USAGE,UPDATE')
         OR EXISTS(SELECT 1 FROM pg_roles gr WHERE gr.rolname = ANY(${READONLY_GROUPS_SQL_ARRAY})
              AND has_sequence_privilege(gr.oid, c.oid, 'USAGE,UPDATE'))
       ))

  -- 6. Schema CREATE lockdown
  AND NOT has_schema_privilege('public', 'public', 'CREATE')
  AND NOT has_schema_privilege(current_user, 'public', 'CREATE')
  AND NOT has_schema_privilege('wastepay_migration', 'public', 'CREATE')
  AND NOT has_schema_privilege('public', 'wastepay_data', 'CREATE')
  AND NOT has_schema_privilege(current_user, 'wastepay_data', 'CREATE')
  AND NOT EXISTS(SELECT 1 FROM pg_roles gr WHERE gr.rolname = ANY(${READONLY_GROUPS_SQL_ARRAY})
       AND (has_schema_privilege(gr.oid, 'wastepay_data', 'CREATE') OR has_schema_privilege(gr.oid, 'public', 'CREATE')))

  -- 7. Allowlisted functions, SECURITY DEFINER/INVOKER isolation, and global/schema default ACL safety
  AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'wastepay_authz' AND p.proname = ANY(${APPROVED_AUTHZ_FUNCTIONS_SQL_ARRAY})) = 55
  AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner
       WHERE n.nspname = 'wastepay_authz'
         AND (p.proname <> ALL(${APPROVED_AUTHZ_FUNCTIONS_SQL_ARRAY})
              OR r.rolname <> 'wastepay_authorizer'
              OR NOT ('search_path=pg_catalog' = ANY(COALESCE(p.proconfig, ARRAY[]::text[])))
              OR has_function_privilege('public', p.oid, 'EXECUTE')))
  AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname IN ('wastepay_data','public')
         AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
         AND (p.prosecdef
              OR has_function_privilege('public', p.oid, 'EXECUTE')
              OR has_function_privilege(current_user, p.oid, 'EXECUTE')
              OR EXISTS(SELECT 1 FROM pg_roles gr WHERE gr.rolname = ANY(${READONLY_GROUPS_SQL_ARRAY}) AND has_function_privilege(gr.oid, p.oid, 'EXECUTE'))))
  AND NOT EXISTS(SELECT 1 FROM pg_default_acl da
       LEFT JOIN pg_roles r ON r.oid = da.defaclrole
       LEFT JOIN pg_namespace ns ON ns.oid = da.defaclnamespace
       WHERE (da.defaclnamespace = 0
              OR ns.nspname IN ('wastepay_data','wastepay_authz')
              OR r.rolname IN ('wastepay_migration','wastepay_authorizer','postgres','supabase_admin'))
         AND EXISTS(SELECT 1 FROM aclexplode(da.defaclacl) a
              LEFT JOIN pg_roles gr ON gr.oid = a.grantee
              WHERE a.grantee = 0
                 OR (a.grantee <> da.defaclrole AND gr.rolname IS NOT NULL AND gr.rolname NOT IN ('wastepay_migration','wastepay_authorizer')))) AS safe`;

export const MANAGED_READONLY_ATTESTATION_SQL = READONLY_ATTESTATION_SQL
  .replace("policy_version='p0-readonly-v1'", "policy_version='p0-managed-readonly-v2'")
  .replace(' AS safe', `
  AND (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner
       WHERE n.nspname='wastepay_data' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity AND r.rolname='wastepay_migration')=68
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='wastepay_data' AND c.relkind IN ('r','p') AND
       (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner)<>'wastepay_migration'))
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='wastepay_data' AND (c.relkind='m' OR (c.relkind='v' AND NOT COALESCE('security_invoker=true'=ANY(c.reloptions),false))))
  AND NOT has_schema_privilege(current_user,'wastepay_data','CREATE')
  AND NOT has_schema_privilege('wastepay_migration','public','CREATE') AS safe`);
