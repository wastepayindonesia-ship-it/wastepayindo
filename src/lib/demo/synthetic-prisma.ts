import { createSyntheticSeedData, type SyntheticDatabaseState } from './synthetic-seed';

type ModelName = keyof SyntheticDatabaseState;

interface RelationDef {
  type: 'one' | 'many';
  target: ModelName;
  localKey: string;
  foreignKey: string;
}

const MODEL_NAMES: Record<string, ModelName> = {
  tenant: 'Tenant',
  tenantDomain: 'TenantDomain',
  tenantPaymentConfig: 'TenantPaymentConfig',
  tenantWhatsAppConfig: 'TenantWhatsAppConfig',
  tenantQuotaUsage: 'TenantQuotaUsage',
  tenantSubscription: 'TenantSubscription',
  mitraRegistration: 'MitraRegistration',
  kecamatanQuota: 'KecamatanQuota',
  tenantKecamatanAllocation: 'TenantKecamatanAllocation',
  tenantLedger: 'TenantLedger',
  tenantPayout: 'TenantPayout',
  user: 'User',
  tenantMembership: 'TenantMembership',
  kelurahan: 'Kelurahan',
  wilayah: 'Wilayah',
  zona: 'Zona',
  zonaPetugas: 'ZonaPetugas',
  kategoriTarif: 'KategoriTarif',
  paket: 'Paket',
  estate: 'Estate',
  estateArea: 'EstateArea',
  house: 'House',
  occupancy: 'Occupancy',
  petugas: 'Petugas',
  lokasiPetugas: 'LokasiPetugas',
  kendaraan: 'Kendaraan',
  lokasiKendaraan: 'LokasiKendaraan',
  titikTransit: 'TitikTransit',
  tpa: 'Tpa',
  rute: 'Rute',
  jadwal: 'Jadwal',
  pelanggan: 'Pelanggan',
  tagihan: 'Tagihan',
  pembayaran: 'Pembayaran',
  duitkuTransaction: 'DuitkuTransaction',
  pengangkutan: 'Pengangkutan',
  komplain: 'Komplain',
  liburSementara: 'LiburSementara',
  pengumuman: 'Pengumuman',
  pengeluaran: 'Pengeluaran',
  auditLog: 'AuditLog',
  notifikasi: 'Notifikasi',
  rekonsiliasi: 'Rekonsiliasi',
  pengaturan: 'Pengaturan',
  absensi: 'Absensi',
  klaimPetugas: 'KlaimPetugas',
  chatPesan: 'ChatPesan',
  artikel: 'Artikel',
  produk: 'Produk',
  shopeeAffiliateProduct: 'ShopeeAffiliateProduct',
  marketplaceOrder: 'MarketplaceOrder',
  marketplaceOrderItem: 'MarketplaceOrderItem',
  kategoriPickup: 'KategoriPickup',
  pesananPickup: 'PesananPickup',
  sellerProfile: 'SellerProfile',
  category: 'Category',
  product: 'Product',
  productImage: 'ProductImage',
  cart: 'Cart',
  cartItem: 'CartItem',
  order: 'Order',
  sellerOrder: 'SellerOrder',
  orderItem: 'OrderItem',
  payment: 'Payment',
  shipment: 'Shipment',
};

const RELATIONS: Partial<Record<ModelName, Record<string, RelationDef>>> = {
  Tenant: {
    domains: { type: 'many', target: 'TenantDomain', localKey: 'id', foreignKey: 'tenantId' },
    waConfig: { type: 'one', target: 'TenantWhatsAppConfig', localKey: 'id', foreignKey: 'tenantId' },
    quotaUsage: { type: 'one', target: 'TenantQuotaUsage', localKey: 'id', foreignKey: 'tenantId' },
    paymentConfig: { type: 'one', target: 'TenantPaymentConfig', localKey: 'id', foreignKey: 'tenantId' },
    subscriptions: { type: 'many', target: 'TenantSubscription', localKey: 'id', foreignKey: 'tenantId' },
    kecamatanAllocations: { type: 'many', target: 'TenantKecamatanAllocation', localKey: 'id', foreignKey: 'tenantId' },
    estates: { type: 'many', target: 'Estate', localKey: 'id', foreignKey: 'tenantId' },
    pelanggan: { type: 'many', target: 'Pelanggan', localKey: 'id', foreignKey: 'tenantId' },
    memberships: { type: 'many', target: 'TenantMembership', localKey: 'id', foreignKey: 'tenantId' },
    payouts: { type: 'many', target: 'TenantPayout', localKey: 'id', foreignKey: 'tenantId' },
    ledgers: { type: 'many', target: 'TenantLedger', localKey: 'id', foreignKey: 'tenantId' },
  },
  TenantDomain: {
    tenant: { type: 'one', target: 'Tenant', localKey: 'tenantId', foreignKey: 'id' },
  },
  TenantSubscription: {
    tenant: { type: 'one', target: 'Tenant', localKey: 'tenantId', foreignKey: 'id' },
  },
  TenantLedger: {
    tenant: { type: 'one', target: 'Tenant', localKey: 'tenantId', foreignKey: 'id' },
  },
  TenantPayout: {
    tenant: { type: 'one', target: 'Tenant', localKey: 'tenantId', foreignKey: 'id' },
  },
  KecamatanQuota: {
    allocations: { type: 'many', target: 'TenantKecamatanAllocation', localKey: 'id', foreignKey: 'kecamatanQuotaId' },
  },
  TenantKecamatanAllocation: {
    tenant: { type: 'one', target: 'Tenant', localKey: 'tenantId', foreignKey: 'id' },
    kecamatanQuota: { type: 'one', target: 'KecamatanQuota', localKey: 'kecamatanQuotaId', foreignKey: 'id' },
  },
  User: {
    tenant: { type: 'one', target: 'Tenant', localKey: 'tenantId', foreignKey: 'id' },
    memberships: { type: 'many', target: 'TenantMembership', localKey: 'id', foreignKey: 'userId' },
    petugasProfiles: { type: 'many', target: 'Petugas', localKey: 'id', foreignKey: 'userId' },
  },
  TenantMembership: {
    user: { type: 'one', target: 'User', localKey: 'userId', foreignKey: 'id' },
    tenant: { type: 'one', target: 'Tenant', localKey: 'tenantId', foreignKey: 'id' },
    estate: { type: 'one', target: 'Estate', localKey: 'estateId', foreignKey: 'id' },
  },
  Estate: {
    tenant: { type: 'one', target: 'Tenant', localKey: 'tenantId', foreignKey: 'id' },
    areas: { type: 'many', target: 'EstateArea', localKey: 'id', foreignKey: 'estateId' },
    houses: { type: 'many', target: 'House', localKey: 'id', foreignKey: 'estateId' },
    occupancies: { type: 'many', target: 'Occupancy', localKey: 'id', foreignKey: 'estateId' },
  },
  EstateArea: {
    estate: { type: 'one', target: 'Estate', localKey: 'estateId', foreignKey: 'id' },
    houses: { type: 'many', target: 'House', localKey: 'id', foreignKey: 'areaId' },
  },
  House: {
    estate: { type: 'one', target: 'Estate', localKey: 'estateId', foreignKey: 'id' },
    area: { type: 'one', target: 'EstateArea', localKey: 'areaId', foreignKey: 'id' },
    occupancies: { type: 'many', target: 'Occupancy', localKey: 'id', foreignKey: 'houseId' },
    pelanggan: { type: 'many', target: 'Pelanggan', localKey: 'id', foreignKey: 'houseId' },
    tagihan: { type: 'many', target: 'Tagihan', localKey: 'id', foreignKey: 'houseId' },
  },
  Occupancy: {
    house: { type: 'one', target: 'House', localKey: 'houseId', foreignKey: 'id' },
    estate: { type: 'one', target: 'Estate', localKey: 'estateId', foreignKey: 'id' },
    pelanggan: { type: 'one', target: 'Pelanggan', localKey: 'pelangganId', foreignKey: 'id' },
  },
  Kelurahan: {
    zona: { type: 'many', target: 'Zona', localKey: 'id', foreignKey: 'kelurahanId' },
    wilayah: { type: 'many', target: 'Wilayah', localKey: 'id', foreignKey: 'kelurahanId' },
    rute: { type: 'many', target: 'Rute', localKey: 'id', foreignKey: 'kelurahanId' },
    pelanggan: { type: 'many', target: 'Pelanggan', localKey: 'id', foreignKey: 'kelurahanId' },
    petugas: { type: 'many', target: 'Petugas', localKey: 'id', foreignKey: 'kelurahanId' },
  },
  Zona: {
    kelurahan: { type: 'one', target: 'Kelurahan', localKey: 'kelurahanId', foreignKey: 'id' },
    wilayah: { type: 'many', target: 'Wilayah', localKey: 'id', foreignKey: 'zonaId' },
    petugas: { type: 'many', target: 'ZonaPetugas', localKey: 'id', foreignKey: 'zonaId' },
    rute: { type: 'many', target: 'Rute', localKey: 'id', foreignKey: 'zonaId' },
    pengangkutan: { type: 'many', target: 'Pengangkutan', localKey: 'id', foreignKey: 'zonaId' },
  },
  ZonaPetugas: {
    zona: { type: 'one', target: 'Zona', localKey: 'zonaId', foreignKey: 'id' },
    petugas: { type: 'one', target: 'Petugas', localKey: 'petugasId', foreignKey: 'id' },
  },
  Wilayah: {
    kelurahan: { type: 'one', target: 'Kelurahan', localKey: 'kelurahanId', foreignKey: 'id' },
    zona: { type: 'one', target: 'Zona', localKey: 'zonaId', foreignKey: 'id' },
    pelanggan: { type: 'many', target: 'Pelanggan', localKey: 'id', foreignKey: 'wilayahId' },
    petugas: { type: 'many', target: 'Petugas', localKey: 'id', foreignKey: 'wilayahId' },
  },
  Paket: {
    pelanggan: { type: 'many', target: 'Pelanggan', localKey: 'id', foreignKey: 'paketId' },
  },
  Pelanggan: {
    tenant: { type: 'one', target: 'Tenant', localKey: 'tenantId', foreignKey: 'id' },
    kelurahan: { type: 'one', target: 'Kelurahan', localKey: 'kelurahanId', foreignKey: 'id' },
    wilayah: { type: 'one', target: 'Wilayah', localKey: 'wilayahId', foreignKey: 'id' },
    paket: { type: 'one', target: 'Paket', localKey: 'paketId', foreignKey: 'id' },
    house: { type: 'one', target: 'House', localKey: 'houseId', foreignKey: 'id' },
    indukKolektif: { type: 'one', target: 'Pelanggan', localKey: 'indukKolektifId', foreignKey: 'id' },
    anggotaKolektif: { type: 'many', target: 'Pelanggan', localKey: 'id', foreignKey: 'indukKolektifId' },
    jadwal: { type: 'many', target: 'Jadwal', localKey: 'id', foreignKey: 'pelangganId' },
    tagihan: { type: 'many', target: 'Tagihan', localKey: 'id', foreignKey: 'pelangganId' },
    pembayaran: { type: 'many', target: 'Pembayaran', localKey: 'id', foreignKey: 'pelangganId' },
    pengangkutan: { type: 'many', target: 'Pengangkutan', localKey: 'id', foreignKey: 'pelangganId' },
    komplain: { type: 'many', target: 'Komplain', localKey: 'id', foreignKey: 'pelangganId' },
    occupancies: { type: 'many', target: 'Occupancy', localKey: 'id', foreignKey: 'pelangganId' },
  },
  Tagihan: {
    pelanggan: { type: 'one', target: 'Pelanggan', localKey: 'pelangganId', foreignKey: 'id' },
    house: { type: 'one', target: 'House', localKey: 'houseId', foreignKey: 'id' },
    pembayaran: { type: 'many', target: 'Pembayaran', localKey: 'id', foreignKey: 'tagihanId' },
  },
  Pembayaran: {
    tagihan: { type: 'one', target: 'Tagihan', localKey: 'tagihanId', foreignKey: 'id' },
    pelanggan: { type: 'one', target: 'Pelanggan', localKey: 'pelangganId', foreignKey: 'id' },
    verifiedBy: { type: 'one', target: 'User', localKey: 'verifiedById', foreignKey: 'id' },
    duitkuTransaction: { type: 'one', target: 'DuitkuTransaction', localKey: 'id', foreignKey: 'pembayaranId' },
  },
  DuitkuTransaction: {
    pembayaran: { type: 'one', target: 'Pembayaran', localKey: 'pembayaranId', foreignKey: 'id' },
  },
  Petugas: {
    user: { type: 'one', target: 'User', localKey: 'userId', foreignKey: 'id' },
    kelurahan: { type: 'one', target: 'Kelurahan', localKey: 'kelurahanId', foreignKey: 'id' },
    wilayah: { type: 'one', target: 'Wilayah', localKey: 'wilayahId', foreignKey: 'id' },
    rute: { type: 'many', target: 'Rute', localKey: 'id', foreignKey: 'petugasId' },
    kendaraan: { type: 'many', target: 'Kendaraan', localKey: 'id', foreignKey: 'petugasId' },
    zona: { type: 'many', target: 'ZonaPetugas', localKey: 'id', foreignKey: 'petugasId' },
    absensi: { type: 'many', target: 'Absensi', localKey: 'id', foreignKey: 'petugasId' },
    klaim: { type: 'many', target: 'KlaimPetugas', localKey: 'id', foreignKey: 'petugasId' },
    pengangkutan: { type: 'many', target: 'Pengangkutan', localKey: 'id', foreignKey: 'petugasId' },
    lokasi: { type: 'many', target: 'LokasiPetugas', localKey: 'id', foreignKey: 'petugasId' },
  },
  LokasiPetugas: {
    petugas: { type: 'one', target: 'Petugas', localKey: 'petugasId', foreignKey: 'id' },
  },
  LokasiKendaraan: {
    kendaraan: { type: 'one', target: 'Kendaraan', localKey: 'kendaraanId', foreignKey: 'id' },
  },
  LiburSementara: {
    pelanggan: { type: 'one', target: 'Pelanggan', localKey: 'pelangganId', foreignKey: 'id' },
  },
  Kendaraan: {
    petugas: { type: 'one', target: 'Petugas', localKey: 'petugasId', foreignKey: 'id' },
    pengangkutan: { type: 'many', target: 'Pengangkutan', localKey: 'id', foreignKey: 'kendaraanId' },
    rute: { type: 'many', target: 'Rute', localKey: 'id', foreignKey: 'kendaraanId' },
    pesananPickup: { type: 'many', target: 'PesananPickup', localKey: 'id', foreignKey: 'kendaraanId' },
  },
  Tpa: {
    pengangkutan: { type: 'many', target: 'Pengangkutan', localKey: 'id', foreignKey: 'tpaId' },
  },
  Rute: {
    wilayah: { type: 'one', target: 'Wilayah', localKey: 'wilayahId', foreignKey: 'id' },
    kelurahan: { type: 'one', target: 'Kelurahan', localKey: 'kelurahanId', foreignKey: 'id' },
    zona: { type: 'one', target: 'Zona', localKey: 'zonaId', foreignKey: 'id' },
    kendaraan: { type: 'one', target: 'Kendaraan', localKey: 'kendaraanId', foreignKey: 'id' },
    petugas: { type: 'one', target: 'Petugas', localKey: 'petugasId', foreignKey: 'id' },
    jadwal: { type: 'many', target: 'Jadwal', localKey: 'id', foreignKey: 'ruteId' },
  },
  Jadwal: {
    pelanggan: { type: 'one', target: 'Pelanggan', localKey: 'pelangganId', foreignKey: 'id' },
    rute: { type: 'one', target: 'Rute', localKey: 'ruteId', foreignKey: 'id' },
    pengangkutan: { type: 'many', target: 'Pengangkutan', localKey: 'id', foreignKey: 'jadwalId' },
  },
  Pengangkutan: {
    pelanggan: { type: 'one', target: 'Pelanggan', localKey: 'pelangganId', foreignKey: 'id' },
    petugas: { type: 'one', target: 'Petugas', localKey: 'petugasId', foreignKey: 'id' },
    kendaraan: { type: 'one', target: 'Kendaraan', localKey: 'kendaraanId', foreignKey: 'id' },
    jadwal: { type: 'one', target: 'Jadwal', localKey: 'jadwalId', foreignKey: 'id' },
    zona: { type: 'one', target: 'Zona', localKey: 'zonaId', foreignKey: 'id' },
    tpa: { type: 'one', target: 'Tpa', localKey: 'tpaId', foreignKey: 'id' },
  },
  Komplain: {
    pelanggan: { type: 'one', target: 'Pelanggan', localKey: 'pelangganId', foreignKey: 'id' },
    resolvedBy: { type: 'one', target: 'User', localKey: 'resolvedById', foreignKey: 'id' },
  },
  Absensi: {
    petugas: { type: 'one', target: 'Petugas', localKey: 'petugasId', foreignKey: 'id' },
  },
  KlaimPetugas: {
    petugas: { type: 'one', target: 'Petugas', localKey: 'petugasId', foreignKey: 'id' },
    diperiksaBy: { type: 'one', target: 'User', localKey: 'diperiksaById', foreignKey: 'id' },
  },
  ChatPesan: {
    petugas: { type: 'one', target: 'Petugas', localKey: 'petugasId', foreignKey: 'id' },
    user: { type: 'one', target: 'User', localKey: 'userId', foreignKey: 'id' },
  },
  Pengeluaran: {
    dicatatBy: { type: 'one', target: 'User', localKey: 'dicatatById', foreignKey: 'id' },
  },
  Rekonsiliasi: {
    user: { type: 'one', target: 'User', localKey: 'userId', foreignKey: 'id' },
  },
  AuditLog: {
    user: { type: 'one', target: 'User', localKey: 'userId', foreignKey: 'id' },
  },
  Notifikasi: {
    pelanggan: { type: 'one', target: 'Pelanggan', localKey: 'pelangganId', foreignKey: 'id' },
    createdBy: { type: 'one', target: 'User', localKey: 'createdById', foreignKey: 'id' },
  },
  Artikel: {
    penulis: { type: 'one', target: 'User', localKey: 'penulisId', foreignKey: 'id' },
  },
  KategoriPickup: {
    pesananPickup: { type: 'many', target: 'PesananPickup', localKey: 'id', foreignKey: 'kategoriPickupId' },
  },
  PesananPickup: {
    kategoriPickup: { type: 'one', target: 'KategoriPickup', localKey: 'kategoriPickupId', foreignKey: 'id' },
    petugas: { type: 'one', target: 'Petugas', localKey: 'petugasId', foreignKey: 'id' },
    kendaraan: { type: 'one', target: 'Kendaraan', localKey: 'kendaraanId', foreignKey: 'id' },
    pelanggan: { type: 'one', target: 'Pelanggan', localKey: 'pelangganId', foreignKey: 'id' },
  },
};

const globalStore = globalThis as unknown as {
  __wastepayDemoDb?: SyntheticDatabaseState;
};

export function getDemoDbState(): SyntheticDatabaseState {
  if (!globalStore.__wastepayDemoDb) {
    globalStore.__wastepayDemoDb = createSyntheticSeedData();
  }
  return globalStore.__wastepayDemoDb;
}

export function resetSyntheticDemoDb(): SyntheticDatabaseState {
  globalStore.__wastepayDemoDb = createSyntheticSeedData();
  return globalStore.__wastepayDemoDb;
}

function cmpVal(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function resolveRelationRows(db: SyntheticDatabaseState, model: ModelName, row: any, relName: string): any[] {
  const rel = RELATIONS[model]?.[relName];
  if (!rel) return [];
  const keyVal = row?.[rel.localKey];
  if (keyVal == null) return [];
  return db[rel.target].filter((r) => r?.[rel.foreignKey] === keyVal);
}

function matchesCondition(
  db: SyntheticDatabaseState,
  model: ModelName,
  row: any,
  where: Record<string, any> | undefined
): boolean {
  if (!where || typeof where !== 'object') return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === 'AND') {
      const list = Array.isArray(cond) ? cond : [cond];
      if (!list.every((sub) => matchesCondition(db, model, row, sub))) return false;
      continue;
    }
    if (key === 'OR') {
      const list = Array.isArray(cond) ? cond : [cond];
      if (!list.some((sub) => matchesCondition(db, model, row, sub))) return false;
      continue;
    }
    if (key === 'NOT') {
      const list = Array.isArray(cond) ? cond : [cond];
      if (list.some((sub) => matchesCondition(db, model, row, sub))) return false;
      continue;
    }

    // Compound unique key e.g. userId_tenantId, pelangganId_bulan_tahun, tenantId_kode
    if (
      cond &&
      typeof cond === 'object' &&
      !Array.isArray(cond) &&
      !(cond instanceof Date) &&
      key.includes('_') &&
      !(key in row) &&
      !RELATIONS[model]?.[key]
    ) {
      if (!matchesCondition(db, model, row, cond)) return false;
      continue;
    }

    const rel = RELATIONS[model]?.[key];
    if (rel) {
      const linked = resolveRelationRows(db, model, row, key);
      if (cond === null) {
        if (linked.length > 0) return false;
        continue;
      }
      if (rel.type === 'one') {
        const subWhere = cond.is !== undefined ? cond.is : cond.isNot !== undefined ? null : cond;
        if (cond.is === null) {
          if (linked.length > 0) return false;
          continue;
        }
        if (cond.isNot !== undefined) {
          if (linked.length > 0 && matchesCondition(db, rel.target, linked[0], cond.isNot)) return false;
          continue;
        }
        if (!linked[0] || !matchesCondition(db, rel.target, linked[0], subWhere)) return false;
      } else {
        if (cond.some) {
          if (!linked.some((r) => matchesCondition(db, rel.target, r, cond.some))) return false;
        } else if (cond.none) {
          if (linked.some((r) => matchesCondition(db, rel.target, r, cond.none))) return false;
        } else if (cond.every) {
          if (!linked.every((r) => matchesCondition(db, rel.target, r, cond.every))) return false;
        }
      }
      continue;
    }

    const val = row[key];
    if (cond === null) {
      if (val !== null && val !== undefined) return false;
      continue;
    }
    if (typeof cond !== 'object' || cond instanceof Date) {
      if (val instanceof Date && cond instanceof Date) {
        if (val.getTime() !== cond.getTime()) return false;
      } else if (val !== cond) {
        return false;
      }
      continue;
    }

    const insensitive = cond.mode === 'insensitive';
    const norm = (x: unknown) => {
      const s = x == null ? '' : String(x);
      return insensitive ? s.toLowerCase() : s;
    };

    if ('equals' in cond) {
      if (cond.equals === null) {
        if (val !== null && val !== undefined) return false;
      } else if (insensitive) {
        if (norm(val) !== norm(cond.equals)) return false;
      } else if (val instanceof Date && cond.equals instanceof Date) {
        if (val.getTime() !== cond.equals.getTime()) return false;
      } else if (val !== cond.equals) {
        return false;
      }
    }
    if ('not' in cond) {
      if (cond.not === null) {
        if (val == null) return false;
      } else if (typeof cond.not === 'object' && !(cond.not instanceof Date)) {
        if (matchesCondition(db, model, { [key]: val }, { [key]: cond.not })) return false;
      } else if (val === cond.not) {
        return false;
      }
    }
    if ('in' in cond && Array.isArray(cond.in)) {
      if (!cond.in.some((item: unknown) => (insensitive ? norm(item) === norm(val) : item === val))) return false;
    }
    if ('notIn' in cond && Array.isArray(cond.notIn)) {
      if (cond.notIn.some((item: unknown) => (insensitive ? norm(item) === norm(val) : item === val))) return false;
    }
    if ('contains' in cond) {
      if (val == null || !norm(val).includes(norm(cond.contains))) return false;
    }
    if ('startsWith' in cond) {
      if (val == null || !norm(val).startsWith(norm(cond.startsWith))) return false;
    }
    if ('endsWith' in cond) {
      if (val == null || !norm(val).endsWith(norm(cond.endsWith))) return false;
    }
    if ('gt' in cond) {
      const target = cond.gt instanceof Date ? cond.gt : typeof val === 'number' ? Number(cond.gt) : cond.gt;
      if (val == null || cmpVal(val, target) <= 0) return false;
    }
    if ('gte' in cond) {
      const target = cond.gte instanceof Date ? cond.gte : typeof val === 'number' ? Number(cond.gte) : cond.gte;
      if (val == null || cmpVal(val, target) < 0) return false;
    }
    if ('lt' in cond) {
      const target = cond.lt instanceof Date ? cond.lt : typeof val === 'number' ? Number(cond.lt) : cond.lt;
      if (val == null || cmpVal(val, target) >= 0) return false;
    }
    if ('lte' in cond) {
      const target = cond.lte instanceof Date ? cond.lte : typeof val === 'number' ? Number(cond.lte) : cond.lte;
      if (val == null || cmpVal(val, target) > 0) return false;
    }
  }
  return true;
}

function sortRows(rows: any[], orderBy: any): any[] {
  if (!orderBy) return rows;
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      for (const [k, dir] of Object.entries(spec)) {
        if (k === '_count') continue;
        if (typeof dir === 'string') {
          const c = cmpVal(a?.[k], b?.[k]);
          if (c !== 0) return dir === 'desc' ? -c : c;
        } else if (dir && typeof dir === 'object' && 'sort' in dir) {
          const sortSpec = dir as { sort: 'asc' | 'desc'; nulls?: 'first' | 'last' };
          const aNull = a?.[k] == null;
          const bNull = b?.[k] == null;
          if (aNull !== bNull) {
            if (sortSpec.nulls === 'last') return aNull ? 1 : -1;
            if (sortSpec.nulls === 'first') return aNull ? -1 : 1;
          }
          const c = cmpVal(a?.[k], b?.[k]);
          if (c !== 0) return sortSpec.sort === 'desc' ? -c : c;
        }
      }
    }
    return 0;
  });
}

function projectRow(
  db: SyntheticDatabaseState,
  model: ModelName,
  row: any,
  args?: { select?: Record<string, any>; include?: Record<string, any> }
): any {
  if (!row) return null;
  const rels = RELATIONS[model] ?? {};

  const computeCount = (countSpec: any) => {
    const targetSelect = countSpec?.select ?? {};
    const out: Record<string, number> = {};
    for (const [relKey, enabled] of Object.entries(targetSelect)) {
      if (!enabled) continue;
      const linked = resolveRelationRows(db, model, row, relKey);
      if (typeof enabled === 'object' && enabled !== null && 'where' in enabled) {
        const relDef = rels[relKey];
        out[relKey] = relDef
          ? linked.filter((r) => matchesCondition(db, relDef.target, r, (enabled as any).where)).length
          : linked.length;
      } else {
        out[relKey] = linked.length;
      }
    }
    return out;
  };

  const resolveRelValue = (relKey: string, relSpec: any) => {
    const def = rels[relKey];
    if (!def) return null;
    let linked = resolveRelationRows(db, model, row, relKey);
    if (typeof relSpec === 'object' && relSpec !== null) {
      if (relSpec.where) linked = linked.filter((r) => matchesCondition(db, def.target, r, relSpec.where));
      if (relSpec.orderBy) linked = sortRows(linked, relSpec.orderBy);
      if (typeof relSpec.skip === 'number') linked = linked.slice(relSpec.skip);
      if (typeof relSpec.take === 'number') linked = linked.slice(0, relSpec.take);
    }
    if (def.type === 'one') {
      return linked[0] ? projectRow(db, def.target, linked[0], typeof relSpec === 'object' ? relSpec : undefined) : null;
    }
    return linked.map((r) => projectRow(db, def.target, r, typeof relSpec === 'object' ? relSpec : undefined));
  };

  if (args?.select) {
    const out: Record<string, any> = {};
    for (const [k, spec] of Object.entries(args.select)) {
      if (!spec) continue;
      if (k === '_count') {
        out._count = computeCount(spec);
      } else if (rels[k]) {
        out[k] = resolveRelValue(k, spec);
      } else {
        out[k] = row[k] ?? null;
      }
    }
    return out;
  }

  const copy: Record<string, any> = { ...row };
  if (args?.include) {
    for (const [k, spec] of Object.entries(args.include)) {
      if (!spec) continue;
      if (k === '_count') {
        copy._count = computeCount(spec);
      } else if (rels[k]) {
        copy[k] = resolveRelValue(k, spec);
      }
    }
  }
  return copy;
}

function nextIdFor(rows: any[], sample?: any): number | string {
  const numericIds = rows.map((r) => Number(r.id)).filter((n) => Number.isFinite(n));
  if (numericIds.length > 0 || (sample && typeof sample.id === 'number') || rows.length === 0) {
    return (numericIds.length ? Math.max(...numericIds) : 0) + 1;
  }
  return `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function applyFieldUpdate(current: any, data: Record<string, any>): any {
  const updated = { ...current };
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('increment' in v) {
        updated[k] = Number(updated[k] ?? 0) + Number(v.increment);
        continue;
      }
      if ('decrement' in v) {
        updated[k] = Number(updated[k] ?? 0) - Number(v.decrement);
        continue;
      }
      if ('set' in v) {
        updated[k] = v.set;
        continue;
      }
      if ('connect' in v && v.connect && typeof v.connect === 'object' && 'id' in v.connect) {
        updated[`${k}Id`] = v.connect.id;
        continue;
      }
    }
    updated[k] = v;
  }
  updated.updatedAt = new Date();
  return updated;
}

function createModelDelegate(db: SyntheticDatabaseState, model: ModelName) {
  const rows = () => db[model];

  const filterAndSort = (args?: any) => {
    let res = rows().filter((r) => matchesCondition(db, model, r, args?.where));
    if (args?.distinct && Array.isArray(args.distinct)) {
      const seen = new Set<string>();
      res = res.filter((r) => {
        const key = args.distinct.map((f: string) => String(r[f])).join('|');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    res = sortRows(res, args?.orderBy);
    if (typeof args?.skip === 'number' && args.skip > 0) res = res.slice(args.skip);
    if (typeof args?.take === 'number' && args.take >= 0) res = res.slice(0, args.take);
    return res;
  };

  return {
    async findMany(args?: any) {
      return filterAndSort(args).map((r) => projectRow(db, model, r, args));
    },
    async findFirst(args?: any) {
      const found = filterAndSort({ ...args, take: 1 })[0];
      return found ? projectRow(db, model, found, args) : null;
    },
    async findUnique(args: any) {
      const found = rows().find((r) => matchesCondition(db, model, r, args?.where));
      return found ? projectRow(db, model, found, args) : null;
    },
    async findUniqueOrThrow(args: any) {
      const found = await this.findUnique(args);
      if (!found) throw new Error(`[DemoPrisma] ${model} not found`);
      return found;
    },
    async count(args?: any) {
      return rows().filter((r) => matchesCondition(db, model, r, args?.where)).length;
    },
    async aggregate(args?: any) {
      const list = rows().filter((r) => matchesCondition(db, model, r, args?.where));
      const out: Record<string, any> = {};
      if (args?._count) {
        if (args._count === true) {
          out._count = list.length;
        } else {
          const cObj: Record<string, number> = {};
          for (const [f, enabled] of Object.entries(args._count)) {
            if (!enabled) continue;
            cObj[f] = f === '_all' ? list.length : list.filter((r) => r[f] != null).length;
          }
          out._count = cObj;
        }
      }
      if (args?._sum) {
        const sObj: Record<string, number | null> = {};
        for (const [f, enabled] of Object.entries(args._sum)) {
          if (!enabled) continue;
          sObj[f] = list.reduce((sum, r) => sum + Number(r[f] ?? 0), 0);
        }
        out._sum = sObj;
      }
      if (args?._avg) {
        const aObj: Record<string, number | null> = {};
        for (const [f, enabled] of Object.entries(args._avg)) {
          if (!enabled) continue;
          const nums = list.map((r) => r[f]).filter((v) => typeof v === 'number');
          aObj[f] = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
        }
        out._avg = aObj;
      }
      if (args?._min) {
        const mObj: Record<string, any> = {};
        for (const [f, enabled] of Object.entries(args._min)) {
          if (!enabled) continue;
          const vals = list.map((r) => r[f]).filter((v) => v != null).sort(cmpVal);
          mObj[f] = vals[0] ?? null;
        }
        out._min = mObj;
      }
      if (args?._max) {
        const mObj: Record<string, any> = {};
        for (const [f, enabled] of Object.entries(args._max)) {
          if (!enabled) continue;
          const vals = list.map((r) => r[f]).filter((v) => v != null).sort(cmpVal);
          mObj[f] = vals[vals.length - 1] ?? null;
        }
        out._max = mObj;
      }
      return out;
    },
    async groupBy(args: any) {
      const list = rows().filter((r) => matchesCondition(db, model, r, args?.where));
      const by: string[] = Array.isArray(args.by) ? args.by : [args.by];
      const groups = new Map<string, any[]>();
      for (const r of list) {
        const key = JSON.stringify(by.map((f) => r[f] ?? null));
        const arr = groups.get(key) ?? [];
        arr.push(r);
        groups.set(key, arr);
      }
      const res: any[] = [];
      for (const items of groups.values()) {
        const entry: Record<string, any> = {};
        for (const f of by) entry[f] = items[0][f] ?? null;
        if (args._count) {
          if (args._count === true) entry._count = items.length;
          else {
            entry._count = {};
            for (const [f, enabled] of Object.entries(args._count)) {
              if (enabled) entry._count[f] = f === '_all' ? items.length : items.filter((r) => r[f] != null).length;
            }
          }
        }
        if (args._sum) {
          entry._sum = {};
          for (const [f, enabled] of Object.entries(args._sum)) {
            if (enabled) entry._sum[f] = items.reduce((s, r) => s + Number(r[f] ?? 0), 0);
          }
        }
        res.push(entry);
      }
      return res;
    },
    async create(args: any) {
      const now = new Date();
      const input = { ...(args?.data ?? {}) };
      for (const [k, v] of Object.entries(input)) {
        if (v && typeof v === 'object' && !(v instanceof Date) && 'connect' in v && (v as any).connect?.id !== undefined) {
          input[`${k}Id`] = (v as any).connect.id;
          delete input[k];
        }
      }
      const record = {
        id: input.id ?? nextIdFor(rows(), rows()[0]),
        createdAt: now,
        updatedAt: now,
        ...input,
      };
      rows().push(record);
      return projectRow(db, model, record, args);
    },
    async createMany(args: any) {
      const list = Array.isArray(args?.data) ? args.data : [];
      for (const item of list) {
        await this.create({ data: item });
      }
      return { count: list.length };
    },
    async update(args: any) {
      const list = rows();
      const idx = list.findIndex((r) => matchesCondition(db, model, r, args?.where));
      if (idx === -1) throw new Error(`[DemoPrisma] ${model} update target not found`);
      list[idx] = applyFieldUpdate(list[idx], args?.data ?? {});
      return projectRow(db, model, list[idx], args);
    },
    async updateMany(args: any) {
      const list = rows();
      let count = 0;
      for (let i = 0; i < list.length; i++) {
        if (matchesCondition(db, model, list[i], args?.where)) {
          list[i] = applyFieldUpdate(list[i], args?.data ?? {});
          count++;
        }
      }
      return { count };
    },
    async upsert(args: any) {
      const existing = rows().find((r) => matchesCondition(db, model, r, args?.where));
      if (existing) {
        return this.update({ where: args.where, data: args.update, select: args.select, include: args.include });
      }
      return this.create({ data: args.create, select: args.select, include: args.include });
    },
    async delete(args: any) {
      const list = rows();
      const idx = list.findIndex((r) => matchesCondition(db, model, r, args?.where));
      if (idx === -1) throw new Error(`[DemoPrisma] ${model} delete target not found`);
      const [removed] = list.splice(idx, 1);
      return projectRow(db, model, removed, args);
    },
    async deleteMany(args?: any) {
      const list = rows();
      const before = list.length;
      db[model] = list.filter((r) => !matchesCondition(db, model, r, args?.where)) as any;
      return { count: before - db[model].length };
    },
  };
}

function extractSqlStringsAndValues(query: unknown, values: unknown[]): { sql: string; params: unknown[] } {
  if (typeof query === 'string') return { sql: query, params: values };
  if (Array.isArray(query)) return { sql: query.join(' '), params: values };
  if (query && typeof query === 'object' && 'strings' in query) {
    const q = query as { strings: readonly string[]; values?: readonly unknown[] };
    return { sql: q.strings.join(' '), params: [...(q.values ?? [])] };
  }
  if (query && typeof query === 'object' && 'sql' in query) {
    const q = query as { sql: string; values?: readonly unknown[] };
    return { sql: q.sql, params: [...(q.values ?? [])] };
  }
  return { sql: String(query ?? ''), params: values };
}

const ALLOWED_LOCK_TABLES = new Set([
  'tagihan',
  'pengangkutan',
  'kecamatanquota',
  'house',
  'tenant',
  'tenantpayout',
]);

function normalizeAndPrecheckSql(sql: string): string | null {
  const compact = sql.replace(/\s+/g, ' ').trim();
  const lower = compact.toLowerCase();
  if (!lower || lower.includes(';') || lower.includes('--') || lower.includes('/*') || lower.includes('*/')) {
    return null;
  }
  // Defense-in-depth against write DML/DDL and system catalogs even before allowlist matching
  const withoutRowLock = lower.replace(/\bfor\s+update\b/g, 'for_row_lock');
  if (/\b(drop|alter|create|delete|insert|update|truncate|grant|revoke|copy|union|into|pg_shadow|pg_authid|pg_user|pg_sleep|information_schema)\b/.test(withoutRowLock)) {
    return null;
  }
  return lower;
}

function matchAllowlistedRowLockTable(lower: string): string | null {
  const m = /^select\s+[a-z0-9_.," *]+\s+from\s+"([a-z0-9_]+)"(?:\s+[a-z]+)?(?:\s+join\s+"(?:jadwal|rute|petugas|pelanggan|house)"\s+[a-z]+\s+on\s+[a-z0-9_."= ]+)*\s+where\s+[a-z0-9_."= <>()']+?\s+for\s+update(?:\s+of\s+[a-z]+(?:\s+for\s+share\s+of\s+[a-z, ]+)?)?$/.exec(
    lower
  );
  if (!m) return null;
  const table = m[1];
  return ALLOWED_LOCK_TABLES.has(table) ? table : null;
}

function handleSyntheticRawQuery(db: SyntheticDatabaseState, query: unknown, values: unknown[]) {
  const { sql, params } = extractSqlStringsAndValues(query, values);
  const lower = normalizeAndPrecheckSql(sql);
  if (!lower) {
    throw new Error('[DemoPrisma] Arbitrary SQL execution is prohibited in demo mode');
  }

  // 1. Session GUC config (set_config / SET LOCAL ROLE)
  if (
    /^select\s+set_config\(\s*'[a-z0-9_.]+'\s*,\s*(?:'[^']*'|)\s*,\s*(?:true|false)\s*\)$/.test(lower) ||
    /^set\s+local\s+role\s+wastepay_[a-z_]+$/.test(lower)
  ) {
    return [];
  }

  // 2. Explicit row-level lock queries on allowlisted operational/settlement tables only
  if (matchAllowlistedRowLockTable(lower)) {
    return [];
  }

  // 3. Narrow column read on TenantPaymentConfig (no merchantCode/apiKey)
  if (
    /^select\s+"commissionratewastepay"\s*,\s*"commissionratemitra"\s+from\s+"tenantpaymentconfig"\s+where\s+"tenantid"\s*=\s*limit\s+1$/.test(
      lower
    )
  ) {
    const tenantId = String(params[0] ?? '');
    return db.TenantPaymentConfig.filter((c) => c.tenantId === tenantId).map((c) => ({
      commissionRateWastepay: c.commissionRateWastepay,
      commissionRateMitra: c.commissionRateMitra,
    }));
  }

  // 4. Dashboard: Per-kelurahan lunas percentage (anchored structural match)
  if (
    /^select\s+k\.nama\s+as\s+kelurahan\b[\s\S]*\bpersen_lunas\b[\s\S]*\bfrom\s+"tagihan"\b[\s\S]*\blimit\s+8$/.test(
      lower
    )
  ) {
    const bulan = Number(params[0] ?? new Date().getMonth() + 1);
    const tahun = Number(params[1] ?? new Date().getFullYear());
    const tenantId = typeof params[2] === 'string' ? params[2] : undefined;
    const byKel = new Map<string, { total: number; lunas: number }>();

    for (const t of db.Tagihan) {
      if (t.deletedAt || t.bulan !== bulan || t.tahun !== tahun) continue;
      const p = db.Pelanggan.find((c) => c.id === t.pelangganId && !c.deletedAt);
      if (!p) continue;
      if (tenantId && t.tenantId !== tenantId && p.tenantId !== tenantId) continue;
      const kel = db.Kelurahan.find((k) => k.id === p.kelurahanId)?.nama || 'Belum Ditentukan';
      const cur = byKel.get(kel) ?? { total: 0, lunas: 0 };
      cur.total += 1;
      if (t.status === 'lunas') cur.lunas += 1;
      byKel.set(kel, cur);
    }

    return Array.from(byKel.entries())
      .map(([kelurahan, stat]) => ({
        kelurahan,
        total_tagihan: stat.total,
        lunas: stat.lunas,
        persen_lunas: stat.total ? Math.round((stat.lunas * 100) / stat.total) : 0,
      }))
      .sort((a, b) => a.persen_lunas - b.persen_lunas)
      .slice(0, 8);
  }

  // 5. Dashboard: Top 5 Tunggakan (anchored structural match)
  if (
    /^select\s+p\.nama\s+as\s+nama\b[\s\S]*\bjumlah_tagihan\b[\s\S]*\bfrom\s+"tagihan"\b[\s\S]*\blimit\s+5$/.test(
      lower
    )
  ) {
    const tenantId = typeof params[0] === 'string' ? params[0] : undefined;
    const byPel = new Map<number, { nama: string; kode: string; wilayah: string; total: number; jumlah_tagihan: number }>();

    for (const t of db.Tagihan) {
      if (t.deletedAt || !['belum_bayar', 'tunggakan'].includes(t.status)) continue;
      const p = db.Pelanggan.find((c) => c.id === t.pelangganId && !c.deletedAt);
      if (!p) continue;
      if (tenantId && t.tenantId !== tenantId && p.tenantId !== tenantId) continue;
      const kel = db.Kelurahan.find((k) => k.id === p.kelurahanId)?.nama || '—';
      const cur = byPel.get(p.id) ?? {
        nama: p.nama,
        kode: p.kodePelanggan,
        wilayah: kel,
        total: 0,
        jumlah_tagihan: 0,
      };
      cur.total += Number(t.jumlah || 0) + Number(t.denda || 0);
      cur.jumlah_tagihan += 1;
      byPel.set(p.id, cur);
    }

    return Array.from(byPel.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }

  throw new Error('[DemoPrisma] Arbitrary SQL execution is prohibited in demo mode');
}

function handleSyntheticExecuteRaw(query: unknown, values: unknown[]): number {
  const { sql } = extractSqlStringsAndValues(query, values);
  const lower = normalizeAndPrecheckSql(sql);
  if (!lower) {
    throw new Error('[DemoPrisma] Arbitrary SQL execution is prohibited in demo mode');
  }
  if (
    /^select\s+set_config\(\s*'[a-z0-9_.]+'\s*,\s*(?:'[^']*'|)\s*,\s*(?:true|false)\s*\)$/.test(lower) ||
    /^set\s+local\s+role\s+wastepay_[a-z_]+$/.test(lower) ||
    matchAllowlistedRowLockTable(lower) === 'kecamatanquota'
  ) {
    return 1;
  }
  throw new Error('[DemoPrisma] Arbitrary SQL execution is prohibited in demo mode');
}

export function createSyntheticPrismaClient(): any {
  const client: Record<string, any> = {};
  let txTail: Promise<unknown> = Promise.resolve();

  const buildDelegateProxy = (target: Record<string, any>) => {
    for (const [prop, modelName] of Object.entries(MODEL_NAMES)) {
      Object.defineProperty(target, prop, {
        enumerable: true,
        get() {
          return createModelDelegate(getDemoDbState(), modelName);
        },
      });
    }
    target.$queryRaw = async (query: unknown, ...values: unknown[]) => {
      return handleSyntheticRawQuery(getDemoDbState(), query, values);
    };
    target.$executeRaw = async (query: unknown, ...values: unknown[]) => {
      return handleSyntheticExecuteRaw(query, values);
    };
    target.$connect = async () => {};
    target.$disconnect = async () => {};
    return target;
  };

  buildDelegateProxy(client);

  const txClient = buildDelegateProxy({});
  txClient.$transaction = async (arg: unknown) => {
    if (typeof arg === 'function') {
      return (arg as (tx: unknown) => Promise<unknown>)(txClient);
    }
    if (Array.isArray(arg)) {
      return Promise.all(arg);
    }
    return [];
  };

  client.$transaction = async (arg: unknown) => {
    const runAtomic = async () => {
      const db = getDemoDbState();
      const snapshot = structuredClone(db);
      try {
        if (typeof arg === 'function') {
          return await (arg as (tx: unknown) => Promise<unknown>)(txClient);
        }
        if (Array.isArray(arg)) {
          return await Promise.all(arg);
        }
        return [];
      } catch (err) {
        // Roll back synthetic database state atomically on transaction failure
        Object.assign(db, snapshot);
        throw err;
      }
    };
    const next = txTail.then(runAtomic, runAtomic);
    txTail = next.catch(() => {});
    return next;
  };

  return client;
}
