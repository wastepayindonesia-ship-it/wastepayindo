import { DEMO_IDENTITIES, DEMO_PREVIEW_IDENTITIES } from './security';

const DEPOK_KECAMATAN_LIST = [
  'Beji', 'Bojongsari', 'Cilodong', 'Cimanggis', 'Cinere',
  'Cipayung', 'Limo', 'Pancoran Mas', 'Sawangan', 'Sukmajaya', 'Tapos',
];

export interface SyntheticDatabaseState {
  Tenant: any[];
  TenantDomain: any[];
  TenantPaymentConfig: any[];
  TenantWhatsAppConfig: any[];
  TenantQuotaUsage: any[];
  TenantSubscription: any[];
  MitraRegistration: any[];
  KecamatanQuota: any[];
  TenantKecamatanAllocation: any[];
  TenantLedger: any[];
  TenantPayout: any[];
  User: any[];
  TenantMembership: any[];
  Kelurahan: any[];
  Wilayah: any[];
  Zona: any[];
  ZonaPetugas: any[];
  KategoriTarif: any[];
  Paket: any[];
  Estate: any[];
  EstateArea: any[];
  House: any[];
  Occupancy: any[];
  Petugas: any[];
  LokasiPetugas: any[];
  Kendaraan: any[];
  LokasiKendaraan: any[];
  TitikTransit: any[];
  Tpa: any[];
  Rute: any[];
  Jadwal: any[];
  Pelanggan: any[];
  Tagihan: any[];
  Pembayaran: any[];
  DuitkuTransaction: any[];
  Pengangkutan: any[];
  Komplain: any[];
  LiburSementara: any[];
  Pengumuman: any[];
  Pengeluaran: any[];
  AuditLog: any[];
  Notifikasi: any[];
  Rekonsiliasi: any[];
  Pengaturan: any[];
  Absensi: any[];
  KlaimPetugas: any[];
  ChatPesan: any[];
  Artikel: any[];
  Produk: any[];
  ShopeeAffiliateProduct: any[];
  MarketplaceOrder: any[];
  MarketplaceOrderItem: any[];
  KategoriPickup: any[];
  PesananPickup: any[];
  SellerProfile: any[];
  Category: any[];
  Product: any[];
  ProductImage: any[];
  Cart: any[];
  CartItem: any[];
  Order: any[];
  SellerOrder: any[];
  OrderItem: any[];
  Payment: any[];
  Shipment: any[];
}

export function createSyntheticSeedData(now = new Date()): SyntheticDatabaseState {
  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const monthDate = (offset: number, day = 10) => new Date(year, monthIdx - offset, day, 9, 30, 0);
  const todayStart = new Date(year, monthIdx, now.getDate(), 7, 0, 0);

  const Tenant = [
    {
      id: 'tenant-pilot-upsheru',
      slug: 'upsheru',
      namaMitra: 'Mitra Hijau Depok (Demo)',
      penanggungJawab: 'Pengelola Operasional Depok',
      status: 'aktif',
      tipePengelola: 'tps3r',
      paketLangganan: 'starter',
      customDomain: null,
      subdomain: 'hijau-depok.wastepay.demo.invalid',
      logoUrl: '/images/wastepay-indonesia-logo.svg',
      warnaTema: '#047857',
      catatan: 'Unit Pengelolaan & Retribusi Kebersihan TPS 3R (Data Simulasi)',
      alamat: 'Jl. Simulasi Kalibaru No. 10, Cilodong, Depok',
      kota: 'Kota Depok',
      kecamatanUtama: 'Cilodong',
      provinsi: 'Jawa Barat',
      email: 'mitra-hijau@wastepay.demo.invalid',
      noTelepon: '08000000101',
      fiturAktif: JSON.stringify({
        retribusiSampah: true,
        tabunganSampah: true,
        jemputSampah: true,
        jualOfftaker: true,
        qrisDuitku: true,
        whatsappNotif: true,
        marketplace: true,
        artikel: true,
        ai_command: true,
        pickup_incidental: true,
        sticker: true,
        transit_tpa: true,
        chat_internal: true,
        absensi_klaim: true,
      }),
      dbConnectionString: null,
      dbSchemaName: null,
      createdAt: daysAgo(180),
      updatedAt: daysAgo(1),
    },
    {
      id: 'tenant-demo-sawangan',
      slug: 'mitra-sawangan',
      namaMitra: 'Mitra Bersih Sawangan (Demo)',
      penanggungJawab: 'Koordinator Sawangan (Demo)',
      status: 'aktif',
      tipePengelola: 'bank_sampah',
      paketLangganan: 'pro',
      customDomain: null,
      subdomain: 'sawangan.wastepay.demo.invalid',
      logoUrl: '/images/wastepay-indonesia-logo.svg',
      warnaTema: '#0284c7',
      catatan: 'Pengelola Kebersihan Wilayah Sawangan (Data Simulasi)',
      alamat: 'Jl. Simulasi Raya Sawangan No. 22, Depok',
      kota: 'Kota Depok',
      kecamatanUtama: 'Sawangan',
      provinsi: 'Jawa Barat',
      email: 'sawangan@wastepay.demo.invalid',
      noTelepon: '08000000102',
      fiturAktif: JSON.stringify({ retribusiSampah: true, marketplace: true, transit_tpa: true }),
      dbConnectionString: null,
      dbSchemaName: null,
      createdAt: daysAgo(120),
      updatedAt: daysAgo(2),
    },
    {
      id: 'tenant-demo-cinere',
      slug: 'mitra-cinere',
      namaMitra: 'Mitra Asri Cinere (Demo)',
      penanggungJawab: 'Koordinator Cinere (Demo)',
      status: 'aktif',
      tipePengelola: 'tps3r',
      paketLangganan: 'starter',
      customDomain: null,
      subdomain: 'cinere.wastepay.demo.invalid',
      logoUrl: '/images/wastepay-indonesia-logo.svg',
      warnaTema: '#64748b',
      catatan: 'Mitra dalam peninjauan (Data Simulasi)',
      alamat: 'Jl. Simulasi Cinere No. 5, Depok',
      kota: 'Kota Depok',
      kecamatanUtama: 'Cinere',
      provinsi: 'Jawa Barat',
      email: 'cinere@wastepay.demo.invalid',
      noTelepon: '08000000103',
      fiturAktif: JSON.stringify({ retribusiSampah: true }),
      dbConnectionString: null,
      dbSchemaName: null,
      createdAt: daysAgo(60),
      updatedAt: daysAgo(5),
    },
  ];

  const TenantDomain = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', domain: 'hijau-depok.wastepay.demo.invalid', isVerified: true, createdAt: daysAgo(180) },
    { id: 2, tenantId: 'tenant-demo-sawangan', domain: 'sawangan.wastepay.demo.invalid', isVerified: true, createdAt: daysAgo(120) },
  ];

  const TenantPaymentConfig = Tenant.map((t, idx) => ({
    id: idx + 1,
    tenantId: t.id,
    gatewayMode: 'centralized_pool',
    merchantCode: null,
    apiKey: null,
    feeBearerPolicy: 'hybrid',
    adminFeeQris: 1500,
    adminFeeVa: 3500,
    adminFeeEwallet: 2000,
    platformFeeNominal: 0,
    platformFeeRate: 10,
    commissionRateWastepay: 10,
    commissionRateMitra: 5,
    bankName: 'Bank Demo Nusantara',
    bankAccountNumber: `0000123400${idx + 1}`,
    bankAccountHolder: t.namaMitra,
    payoutSchedule: 'weekly',
    aktif: true,
    createdAt: daysAgo(180),
    updatedAt: daysAgo(1),
  }));

  const TenantWhatsAppConfig = Tenant.map((t, idx) => ({
    id: `wa-cfg-${idx + 1}`,
    tenantId: t.id,
    gatewayMode: 'dedicated_mitra',
    provider: 'fonnte',
    waNumber1: `0800000010${idx + 1}`,
    waApiKey1: null,
    waLabel1: 'Nomor Utama (Simulasi Demo)',
    waNumber2: null,
    waApiKey2: null,
    waLabel2: 'Nomor CS (Simulasi Demo)',
    adminPhone: null,
    ownerPhone: null,
    waGroupTagihan: null,
    waGroupPengaduan: null,
    blastDelayMs: 1500,
    autoSendEnabled: false,
    createdAt: daysAgo(180),
    updatedAt: daysAgo(1),
  }));

  const TenantQuotaUsage = Tenant.map((t, idx) => ({
    id: `quota-usage-${idx + 1}`,
    tenantId: t.id,
    kuotaBulanan: 1000,
    kuotaTopup: 0,
    pesanTerkirim: idx === 0 ? 48 : 12,
    pesanGagal: 0,
    overdraftUsed: 0,
    biayaPerPesanOverage: 150,
    periodeMulai: daysAgo(15),
    periodeBerakhir: new Date(now.getTime() + 15 * 86_400_000),
    alert80SentAt: null,
    alert100SentAt: null,
    createdAt: daysAgo(15),
    updatedAt: daysAgo(1),
  }));

  const TenantSubscription = [
    {
      id: 'sub-demo-1',
      tenantId: 'tenant-pilot-upsheru',
      planName: 'percontohan',
      status: 'aktif',
      startDate: daysAgo(180),
      endDate: null,
      billingCycle: 'monthly',
      pricePerMonth: 0,
      domainSetupFee: 0,
      setupFeePaid: true,
      autoRenew: true,
      createdAt: daysAgo(180),
      updatedAt: daysAgo(1),
    },
    {
      id: 'sub-demo-3',
      tenantId: 'tenant-demo-cinere',
      planName: 'starter',
      status: 'aktif',
      startDate: daysAgo(60),
      endDate: null,
      billingCycle: 'monthly',
      pricePerMonth: 349000,
      domainSetupFee: 0,
      setupFeePaid: true,
      autoRenew: true,
      createdAt: daysAgo(60),
      updatedAt: daysAgo(1),
    },
    {
      id: 'sub-demo-2',
      tenantId: 'tenant-demo-sawangan',
      planName: 'pro',
      status: 'aktif',
      startDate: daysAgo(120),
      endDate: null,
      billingCycle: 'monthly',
      pricePerMonth: 0,
      domainSetupFee: 0,
      setupFeePaid: true,
      autoRenew: true,
      createdAt: daysAgo(120),
      updatedAt: daysAgo(1),
    },
  ];

  const MitraRegistration = [
    {
      id: 1,
      namaLengkap: 'Hendra Wijaya (Demo)',
      namaInstansi: 'Koperasi Bersih Sukmajaya (Demo)',
      jenisUsaha: 'tps3r',
      noWhatsapp: '08000000201',
      email: 'sukmajaya@wastepay.demo.invalid',
      kota: 'Kota Depok',
      kecamatan: 'Sukmajaya',
      estimasiWarga: 450,
      kebutuhanDb: 'dedicated',
      status: 'menunggu_review',
      catatanAdmin: 'Pengajuan kemitraan TPS 3R wilayah Sukmajaya (Simulasi)',
      tenantId: null,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
    },
    {
      id: 2,
      namaLengkap: 'Rina Kusuma (Demo)',
      namaInstansi: 'BUMDes Limo Hijau (Demo)',
      jenisUsaha: 'bank_sampah',
      noWhatsapp: '08000000202',
      email: 'limo@wastepay.demo.invalid',
      kota: 'Kota Depok',
      kecamatan: 'Limo',
      estimasiWarga: 320,
      kebutuhanDb: 'shared',
      status: 'menunggu_review',
      catatanAdmin: 'Kesiapan armada pickup 2 unit (Simulasi)',
      tenantId: null,
      createdAt: daysAgo(7),
      updatedAt: daysAgo(7),
    },
    {
      id: 3,
      namaLengkap: 'Ahmad Fauzi (Demo)',
      namaInstansi: 'Mitra Hijau Depok (Demo)',
      jenisUsaha: 'tps3r',
      noWhatsapp: '08000000101',
      email: 'mitra-hijau@wastepay.demo.invalid',
      kota: 'Kota Depok',
      kecamatan: 'Cilodong',
      estimasiWarga: 600,
      kebutuhanDb: 'dedicated',
      status: 'disetujui',
      catatanAdmin: 'Mitra pilot aktif',
      tenantId: 'tenant-pilot-upsheru',
      createdAt: daysAgo(180),
      updatedAt: daysAgo(175),
    },
  ];

  const KecamatanQuota = DEPOK_KECAMATAN_LIST.map((kec, i) => ({
    id: i + 1,
    kota: 'Kota Depok',
    kecamatan: kec,
    kodeKemendagri: `3276${String(i + 1).padStart(2, '0')}`,
    minMitra: 1,
    maxMitra: 5,
    aktif: true,
    createdAt: daysAgo(180),
    updatedAt: daysAgo(1),
  }));

  const TenantKecamatanAllocation = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', kecamatanQuotaId: 1, kecamatan: 'Cilodong', kelurahanFokus: 'Kalibaru', status: 'AKTIF', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-demo-sawangan', kecamatanQuotaId: 2, kecamatan: 'Sawangan', kelurahanFokus: 'Sawangan Baru', status: 'AKTIF', createdAt: daysAgo(120), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-demo-cinere', kecamatanQuotaId: 3, kecamatan: 'Cinere', kelurahanFokus: 'Cinere', status: 'RESERVED', createdAt: daysAgo(60), updatedAt: daysAgo(1) },
  ];

  const Kelurahan = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'Kalibaru', kode: 'KAL', kecamatan: 'Cilodong', kota: 'Kota Depok', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', nama: 'Jatimulya', kode: 'JTM', kecamatan: 'Cilodong', kota: 'Kota Depok', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', nama: 'Sukamaju', kode: 'SKM', kecamatan: 'Cilodong', kota: 'Kota Depok', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-demo-sawangan', nama: 'Sawangan Baru', kode: 'SWB', kecamatan: 'Sawangan', kota: 'Kota Depok', createdAt: daysAgo(120), updatedAt: daysAgo(1) },
    { id: 5, tenantId: 'tenant-demo-cinere', nama: 'Cinere', kode: 'CNR', kecamatan: 'Cinere', kota: 'Kota Depok', createdAt: daysAgo(60), updatedAt: daysAgo(1) },
    { id: 6, tenantId: 'tenant-demo-cinere', nama: 'Cinere Kolong', kode: 'CNK', kecamatan: 'Cinere', kota: 'Kota Depok', createdAt: daysAgo(60), updatedAt: daysAgo(1) },
  ];

  const Zona = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'Zona Kalibaru Utara', keterangan: 'Cluster & RT 01-03', warna: '#10b981', kelurahanId: 1, createdAt: daysAgo(150), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', nama: 'Zona Kalibaru Selatan', keterangan: 'Cluster & RT 04-06', warna: '#06b6d4', kelurahanId: 1, createdAt: daysAgo(150), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', nama: 'Zona Jatimulya Barat', keterangan: 'Perumahan Griya Asri', warna: '#3b82f6', kelurahanId: 2, createdAt: daysAgo(140), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-pilot-upsheru', nama: 'Zona Sukamaju Timur', keterangan: 'Komersial & Ruko', warna: '#f59e0b', kelurahanId: 3, createdAt: daysAgo(130), updatedAt: daysAgo(1) },
    { id: 5, tenantId: 'tenant-demo-sawangan', nama: 'Zona Sawangan Utama', keterangan: 'Perumahan Sawangan', warna: '#8b5cf6', kelurahanId: 4, createdAt: daysAgo(110), updatedAt: daysAgo(1) },
    { id: 6, tenantId: 'tenant-demo-cinere', nama: 'Zona Cinere Utama', keterangan: 'Perumahan Cinere', warna: '#0ea5e9', kelurahanId: 5, createdAt: daysAgo(60), updatedAt: daysAgo(1) },
  ];

  const Wilayah = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'RT 01 / RW 01 Kalibaru', rt: '01', rw: '01', kelurahanId: 1, zonaId: 1, createdAt: daysAgo(150), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', nama: 'RT 02 / RW 01 Kalibaru', rt: '02', rw: '01', kelurahanId: 1, zonaId: 1, createdAt: daysAgo(150), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', nama: 'RT 04 / RW 02 Kalibaru', rt: '04', rw: '02', kelurahanId: 1, zonaId: 2, createdAt: daysAgo(150), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-pilot-upsheru', nama: 'RT 01 / RW 03 Jatimulya', rt: '01', rw: '03', kelurahanId: 2, zonaId: 3, createdAt: daysAgo(140), updatedAt: daysAgo(1) },
    { id: 5, tenantId: 'tenant-pilot-upsheru', nama: 'RT 02 / RW 05 Sukamaju', rt: '02', rw: '05', kelurahanId: 3, zonaId: 4, createdAt: daysAgo(130), updatedAt: daysAgo(1) },
    { id: 6, tenantId: 'tenant-demo-sawangan', nama: 'RT 01 / RW 01 Sawangan', rt: '01', rw: '01', kelurahanId: 4, zonaId: 5, createdAt: daysAgo(110), updatedAt: daysAgo(1) },
    { id: 7, tenantId: 'tenant-demo-cinere', nama: 'RT 01 / RW 01 Cinere', rt: '01', rw: '01', kelurahanId: 5, zonaId: 6, createdAt: daysAgo(60), updatedAt: daysAgo(1) },
  ];

  const KategoriTarif = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', kategori: 'level_1', label: 'Rumah Tangga', tarif: 40000, deskripsi: 'Rutin 3x / minggu (Rumah Tangga / Cluster)', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', kategori: 'level_2', label: 'Rumah Tingkat / Cluster Plus', tarif: 60000, deskripsi: 'Rutin 3x / minggu (Volume Kecil–Sedang)', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', kategori: 'level_3', label: 'Ruko / UMKM & Usaha Kecil', tarif: 100000, deskripsi: 'Rutin 3–4x / minggu (Niaga & Usaha)', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-pilot-upsheru', kategori: 'level_4', label: 'Kosan / Rumah Makan', tarif: 150000, deskripsi: 'Rutin 4–5x / minggu (Volume Komersial)', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 5, tenantId: 'tenant-demo-sawangan', kategori: 'level_1', label: 'Rumah Tangga Sawangan', tarif: 40000, deskripsi: 'Tarif standar Sawangan', createdAt: daysAgo(120), updatedAt: daysAgo(1) },
    { id: 6, tenantId: 'tenant-demo-cinere', kategori: 'level_1', label: 'Rumah Tangga Cinere', tarif: 45000, deskripsi: 'Tarif standar Cinere', createdAt: daysAgo(60), updatedAt: daysAgo(1) },
  ];

  const Paket = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', kode: 'paket_langganan', nama: 'Paket Langganan', harga: 40000, deskripsi: 'Pengangkutan sampah rutin rumah tangga 3x seminggu', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', kode: 'paket_cluster', nama: 'Paket Cluster (3x/Minggu)', harga: 50000, deskripsi: 'Pengangkutan Senin, Rabu, Jumat untuk perumahan cluster', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', kode: 'paket_niaga', nama: 'Paket Komersial (Niaga)', harga: 100000, deskripsi: 'Pengangkutan intensif ruko, warung, dan UMKM', createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-demo-sawangan', kode: 'paket_sawangan', nama: 'Paket Sawangan Standar', harga: 40000, deskripsi: 'Selasa & Jumat', createdAt: daysAgo(120), updatedAt: daysAgo(1) },
    { id: 5, tenantId: 'tenant-demo-cinere', kode: 'paket_cinere', nama: 'Paket Cinere Standar', harga: 45000, deskripsi: 'Senin & Kamis', createdAt: daysAgo(60), updatedAt: daysAgo(1) },
  ];

  const Estate = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', kode: 'EST-KAL-01', nama: 'Cluster Kalibaru Residence', alamat: 'Jl. Kalibaru Simulasi No. 1', kota: 'Kota Depok', kecamatan: 'Cilodong', status: 'aktif', catatan: 'Estate utama demo operasional & kasir', createdAt: daysAgo(160), updatedAt: daysAgo(2) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', kode: 'EST-JTM-02', nama: 'Griya Jatimulya Asri', alamat: 'Jl. Jatimulya Simulasi No. 8', kota: 'Kota Depok', kecamatan: 'Cilodong', status: 'aktif', catatan: 'Perumahan tahap 2', createdAt: daysAgo(140), updatedAt: daysAgo(2) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', kode: 'EST-SKM-03', nama: 'Komplek Sukamaju Permai', alamat: 'Jl. Sukamaju Simulasi No. 14', kota: 'Kota Depok', kecamatan: 'Cilodong', status: 'aktif', catatan: null, createdAt: daysAgo(120), updatedAt: daysAgo(3) },
    { id: 4, tenantId: 'tenant-demo-sawangan', kode: 'EST-SWB-01', nama: 'Taman Sawangan Regency', alamat: 'Jl. Sawangan Simulasi No. 3', kota: 'Kota Depok', kecamatan: 'Sawangan', status: 'aktif', catatan: null, createdAt: daysAgo(110), updatedAt: daysAgo(2) },
    { id: 5, tenantId: 'tenant-demo-cinere', kode: 'EST-CNR-01', nama: 'Cinere Residence', alamat: 'Jl. Cinere Simulasi No. 7', kota: 'Kota Depok', kecamatan: 'Cinere', status: 'aktif', catatan: 'Estate demo Cinere', createdAt: daysAgo(60), updatedAt: daysAgo(2) },
  ];

  const EstateArea = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', estateId: 1, tipe: 'blok', nama: 'Blok A (Meranti)', urutan: 1, createdAt: daysAgo(160), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', estateId: 1, tipe: 'blok', nama: 'Blok B (Cendana)', urutan: 2, createdAt: daysAgo(160), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', estateId: 2, tipe: 'blok', nama: 'Blok C (Anggrek)', urutan: 1, createdAt: daysAgo(140), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-pilot-upsheru', estateId: 3, tipe: 'blok', nama: 'Blok D (Kenanga)', urutan: 1, createdAt: daysAgo(120), updatedAt: daysAgo(1) },
    { id: 5, tenantId: 'tenant-demo-sawangan', estateId: 4, tipe: 'cluster', nama: 'Cluster Dahlia', urutan: 1, createdAt: daysAgo(110), updatedAt: daysAgo(1) },
    { id: 6, tenantId: 'tenant-demo-cinere', estateId: 5, tipe: 'cluster', nama: 'Cluster Melati', urutan: 1, createdAt: daysAgo(60), updatedAt: daysAgo(1) },
  ];

  const User = [
    ...[...Object.values(DEMO_IDENTITIES), ...DEMO_PREVIEW_IDENTITIES].map((u) => ({
      id: u.id,
      email: u.email,
      password: 'demo-scrypt-only-never-used',
      nama: u.nama,
      role: u.role,
      customerId: u.customerId,
      noTelepon: `080000009${String(u.id).slice(-2)}`,
      foto: null,
      aktif: true,
      tokenVersion: u.tokenVersion,
      tenantId: u.tenantId,
      createdAt: daysAgo(180),
      updatedAt: daysAgo(1),
    })),
    { id: 9010, email: 'petugas2@wastepay.demo.invalid', password: 'disabled', nama: 'Agus Setiawan (Driver Demo 2)', role: 'petugas', customerId: null, noTelepon: '08000000910', foto: null, aktif: true, tokenVersion: 1, tenantId: 'tenant-pilot-upsheru', createdAt: daysAgo(120), updatedAt: daysAgo(1) },
    { id: 9011, email: 'petugas3@wastepay.demo.invalid', password: 'disabled', nama: 'Dedi Pratama (Driver Demo 3)', role: 'petugas', customerId: null, noTelepon: '08000000911', foto: null, aktif: true, tokenVersion: 1, tenantId: 'tenant-pilot-upsheru', createdAt: daysAgo(120), updatedAt: daysAgo(1) },
  ];

  const TenantMembership = [...Object.values(DEMO_IDENTITIES), ...DEMO_PREVIEW_IDENTITIES]
    .filter((u) => u.role !== 'superadmin')
    .map((u, idx) => ({
      id: idx + 1,
      userId: u.id,
      tenantId: u.tenantId,
      role: u.role,
      aktif: true,
      estateId: u.estateId,
      createdAt: daysAgo(180),
      updatedAt: daysAgo(1),
    }));

  const Petugas = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', userId: 9005, nama: 'Budi Santoso (Driver Demo)', noTelepon: '08000000301', email: 'driver1@wastepay.demo.invalid', jabatan: 'angkut', kelurahanId: 1, wilayahId: 1, aktif: true, foto: null, trackingToken: null, deletedAt: null, createdAt: daysAgo(160), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', userId: 9010, nama: 'Agus Setiawan (Driver Demo)', noTelepon: '08000000302', email: 'driver2@wastepay.demo.invalid', jabatan: 'angkut', kelurahanId: 1, wilayahId: 2, aktif: true, foto: null, trackingToken: null, deletedAt: null, createdAt: daysAgo(140), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', userId: 9011, nama: 'Dedi Pratama (Petugas Demo)', noTelepon: '08000000303', email: 'petugas3@wastepay.demo.invalid', jabatan: 'angkut,survei,tagih', kelurahanId: 2, wilayahId: 4, aktif: true, foto: null, trackingToken: null, deletedAt: null, createdAt: daysAgo(120), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-pilot-upsheru', userId: null, nama: 'Rudi Hartono (Cadangan)', noTelepon: '08000000304', email: 'driver4@wastepay.demo.invalid', jabatan: 'angkut', kelurahanId: 3, wilayahId: 5, aktif: true, foto: null, trackingToken: null, deletedAt: null, createdAt: daysAgo(100), updatedAt: daysAgo(1) },
    { id: 5, tenantId: 'tenant-demo-sawangan', userId: null, nama: 'Eko Prasetyo (Sawangan)', noTelepon: '08000000305', email: 'driver5@wastepay.demo.invalid', jabatan: 'angkut', kelurahanId: 4, wilayahId: 6, aktif: true, foto: null, trackingToken: null, deletedAt: null, createdAt: daysAgo(90), updatedAt: daysAgo(1) },
    { id: 6, tenantId: 'tenant-pilot-upsheru', userId: 9104, nama: 'Driver Preview — Mitra Hijau Depok (Demo)', noTelepon: '08000000306', email: 'preview.petugas@upsheru.demo.invalid', jabatan: 'angkut', kelurahanId: 1, wilayahId: 1, aktif: true, foto: null, trackingToken: null, deletedAt: null, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
    { id: 7, tenantId: 'tenant-demo-sawangan', userId: 9114, nama: 'Driver Preview — Mitra Bersih Sawangan (Demo)', noTelepon: '08000000307', email: 'preview.petugas@mitra-sawangan.demo.invalid', jabatan: 'angkut', kelurahanId: 4, wilayahId: 6, aktif: true, foto: null, trackingToken: null, deletedAt: null, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
    { id: 8, tenantId: 'tenant-demo-cinere', userId: 9124, nama: 'Driver Preview — Mitra Asri Cinere (Demo)', noTelepon: '08000000308', email: 'preview.petugas@mitra-cinere.demo.invalid', jabatan: 'angkut', kelurahanId: 5, wilayahId: 7, aktif: true, foto: null, trackingToken: null, deletedAt: null, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
  ];

  const ZonaPetugas = [
    { id: 1, zonaId: 1, petugasId: 1 },
    { id: 2, zonaId: 2, petugasId: 2 },
    { id: 3, zonaId: 3, petugasId: 3 },
    { id: 4, zonaId: 4, petugasId: 4 },
    { id: 5, zonaId: 5, petugasId: 5 },
    { id: 6, zonaId: 1, petugasId: 6 },
    { id: 7, zonaId: 5, petugasId: 7 },
    { id: 8, zonaId: 6, petugasId: 8 },
  ];

  const Kendaraan = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'Dump Truck Kalibaru 01', platNomor: 'B 9001 DEMO', jenis: 'dump_truck', kapasitas: 6500, petugasId: 1, aktif: true, deletedAt: null, createdAt: daysAgo(160), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', nama: 'Mobil Pickup Kalibaru 02', platNomor: 'B 9002 DEMO', jenis: 'pickup', kapasitas: 2500, petugasId: 2, aktif: true, deletedAt: null, createdAt: daysAgo(140), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', nama: 'Gerobak Motor Jatimulya 03', platNomor: 'B 9003 DEMO', jenis: 'gerobak', kapasitas: 1000, petugasId: 3, aktif: true, deletedAt: null, createdAt: daysAgo(120), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-pilot-upsheru', nama: 'Pickup Cadangan Sukamaju 04', platNomor: 'B 9004 DEMO', jenis: 'pickup', kapasitas: 2000, petugasId: 4, aktif: false, deletedAt: null, createdAt: daysAgo(90), updatedAt: daysAgo(10) },
    { id: 5, tenantId: 'tenant-demo-sawangan', nama: 'Dump Truck Sawangan 01', platNomor: 'B 9005 DEMO', jenis: 'dump_truck', kapasitas: 6000, petugasId: 5, aktif: true, deletedAt: null, createdAt: daysAgo(90), updatedAt: daysAgo(1) },
    { id: 6, tenantId: 'tenant-pilot-upsheru', nama: 'Pickup Preview Kalibaru 06', platNomor: 'B 9006 DEMO', jenis: 'pickup', kapasitas: 2000, petugasId: 6, aktif: true, deletedAt: null, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
    { id: 7, tenantId: 'tenant-demo-sawangan', nama: 'Pickup Preview Sawangan 07', platNomor: 'B 9007 DEMO', jenis: 'pickup', kapasitas: 2000, petugasId: 7, aktif: true, deletedAt: null, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
    { id: 8, tenantId: 'tenant-demo-cinere', nama: 'Pickup Preview Cinere 08', platNomor: 'B 9008 DEMO', jenis: 'pickup', kapasitas: 2000, petugasId: 8, aktif: true, deletedAt: null, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
  ];

  const TitikTransit = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'TPST Kalibaru Simulasi', alamat: 'Jl. Simulasi TPST No. 1, Cilodong', latitude: -6.4321, longitude: 106.8352, aktif: true, catatan: 'Pemilahan organik & anorganik', createdAt: daysAgo(160), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', nama: 'Lapak Daur Ulang Jatimulya', alamat: 'Jl. Simulasi Lapak No. 4, Cilodong', latitude: -6.4415, longitude: 106.8289, aktif: true, catatan: 'Drop point kardus & plastik', createdAt: daysAgo(120), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-demo-sawangan', nama: 'TPST Sawangan Baru', alamat: 'Jl. Simulasi Sawangan KM 4', latitude: -6.4021, longitude: 106.7745, aktif: true, catatan: 'Transit mitra Sawangan', createdAt: daysAgo(90), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-demo-cinere', nama: 'TPST Cinere Simulasi', alamat: 'Jl. Cinere Simulasi No. 9', latitude: -6.4521, longitude: 106.7912, aktif: true, catatan: 'Transit mitra Cinere', createdAt: daysAgo(60), updatedAt: daysAgo(1) },
  ];

  const Tpa = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'TPA Cipayung (Simulasi)', alamat: 'Kel. Cipayung Jaya, Kec. Cipayung', kota: 'Kota Depok', jarak: 8.5, aktif: true, createdAt: daysAgo(180), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', nama: 'Fasilitas RDF Nambo (Simulasi)', alamat: 'Klapanunggal, Kab. Bogor', kota: 'Kab. Bogor', jarak: 22.0, aktif: true, createdAt: daysAgo(150), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-demo-cinere', nama: 'TPA Cinere Simulasi', alamat: 'Kel. Cinere, Kec. Cinere', kota: 'Kota Depok', jarak: 6.2, aktif: true, createdAt: daysAgo(60), updatedAt: daysAgo(1) },
  ];

  const Rute = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'Rute A1 · Cluster Kalibaru Pagi', hari: 'Senin, Kamis', jam: '07:00', aktif: true, wilayahId: 1, kelurahanId: 1, zonaId: 1, kendaraanId: 1, petugasId: 1, createdAt: daysAgo(150), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', nama: 'Rute A2 · Kalibaru Selatan', hari: 'Selasa, Jumat', jam: '07:30', aktif: true, wilayahId: 3, kelurahanId: 1, zonaId: 2, kendaraanId: 2, petugasId: 2, createdAt: daysAgo(140), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', nama: 'Rute B1 · Griya Jatimulya', hari: 'Rabu, Sabtu', jam: '08:00', aktif: true, wilayahId: 4, kelurahanId: 2, zonaId: 3, kendaraanId: 3, petugasId: 3, createdAt: daysAgo(130), updatedAt: daysAgo(1) },
    { id: 4, tenantId: 'tenant-demo-sawangan', nama: 'Rute S1 · Taman Sawangan', hari: 'Senin, Kamis', jam: '07:00', aktif: true, wilayahId: 6, kelurahanId: 4, zonaId: 5, kendaraanId: 5, petugasId: 5, createdAt: daysAgo(100), updatedAt: daysAgo(1) },
    { id: 5, tenantId: 'tenant-pilot-upsheru', nama: 'Rute Preview P1 · Kalibaru', hari: 'Senin, Rabu, Jumat', jam: '07:00', aktif: true, wilayahId: 1, kelurahanId: 1, zonaId: 1, kendaraanId: 6, petugasId: 6, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
    { id: 6, tenantId: 'tenant-demo-sawangan', nama: 'Rute Preview S1 · Sawangan', hari: 'Selasa, Kamis', jam: '07:00', aktif: true, wilayahId: 6, kelurahanId: 4, zonaId: 5, kendaraanId: 7, petugasId: 7, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
    { id: 7, tenantId: 'tenant-demo-cinere', nama: 'Rute Preview C1 · Cinere', hari: 'Senin, Kamis', jam: '07:00', aktif: true, wilayahId: 7, kelurahanId: 5, zonaId: 6, kendaraanId: 8, petugasId: 8, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
  ];

  const House: any[] = [];
  const Pelanggan: any[] = [];
  const Occupancy: any[] = [];
  const Jadwal: any[] = [];

  const demoCustomerNames = [
    'Siti Rahma (Warga Demo)', 'Bambang Kusumo', 'Dewi Lestari', 'Andi Pratama', 'Nurul Hidayah',
    'Hadi Wijaya', 'Ratna Sari', 'Fajar Nugroho', 'Maya Putri', 'Rizki Ramadhan',
    'Indah Permata', 'Wahyu Hidayat', 'Lina Marlina', 'Dian Purnama', 'Taufik Rahman',
    'Sri Mulyani Demo', 'Yudi Hartono', 'Nadia Salsabila', 'Bayu Saputra', 'Fitri Handayani',
    'Arif Budiman', 'Kartika Dewi', 'Reza Pahlevi', 'Wulan Dari', 'Hendra Gunawan',
    'Sari Melati', 'Bagus Santoso', 'Putri Amelia', 'Galih Permadi', 'Rina Oktavia',
  ];

  for (let i = 1; i <= 45; i++) {
    const isPilot = i <= 30;
    const isCinere = i > 40;
    const tenantId = isCinere
      ? 'tenant-demo-cinere'
      : isPilot
      ? 'tenant-pilot-upsheru'
      : 'tenant-demo-sawangan';
    const estateId = isCinere ? 5 : !isPilot ? 4 : i <= 16 ? 1 : i <= 24 ? 2 : 3;
    const areaId = isCinere ? 6 : !isPilot ? 5 : i <= 8 ? 1 : i <= 16 ? 2 : i <= 24 ? 3 : 4;
    const kelurahanId = isCinere ? 5 : !isPilot ? 4 : i <= 16 ? 1 : i <= 24 ? 2 : 3;
    const wilayahId = isCinere ? 7 : !isPilot ? 6 : i <= 8 ? 1 : i <= 12 ? 2 : i <= 16 ? 3 : i <= 24 ? 4 : 5;
    const kodePrefix = isCinere ? 'CNR' : kelurahanId === 1 ? 'KAL' : kelurahanId === 2 ? 'JTM' : kelurahanId === 3 ? 'SKM' : 'SWB';
    const kodePelanggan = `${kodePrefix}-${String(isCinere ? i - 40 : i).padStart(3, '0')}`;
    const blok = isCinere ? 'M' : areaId === 1 ? 'A' : areaId === 2 ? 'B' : areaId === 3 ? 'C' : areaId === 4 ? 'D' : 'S';
    const houseCode = isCinere ? `M-${String(i - 40).padStart(2, '0')}` : `${blok}-${String(((i - 1) % 16) + 1).padStart(2, '0')}`;
    const alamat = `Blok ${blok} No. ${isCinere ? i - 40 : ((i - 1) % 16) + 1}, ${Estate.find((e) => e.id === estateId)?.nama}`;
    const sumberAkuisisi = i % 2 === 0 ? 'WASTEPAY' : 'MITRA';
    const komisiRate = sumberAkuisisi === 'WASTEPAY' ? 10 : 5;
    const paketId = isCinere ? 5 : !isPilot ? 4 : i <= 16 ? 2 : i % 5 === 0 ? 3 : 1;
    const tarifNominal = isCinere ? 45000 : !isPilot ? 40000 : paketId === 2 ? 50000 : paketId === 3 ? 85000 : 35000;
    const kategori = isCinere ? 'level_1' : paketId === 2 ? 'level_2' : paketId === 3 ? 'level_3' : 'level_1';

    House.push({
      id: i,
      tenantId,
      estateId,
      areaId,
      kode: houseCode,
      alamat,
      latitude: -6.431 - i * 0.0003,
      longitude: 106.834 + i * 0.0003,
      status: 'aktif',
      qrToken: `qr-demo-${String(i).padStart(3, '0')}`,
      createdAt: daysAgo(150),
      updatedAt: daysAgo(1),
    });

    const nama = isCinere
      ? `Warga Cinere Simulasi ${i - 40}`
      : isPilot
      ? demoCustomerNames[i - 1]
      : `Warga Sawangan Simulasi ${i - 30}`;

    Pelanggan.push({
      id: i,
      tenantId,
      kodePelanggan,
      nama,
      noTelepon: `0800001${String(i).padStart(4, '0')}`,
      kategori,
      alamat,
      rtRw: `${String(((i - 1) % 4) + 1).padStart(2, '0')}/01`,
      fotoRumah: null,
      patokanLokasi: `Depan taman blok ${blok}`,
      latitude: -6.431 - i * 0.0003,
      longitude: 106.834 + i * 0.0003,
      koordinatSumber: 'manual',
      koordinatAkurasi: 5,
      penanggungjawab: nama,
      referal: i % 5 === 0 ? 'Budi Santoso' : null,
      customTarif: tarifNominal,
      status: i === 29 ? 'calon' : 'aktif',
      catatan: 'Pelanggan sintetis demo',
      houseId: i,
      skemaBayar: 'mandiri',
      indukKolektifId: null,
      namaGrupKolektif: null,
      kondisiAkun: i % 8 === 0 ? 'bermasalah' : 'sehat',
      alasanKendala: i % 8 === 0 ? 'nunggak_kronis' : null,
      terakhirFollowUp: null,
      sumberAkuisisi,
      komisiRate,
      wilayahId,
      kelurahanId,
      paketId,
      deletedAt: null,
      createdAt: i >= 28 ? daysAgo(0.5) : daysAgo(150 - i),
      updatedAt: daysAgo(1),
    });

    Occupancy.push({
      id: i,
      tenantId,
      houseId: i,
      estateId,
      pelangganId: i,
      mulai: daysAgo(150 - i),
      selesai: null,
      status: 'aktif',
      catatan: null,
      createdAt: daysAgo(150 - i),
      updatedAt: daysAgo(1),
    });

    const ruteId = isCinere ? 7 : !isPilot ? 4 : i <= 12 ? 1 : i <= 16 ? 2 : 3;
    Jadwal.push({
      id: i,
      tenantId,
      pelangganId: i,
      ruteId,
      hari: ruteId === 1 ? 'Senin' : ruteId === 2 ? 'Selasa' : ruteId === 3 ? 'Rabu' : 'Senin',
      jam: '07:30',
      aktif: true,
      createdAt: daysAgo(140),
      updatedAt: daysAgo(1),
    });
  }

  const Tagihan: any[] = [];
  const Pembayaran: any[] = [];
  const TenantLedger: any[] = [];
  const DuitkuTransaction: any[] = [];
  let tagihanId = 1;
  let pembayaranId = 1;
  let ledgerId = 1;
  const ledgerRunningBalance: Record<string, number> = {
    'tenant-pilot-upsheru': 0,
    'tenant-demo-sawangan': 0,
    'tenant-demo-cinere': 0,
  };

  for (const p of Pelanggan) {
    if (p.status === 'calon') continue;
    for (let offset = 3; offset >= 0; offset--) {
      const mDate = new Date(year, monthIdx - offset, 1);
      const b = mDate.getMonth() + 1;
      const th = mDate.getFullYear();
      const ym = `${th}${String(b).padStart(2, '0')}`;
      const noInvoice = `INV/${p.kodePelanggan}/${ym}`;
      const jumlah = p.customTarif || 35000;
      const isPastOverdue = offset >= 2 && p.id % 4 === 0;
      const isCurrentUnpaid = offset === 0 && (p.id === 1 || p.id % 3 !== 0);
      const isCurrentPending = offset === 0 && !isCurrentUnpaid && p.id % 6 === 0;
      const denda = isPastOverdue ? Math.round(jumlah * 0.02 * offset) : 0;
      const status = isPastOverdue
        ? 'tunggakan'
        : isCurrentUnpaid || isCurrentPending
        ? 'belum_bayar'
        : 'lunas';

      Tagihan.push({
        id: tagihanId,
        tenantId: p.tenantId,
        pelangganId: p.id,
        houseId: p.houseId,
        noInvoice,
        bulan: b,
        tahun: th,
        jumlah,
        denda,
        ppn: 0,
        status,
        jatuhTempo: new Date(th, b - 1, 10, 23, 59, 59),
        tanggalLunas: status === 'lunas' ? monthDate(offset, 12) : null,
        catatan: null,
        deletedAt: null,
        createdAt: new Date(th, b - 1, 1),
        updatedAt: monthDate(offset, 12),
      });

      if (status === 'lunas' || isCurrentPending) {
        const payStatus = isCurrentPending ? 'pending' : 'terverifikasi';
        const isOnline = p.id % 2 === 0;
        const metode = isOnline ? 'duitku' : 'tunai';
        const totalBayar = jumlah + denda;
        const payDate = offset === 0 && p.id <= 4 ? daysAgo(0.2 * p.id) : monthDate(offset, 12);

        Pembayaran.push({
          id: pembayaranId,
          tenantId: p.tenantId,
          tagihanId,
          pelangganId: p.id,
          jumlah: totalBayar,
          metode,
          status: payStatus,
          tanggal: payDate,
          buktiBayar: null,
          catatan: isCurrentPending ? 'Penerimaan kasir estate menunggu verifikasi admin' : 'Lunas simulasi demo',
          verifiedById: payStatus === 'terverifikasi' ? 9002 : null,
          createdAt: payDate,
          updatedAt: payDate,
        });

        if (payStatus === 'terverifikasi') {
          const rate = p.sumberAkuisisi === 'WASTEPAY' ? 10 : 5;
          const feePlatform = Math.round(jumlah * (rate / 100));
          const netDelta = isOnline ? jumlah - feePlatform : -feePlatform;
          ledgerRunningBalance[p.tenantId] = (ledgerRunningBalance[p.tenantId] ?? 0) + netDelta;
          TenantLedger.push({
            id: ledgerId++,
            tenantId: p.tenantId,
            pembayaranId,
            tipe: isOnline ? 'CREDIT_PAYMENT' : 'DEBIT_CASH_COMMISSION',
            sumberAkuisisi: p.sumberAkuisisi,
            komisiPersen: rate,
            nominalGross: jumlah,
            feeGateway: 0,
            feePlatform,
            nominalNet: netDelta,
            saldoSetelah: ledgerRunningBalance[p.tenantId],
            keterangan: `${isOnline ? 'Online QRIS' : 'Tunai Kasir'} #${pembayaranId} [${p.sumberAkuisisi} ${rate}%]`,
            createdAt: payDate,
          });
          if (isOnline) {
            DuitkuTransaction.push({
              id: DuitkuTransaction.length + 1,
              tenantId: p.tenantId,
              pembayaranId,
              merchantOrderId: `DEMO-QRIS-${pembayaranId}`,
              reference: `REF-DEMO-${pembayaranId}`,
              paymentMethod: 'SP',
              amount: totalBayar,
              fee: 0,
              statusCode: '00',
              statusMessage: 'SUCCESS (SIMULASI)',
              qrString: 'SIMULASI-QRIS-WASTEPAY-DEMO',
              vaNumber: null,
              paymentUrl: null,
              expiryDate: payDate,
              createdAt: payDate,
              updatedAt: payDate,
            });
          }
        }
        pembayaranId++;
      }
      tagihanId++;
    }
  }

  const TenantPayout = [
    {
      id: 1,
      tenantId: 'tenant-pilot-upsheru',
      nomorBatch: 'PO/DEMO/0001',
      totalNominal: 450000,
      biayaTransfer: 0,
      nominalDiterima: 450000,
      bankTujuan: 'Bank Demo Nusantara',
      rekeningTujuan: '00001234001',
      namaPenerima: 'Mitra Hijau Depok (Demo)',
      status: 'berhasil',
      buktiTransfer: null,
      catatan: 'Simulasi pencairan saldo pool periode lalu',
      createdAt: daysAgo(25),
      updatedAt: daysAgo(24),
    },
    {
      id: 2,
      tenantId: 'tenant-pilot-upsheru',
      nomorBatch: 'PO/DEMO/0002',
      totalNominal: 325000,
      biayaTransfer: 0,
      nominalDiterima: 325000,
      bankTujuan: 'Bank Demo Nusantara',
      rekeningTujuan: '00001234001',
      namaPenerima: 'Mitra Hijau Depok (Demo)',
      status: 'proses',
      buktiTransfer: null,
      catatan: 'Simulasi pengajuan settlement bulan berjalan',
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
  ];

  const Pengangkutan: any[] = [];
  let pengangkutanId = 1;
  for (const p of Pelanggan) {
    if (p.status === 'calon') continue;
    const isEstate1 = p.houseId <= 16;
    const isCinereRow = p.tenantId === 'tenant-demo-cinere';
    const petugasId = isCinereRow ? 8 : p.tenantId === 'tenant-demo-sawangan' ? 5 : isEstate1 ? (p.id <= 10 ? 1 : 2) : 3;
    const kendaraanId = petugasId;
    const jadwalId = p.id;
    const zonaId = isCinereRow ? 6 : p.tenantId === 'tenant-demo-sawangan' ? 5 : isEstate1 ? (p.id <= 10 ? 1 : 2) : 3;

    Pengangkutan.push({
      id: pengangkutanId++,
      tenantId: p.tenantId,
      pelangganId: p.id,
      petugasId,
      kendaraanId,
      jadwalId,
      zonaId,
      tpaId: p.tenantId === 'tenant-pilot-upsheru' ? 1 : p.tenantId === 'tenant-demo-cinere' ? 3 : null,
      tanggal: daysAgo(3),
      status: p.id % 9 === 0 ? 'kosong' : 'diambil',
      volume: 0.25,
      berat: 14,
      jenisSampah: 'campuran',
      catatan: 'Pengangkutan rutin selesai (simulasi)',
      fotoBukti: null,
      latitude: p.latitude,
      longitude: p.longitude,
      deletedAt: null,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
    });

    const todayStatus =
      p.id <= 6 || p.id > 40
        ? 'terjadwal'
        : p.id <= 10
        ? 'diambil'
        : p.id % 8 === 0
        ? 'tidak_diangkut'
        : 'terjadwal';
    Pengangkutan.push({
      id: pengangkutanId++,
      tenantId: p.tenantId,
      pelangganId: p.id,
      petugasId,
      kendaraanId,
      jadwalId,
      zonaId,
      tpaId: p.tenantId === 'tenant-pilot-upsheru' ? 1 : p.tenantId === 'tenant-demo-cinere' ? 3 : null,
      tanggal: todayStart,
      status: todayStatus,
      volume: todayStatus === 'diambil' ? 0.3 : 0,
      berat: todayStatus === 'diambil' ? 16 : 0,
      jenisSampah: 'organik',
      catatan: todayStatus === 'tidak_diangkut' ? 'Akses pagar terkunci' : 'Kartu kontrol rute harian',
      fotoBukti: null,
      latitude: p.latitude,
      longitude: p.longitude,
      deletedAt: null,
      createdAt: todayStart,
      updatedAt: todayStart,
    });
  }

  // Tugas hari ini untuk identitas Driver preview (upsheru petugas 6, sawangan petugas 7).
  const previewDriverTasks = [
    { tenantId: 'tenant-pilot-upsheru', petugasId: 6, kendaraanId: 6, ruteId: 5, zonaId: 1, pelangganIds: [1, 2] },
    { tenantId: 'tenant-demo-sawangan', petugasId: 7, kendaraanId: 7, ruteId: 6, zonaId: 5, pelangganIds: [31, 33] },
  ];
  let previewJadwalId = 101;
  for (const group of previewDriverTasks) {
    for (const pelangganId of group.pelangganIds) {
      const jadwalId = previewJadwalId++;
      Jadwal.push({
        id: jadwalId,
        tenantId: group.tenantId,
        pelangganId,
        ruteId: group.ruteId,
        hari: 'Senin',
        jam: '07:00',
        aktif: true,
        createdAt: daysAgo(30),
        updatedAt: daysAgo(1),
      });
      Pengangkutan.push({
        id: pengangkutanId++,
        tenantId: group.tenantId,
        pelangganId,
        petugasId: group.petugasId,
        kendaraanId: group.kendaraanId,
        jadwalId,
        zonaId: group.zonaId,
        tpaId: group.tenantId === 'tenant-pilot-upsheru' ? 1 : null,
        tanggal: todayStart,
        status: 'terjadwal',
        volume: 0,
        berat: 0,
        jenisSampah: 'campuran',
        catatan: 'Tugas driver preview (simulasi)',
        fotoBukti: null,
        latitude: -6.431,
        longitude: 106.834,
        deletedAt: null,
        createdAt: todayStart,
        updatedAt: todayStart,
      });
    }
  }

  const Komplain = [
    {
      id: 1,
      tenantId: 'tenant-pilot-upsheru',
      pelangganId: 1,
      jenis: 'tidak_diangkut',
      deskripsi: 'Tong sampah di depan Blok A No. 1 belum terangkut saat jadwal pagi.',
      foto: null,
      status: 'baru',
      tanggapan: null,
      resolvedById: null,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      id: 2,
      tenantId: 'tenant-pilot-upsheru',
      pelangganId: 3,
      jenis: 'sampah_menumpuk',
      deskripsi: 'Mohon penyesuaian jam angkut cluster agar sebelum pukul 09.00 WIB.',
      foto: null,
      status: 'diproses',
      tanggapan: 'Sudah diteruskan ke Driver Rute A1 untuk prioritas pagi.',
      resolvedById: 9002,
      createdAt: daysAgo(2),
      updatedAt: daysAgo(1),
    },
    {
      id: 3,
      tenantId: 'tenant-pilot-upsheru',
      pelangganId: 5,
      jenis: 'lainnya',
      deskripsi: 'Permintaan stiker kode QR baru untuk tempat sampah rumah.',
      foto: null,
      status: 'selesai',
      tanggapan: 'Stiker kode pelanggan baru sudah dipasang petugas lapangan.',
      resolvedById: 9002,
      createdAt: daysAgo(5),
      updatedAt: daysAgo(3),
    },
    {
      id: 4,
      tenantId: 'tenant-pilot-upsheru',
      pelangganId: 18,
      jenis: 'lainnya',
      deskripsi: 'Konfirmasi nominal tagihan bulan berjalan setelah pindah paket cluster.',
      foto: null,
      status: 'baru',
      tanggapan: null,
      resolvedById: null,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
  ];

  const Pengeluaran = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', kategori: 'bbm', keterangan: 'BBM Solar Dump Truck Kalibaru 01', jumlah: 450000, bukti: null, tanggal: daysAgo(4), dicatatById: 9002, createdAt: daysAgo(4), updatedAt: daysAgo(4) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', kategori: 'operasional', keterangan: 'Sarung tangan & APD petugas lapangan', jumlah: 275000, bukti: null, tanggal: daysAgo(10), dicatatById: 9002, createdAt: daysAgo(10), updatedAt: daysAgo(10) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', kategori: 'perawatan', keterangan: 'Servis berkala Pickup Kalibaru 02', jumlah: 620000, bukti: null, tanggal: monthDate(1, 15), dicatatById: 9002, createdAt: monthDate(1, 15), updatedAt: monthDate(1, 15) },
  ];

  const Rekonsiliasi = [
    {
      id: 1,
      tenantId: 'tenant-pilot-upsheru',
      tanggal: daysAgo(1),
      totalPemasukan: 850000,
      totalPengeluaran: 150000,
      totalTunaiSistem: 400000,
      totalTunaiFisik: 400000,
      selisih: 0,
      catatan: 'Setoran tunai kasir Cluster Kalibaru cocok (simulasi)',
      userId: 9002,
      createdAt: daysAgo(1),
    },
  ];

  const Absensi = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', petugasId: 1, waktuMasuk: todayStart, lokasiMasuk: '-6.4321,106.8352', waktuSelesai: null, lokasiSelesai: null, status: 'hadir', catatan: 'Shift pagi Dump Truck 01' },
    { id: 2, tenantId: 'tenant-pilot-upsheru', petugasId: 2, waktuMasuk: todayStart, lokasiMasuk: '-6.4330,106.8360', waktuSelesai: null, lokasiSelesai: null, status: 'hadir', catatan: 'Shift pagi Pickup 02' },
    { id: 3, tenantId: 'tenant-pilot-upsheru', petugasId: 6, waktuMasuk: todayStart, lokasiMasuk: '-6.4310,106.8340', waktuSelesai: null, lokasiSelesai: null, status: 'hadir', catatan: 'Shift pagi driver preview' },
    { id: 4, tenantId: 'tenant-demo-sawangan', petugasId: 7, waktuMasuk: todayStart, lokasiMasuk: '-6.4021,106.7745', waktuSelesai: null, lokasiSelesai: null, status: 'hadir', catatan: 'Shift pagi driver preview' },
    { id: 5, tenantId: 'tenant-demo-cinere', petugasId: 8, waktuMasuk: todayStart, lokasiMasuk: '-6.4521,106.7912', waktuSelesai: null, lokasiSelesai: null, status: 'hadir', catatan: 'Shift pagi driver preview' },
  ];

  const KlaimPetugas = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', petugasId: 1, tanggal: daysAgo(1), kategori: 'bbm', nominal: 120000, keterangan: 'Reimburse BBM rute tambahan Kalibaru', fotoBukti: null, status: 'menunggu', catatanAdmin: null, diperiksaById: null, waktuDiperiksa: null },
    { id: 2, tenantId: 'tenant-pilot-upsheru', petugasId: 6, tanggal: daysAgo(1), kategori: 'bbm', nominal: 90000, keterangan: 'Reimburse BBM driver preview', fotoBukti: null, status: 'menunggu', catatanAdmin: null, diperiksaById: null, waktuDiperiksa: null },
    { id: 3, tenantId: 'tenant-demo-sawangan', petugasId: 7, tanggal: daysAgo(1), kategori: 'operasional', nominal: 65000, keterangan: 'Konsumsi driver preview Sawangan', fotoBukti: null, status: 'menunggu', catatanAdmin: null, diperiksaById: null, waktuDiperiksa: null },
    { id: 4, tenantId: 'tenant-demo-cinere', petugasId: 8, tanggal: daysAgo(1), kategori: 'bbm', nominal: 70000, keterangan: 'Reimburse BBM driver preview Cinere', fotoBukti: null, status: 'menunggu', catatanAdmin: null, diperiksaById: null, waktuDiperiksa: null },
  ];

  const Pengumuman = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', judul: 'Jadwal Angkut Libur Nasional', isi: 'Pengangkutan sampah cluster tetap berjalan mulai pukul 07.00 WIB. Mohon keluarkan wadah terpilah.', penting: true, untukWilayahId: null, createdById: 9002, createdAt: daysAgo(2), updatedAt: daysAgo(2) },
  ];

  const Artikel = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', judul: 'Panduan Pemilahan Sampah Organik & Anorganik Rumah Tangga', slug: 'panduan-pemilahan-sampah-demo', isi: 'Langkah praktis memilah sampah dari dapur sebelum diangkut armada (Simulasi Demo WastePay.id).', kategori: 'edukasi', gambar: null, diterbitkan: true, penulisId: 9002, createdAt: daysAgo(14), updatedAt: daysAgo(14) },
  ];

  const ShopeeAffiliateProduct = [
    {
      id: 1,
      tenantId: 'tenant-pilot-upsheru',
      kodeBarang: 'MKT-BIN-01',
      title: 'Tempat Sampah Pilah 2 Sekat Organik & Anorganik 50L (Demo)',
      slug: 'tempat-sampah-pilah-50l-demo',
      description: 'Wadah sampah outdoor tahan cuaca dengan tutup rapat dan stiker kode pemilahan.',
      imageUrl: '/images/wastepay-indonesia-logo.svg',
      affiliateUrl: '#demo-marketplace-disabled',
      originalUrl: null,
      shopId: 'demo-shop-1',
      itemId: 'demo-item-1',
      shopName: 'Toko Kebersihan Demo',
      category: 'tempat_sampah',
      price: 185000,
      priceMax: null,
      rating: 4.9,
      salesCount: 142,
      commissionRate: '5%',
      badge: 'Terlaris',
      isFeatured: true,
      isActive: true,
      clicks: 38,
      sortOrder: 1,
      createdAt: daysAgo(30),
      updatedAt: daysAgo(1),
    },
    {
      id: 2,
      tenantId: 'tenant-pilot-upsheru',
      kodeBarang: 'MKT-KMP-02',
      title: 'Komposter Ember Tumpuk Rumah Tangga + Bioaktivator (Demo)',
      slug: 'komposter-ember-tumpuk-demo',
      description: 'Olah sisa dapur menjadi kompos cair dan padat tanpa bau.',
      imageUrl: '/images/wastepay-indonesia-logo.svg',
      affiliateUrl: '#demo-marketplace-disabled',
      originalUrl: null,
      shopId: 'demo-shop-1',
      itemId: 'demo-item-2',
      shopName: 'Toko Kebersihan Demo',
      category: 'komposter',
      price: 145000,
      priceMax: null,
      rating: 4.8,
      salesCount: 89,
      commissionRate: '5%',
      badge: 'Rekomendasi',
      isFeatured: true,
      isActive: true,
      clicks: 24,
      sortOrder: 2,
      createdAt: daysAgo(20),
      updatedAt: daysAgo(1),
    },
    {
      id: 3,
      tenantId: 'tenant-pilot-upsheru',
      kodeBarang: 'MKT-KTG-03',
      title: 'Kantong Sampah Biodegradable Ramah Lingkungan Isi 50 (Demo)',
      slug: 'kantong-sampah-biodegradable-demo',
      description: 'Plastik ramah lingkungan ukuran 60x80 cm untuk kebutuhan rumah tangga dan cluster.',
      imageUrl: '/images/wastepay-indonesia-logo.svg',
      affiliateUrl: '#demo-marketplace-disabled',
      originalUrl: null,
      shopId: 'demo-shop-2',
      itemId: 'demo-item-3',
      shopName: 'Eco Pack Demo',
      category: 'perlengkapan',
      price: 38000,
      priceMax: null,
      rating: 4.7,
      salesCount: 215,
      commissionRate: '5%',
      badge: 'Hemat',
      isFeatured: false,
      isActive: true,
      clicks: 19,
      sortOrder: 3,
      createdAt: daysAgo(15),
      updatedAt: daysAgo(1),
    },
  ];

  const Produk = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'Kompos Organik Karung 10kg (Simulasi)', slug: 'kompos-organik-10kg-demo', kategori: 'pupuk_kompos', harga: 25000, stok: 40, satuan: 'sak', beratGram: 10000, deskripsi: 'Pupuk kompos hasil pengolahan TPST Kalibaru', foto: '/images/wastepay-indonesia-logo.svg', aktif: true, createdAt: daysAgo(30), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', nama: 'Tong Sampah Pilah Cluster 80L (Simulasi)', slug: 'tong-sampah-pilah-80l-demo', kategori: 'tempat_sampah', harga: 210000, stok: 15, satuan: 'pcs', beratGram: 3500, deskripsi: 'Tong sampah 2 kompartemen standar cluster', foto: '/images/wastepay-indonesia-logo.svg', aktif: true, createdAt: daysAgo(20), updatedAt: daysAgo(1) },
  ];

  const KategoriPickup = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', kode: 'puing', nama: 'Sampah Puing & Renovasi', deskripsi: 'Angkut sisa material renovasi rumah', satuanMuatan: 'rit_pickup', tarifDasar: 150000, tarifPerUnit: 25000, armadaStandar: 'pickup', icon: 'Truck', aktif: true, createdAt: daysAgo(90), updatedAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', kode: 'ranting', nama: 'Sampah Taman & Ranting', deskripsi: 'Pemangkasan pohon dan daun pekarangan', satuanMuatan: 'karung', tarifDasar: 75000, tarifPerUnit: 15000, armadaStandar: 'pickup', icon: 'Leaf', aktif: true, createdAt: daysAgo(90), updatedAt: daysAgo(1) },
    { id: 3, tenantId: 'tenant-pilot-upsheru', kode: 'bulky', nama: 'Barang Bekas Besar (Sofa/Kasur)', deskripsi: 'Pengangkutan furnitur bekas rumah tangga', satuanMuatan: 'unit', tarifDasar: 100000, tarifPerUnit: 50000, armadaStandar: 'dump_truck', icon: 'Package', aktif: true, createdAt: daysAgo(90), updatedAt: daysAgo(1) },
  ];

  const PesananPickup = [
    {
      id: 1,
      tenantId: 'tenant-pilot-upsheru',
      noOrder: 'PKP/DEMO/0001',
      pelangganId: 1,
      namaPemesan: 'Siti Rahma (Warga Demo)',
      noTelepon: '08000010001',
      alamat: 'Blok A No. 1, Cluster Kalibaru Residence',
      patokan: 'Depan taman blok A',
      kelurahan: 'Kalibaru',
      kecamatan: 'Cilodong',
      latitude: -6.4313,
      longitude: 106.8343,
      kategoriPickupId: 2,
      estimasiMuatan: '3 karung ranting',
      fotoSampah: null,
      tanggalJemput: todayStart,
      waktuJemput: 'pagi',
      estimasiBiaya: 75000,
      biayaFinal: 75000,
      biayaTambahan: 0,
      diskon: 0,
      alasanPenyesuaianHarga: null,
      metodeBayar: 'cod',
      metodeBayarAktual: null,
      statusBayar: 'belum_bayar',
      setoranStatus: 'belum_disetor',
      jumlahDibayar: null,
      kembalian: null,
      buktiBayar: null,
      verifiedPaymentAt: null,
      verifiedPaymentById: null,
      cashSettledAt: null,
      cashSettledById: null,
      status: 'ditugaskan',
      catatanPetugas: null,
      fotoSelesai: null,
      lastForwardedAt: null,
      lastForwardedTo: null,
      petugasId: 1,
      kendaraanId: 1,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      id: 2,
      tenantId: 'tenant-pilot-upsheru',
      noOrder: 'PKP/DEMO/0002',
      pelangganId: 2,
      namaPemesan: 'Bambang Kusumo',
      noTelepon: '08000010002',
      alamat: 'Blok A No. 2, Cluster Kalibaru Residence',
      patokan: 'Samping pos satpam',
      kelurahan: 'Kalibaru',
      kecamatan: 'Cilodong',
      latitude: -6.4316,
      longitude: 106.8346,
      kategoriPickupId: 3,
      estimasiMuatan: '1 kasur bekas',
      fotoSampah: null,
      tanggalJemput: daysAgo(2),
      waktuJemput: 'siang',
      estimasiBiaya: 100000,
      biayaFinal: 100000,
      biayaTambahan: 0,
      diskon: 0,
      alasanPenyesuaianHarga: null,
      metodeBayar: 'qris',
      metodeBayarAktual: 'qris',
      statusBayar: 'lunas',
      setoranStatus: 'non_tunai',
      jumlahDibayar: 100000,
      kembalian: 0,
      buktiBayar: null,
      verifiedPaymentAt: daysAgo(2),
      verifiedPaymentById: 9002,
      cashSettledAt: daysAgo(2),
      cashSettledById: 9002,
      status: 'selesai',
      catatanPetugas: 'Selesai diangkut ke TPST',
      fotoSelesai: null,
      lastForwardedAt: null,
      lastForwardedTo: null,
      petugasId: 1,
      kendaraanId: 1,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(2),
    },
  ];

  // Order pickup untuk identitas Driver preview (agar tab pickup memiliki data).
  const previewPickupOrders = [
    { id: 3, tenantId: 'tenant-pilot-upsheru', noOrder: 'PKP/DEMO/0003', pelangganId: 2, namaPemesan: 'Bambang Kusumo', noTelepon: '08000010002', alamat: 'Blok A No. 2, Cluster Kalibaru Residence', patokan: 'Samping pos satpam', kelurahan: 'Kalibaru', kecamatan: 'Cilodong', kategoriPickupId: 2, estimasiMuatan: '2 karung daun', estimasiBiaya: 75000, biayaFinal: 75000, petugasId: 6, kendaraanId: 6, status: 'ditugaskan', statusBayar: 'belum_bayar', metodeBayar: 'cod' },
    { id: 4, tenantId: 'tenant-demo-sawangan', noOrder: 'PKP/DEMO/0004', pelangganId: 31, namaPemesan: 'Warga Sawangan Simulasi 1', noTelepon: '08000010031', alamat: 'Blok S No. 1, Taman Sawangan Regency', patokan: 'Depan taman blok S', kelurahan: 'Sawangan Baru', kecamatan: 'Sawangan', kategoriPickupId: 2, estimasiMuatan: '1 karung ranting', estimasiBiaya: 75000, biayaFinal: 75000, petugasId: 7, kendaraanId: 7, status: 'ditugaskan', statusBayar: 'belum_bayar', metodeBayar: 'cod' },
    { id: 5, tenantId: 'tenant-demo-cinere', noOrder: 'PKP/DEMO/0005', pelangganId: 41, namaPemesan: 'Warga Cinere Simulasi 1', noTelepon: '08000010041', alamat: 'Blok M No. 1, Cinere Residence', patokan: 'Depan pos blok M', kelurahan: 'Cinere', kecamatan: 'Cinere', kategoriPickupId: 2, estimasiMuatan: '2 karung daun', estimasiBiaya: 75000, biayaFinal: 75000, petugasId: 8, kendaraanId: 8, status: 'ditugaskan', statusBayar: 'belum_bayar', metodeBayar: 'cod' },
  ];
  for (const o of previewPickupOrders) {
    PesananPickup.push({
      id: o.id,
      tenantId: o.tenantId,
      noOrder: o.noOrder,
      pelangganId: o.pelangganId,
      namaPemesan: o.namaPemesan,
      noTelepon: o.noTelepon,
      alamat: o.alamat,
      patokan: o.patokan,
      kelurahan: o.kelurahan,
      kecamatan: o.kecamatan,
      latitude: -6.431,
      longitude: 106.834,
      kategoriPickupId: o.kategoriPickupId,
      estimasiMuatan: o.estimasiMuatan,
      fotoSampah: null,
      tanggalJemput: todayStart,
      waktuJemput: 'pagi',
      estimasiBiaya: o.estimasiBiaya,
      biayaFinal: o.biayaFinal,
      biayaTambahan: 0,
      diskon: 0,
      alasanPenyesuaianHarga: null,
      metodeBayar: o.metodeBayar,
      metodeBayarAktual: null,
      statusBayar: o.statusBayar,
      setoranStatus: 'belum_disetor',
      jumlahDibayar: null,
      kembalian: null,
      buktiBayar: null,
      verifiedPaymentAt: null,
      verifiedPaymentById: null,
      cashSettledAt: null,
      cashSettledById: null,
      status: o.status,
      catatanPetugas: null,
      fotoSelesai: null,
      lastForwardedAt: null,
      lastForwardedTo: null,
      petugasId: o.petugasId,
      kendaraanId: o.kendaraanId,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    });
  }

  const Notifikasi = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', pelangganId: 1, tipe: 'tagihan_jatuh_tempo', judul: 'Tagihan Bulan Berjalan (Simulasi)', pesan: 'Tagihan iuran kebersihan periode berjalan siap dibayar (Simulasi Demo).', penerima: '08000010001', status: 'simulasi_demo', dikirimPada: daysAgo(2), error: null, createdById: 9002, createdAt: daysAgo(2) },
    { id: 2, tenantId: 'tenant-pilot-upsheru', pelangganId: 2, tipe: 'pembayaran_diterima', judul: 'Pembayaran Diterima (Simulasi)', pesan: 'Pembayaran QRIS simulasi telah terverifikasi.', penerima: '08000010002', status: 'simulasi_demo', dikirimPada: daysAgo(1), error: null, createdById: 9002, createdAt: daysAgo(1) },
  ];

  const AuditLog = [
    { id: 1, tenantId: 'tenant-pilot-upsheru', userId: 9002, aksi: 'update', entitas: 'Pembayaran', entitasId: 1, dataLama: null, dataBaru: JSON.stringify({ status: 'terverifikasi' }), createdAt: daysAgo(1) },
    { id: 2, tenantId: 'tenant-core-o2w', userId: 9001, aksi: 'update', entitas: 'MitraRegistration', entitasId: 3, dataLama: null, dataBaru: JSON.stringify({ status: 'disetujui' }), createdAt: daysAgo(5) },
  ];

  return {
    Tenant,
    TenantDomain,
    TenantPaymentConfig,
    TenantWhatsAppConfig,
    TenantQuotaUsage,
    TenantSubscription,
    MitraRegistration,
    KecamatanQuota,
    TenantKecamatanAllocation,
    TenantLedger,
    TenantPayout,
    User,
    TenantMembership,
    Kelurahan,
    Wilayah,
    Zona,
    ZonaPetugas,
    KategoriTarif,
    Paket,
    Estate,
    EstateArea,
    House,
    Occupancy,
    Petugas,
    LokasiPetugas: [],
    Kendaraan,
    LokasiKendaraan: [],
    TitikTransit,
    Tpa,
    Rute,
    Jadwal,
    Pelanggan,
    Tagihan,
    Pembayaran,
    DuitkuTransaction,
    Pengangkutan,
    Komplain,
    LiburSementara: [],
    Pengumuman,
    Pengeluaran,
    AuditLog,
    Notifikasi,
    Rekonsiliasi,
    Pengaturan: [
      { id: 1, key: 'LANDING_IMG_RUMAH_TANGGA', value: '/images/layanan/rumah-tangga.svg', tenantId: null },
      { id: 2, key: 'LANDING_IMG_NIAGA', value: '/images/layanan/niaga-usaha.svg', tenantId: null },
      { id: 3, key: 'LANDING_IMG_RT_RW', value: '/images/layanan/rt-rw-kolektif.svg', tenantId: null },
    ],
    Absensi,
    KlaimPetugas,
    ChatPesan: [
      { id: 1, tenantId: 'tenant-pilot-upsheru', userId: 9005, petugasId: 1, dariPetugas: true, isi: 'Armada Dump Truck 01 siap berangkat menuju Cluster Kalibaru.', dibaca: false, createdAt: daysAgo(0) },
    ],
    Artikel,
    Produk,
    ShopeeAffiliateProduct,
    MarketplaceOrder: [],
    MarketplaceOrderItem: [],
    KategoriPickup,
    PesananPickup,
    SellerProfile: [],
    Category: [],
    Product: [],
    ProductImage: [],
    Cart: [],
    CartItem: [],
    Order: [],
    SellerOrder: [],
    OrderItem: [],
    Payment: [],
    Shipment: [],
  };
}
