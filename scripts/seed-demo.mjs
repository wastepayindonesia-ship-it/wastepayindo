#!/usr/bin/env node
/**
 * Idempotent seed script for an isolated WastePay Demo PostgreSQL / Supabase database.
 *
 * Usage:
 *   WASTEPAY_APP_MODE=demo WASTEPAY_DEMO_DATABASE_URL="postgresql://..." node scripts/seed-demo.mjs
 *
 * Security guarantees:
 *   - Refuses to run unless WASTEPAY_APP_MODE=demo.
 *   - Reads ONLY WASTEPAY_DEMO_DATABASE_URL (never DATABASE_URL / DIRECT_URL).
 *   - Refuses to proceed if WASTEPAY_DEMO_DATABASE_URL matches DATABASE_URL or DIRECT_URL.
 *   - Seeds 100% synthetic data (.demo.invalid / 080000xxxx / disabled DB passwords).
 */
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const { Pool } = pg;
export const DEMO_DISABLED_PASSWORD_SENTINEL = '!DEMO-AUTH-MANAGED-IN-ENV-SCRYPT!';

export function assertDemoSeedEnvironment(env = process.env) {
  if (env.WASTEPAY_APP_MODE !== 'demo') {
    throw new Error('Refusing to seed: WASTEPAY_APP_MODE must equal "demo".');
  }
  const demoUrl = env.WASTEPAY_DEMO_DATABASE_URL?.trim();
  if (!demoUrl) {
    throw new Error('Refusing to seed: WASTEPAY_DEMO_DATABASE_URL is required.');
  }
  const liveUrls = [env.DATABASE_URL?.trim(), env.DIRECT_URL?.trim()].filter(Boolean);
  if (liveUrls.includes(demoUrl)) {
    throw new Error('SECURITY ABORT: WASTEPAY_DEMO_DATABASE_URL matches a live database URL.');
  }
  return demoUrl;
}

export function buildDemoSeedData() {
  const now = new Date('2026-04-01T08:00:00.000Z');
  const tenants = [
    {
      id: 'tenant-core-o2w',
      slug: 'o2w-core',
      namaMitra: 'WastePay Platform Core (Demo)',
      tipePengelola: 'core',
      status: 'aktif',
      paketLangganan: 'enterprise',
      kota: 'Kota Depok',
      email: 'core@wastepay.demo.invalid',
      noTelepon: '08000000100',
    },
    {
      id: 'tenant-pilot-upsheru',
      slug: 'upsheru',
      namaMitra: 'Mitra Hijau Depok (Demo)',
      tipePengelola: 'mitra',
      status: 'aktif',
      paketLangganan: 'starter',
      kota: 'Kota Depok',
      email: 'mitra-hijau@wastepay.demo.invalid',
      noTelepon: '08000000101',
    },
    {
      id: 'tenant-demo-sawangan',
      slug: 'mitra-sawangan',
      namaMitra: 'Mitra Bersih Sawangan (Demo)',
      tipePengelola: 'mitra',
      status: 'aktif',
      paketLangganan: 'pro',
      kota: 'Kota Depok',
      email: 'sawangan@wastepay.demo.invalid',
      noTelepon: '08000000102',
    },
  ];

  const users = [
    { id: 9001, tenantId: 'tenant-core-o2w', nama: 'Platform Superadmin (Demo)', email: 'superadmin@wastepay.demo.invalid', role: 'superadmin', customerId: null },
    { id: 9002, tenantId: 'tenant-pilot-upsheru', nama: 'Admin Mitra Hijau (Demo)', email: 'admin@wastepay.demo.invalid', role: 'admin', customerId: null },
    { id: 9003, tenantId: 'tenant-pilot-upsheru', nama: 'Operasional Cluster A (Demo)', email: 'operasional@wastepay.demo.invalid', role: 'operasional', customerId: null },
    { id: 9004, tenantId: 'tenant-pilot-upsheru', nama: 'Kasir Cluster A (Demo)', email: 'kasir@wastepay.demo.invalid', role: 'kasir', customerId: null },
    { id: 9005, tenantId: 'tenant-pilot-upsheru', nama: 'Petugas Rute Depok (Demo)', email: 'petugas@wastepay.demo.invalid', role: 'petugas', customerId: null },
    { id: 9006, tenantId: 'tenant-pilot-upsheru', nama: 'Warga Portal Harmoni (Demo)', email: 'pelanggan@wastepay.demo.invalid', role: 'pelanggan', customerId: 1 },
  ].map((u) => ({ ...u, password: DEMO_DISABLED_PASSWORD_SENTINEL, aktif: true }));

  const estates = [
    { id: 101, tenantId: 'tenant-pilot-upsheru', kode: 'EST-HRM-01', nama: 'Harmoni Residence (Demo)', kota: 'Kota Depok', status: 'aktif' },
    { id: 102, tenantId: 'tenant-pilot-upsheru', kode: 'EST-ASR-02', nama: 'Asri Valley Cluster (Demo)', kota: 'Kota Depok', status: 'aktif' },
    { id: 201, tenantId: 'tenant-demo-sawangan', kode: 'EST-SWG-01', nama: 'Sawangan Permai (Demo)', kota: 'Kota Depok', status: 'aktif' },
    { id: 202, tenantId: 'tenant-demo-sawangan', kode: 'EST-SWG-02', nama: 'Kencana Park Sawangan (Demo)', kota: 'Kota Depok', status: 'aktif' },
  ];

  const memberships = [
    { id: 9101, userId: 9002, tenantId: 'tenant-pilot-upsheru', role: 'admin', estateId: null, aktif: true },
    { id: 9102, userId: 9003, tenantId: 'tenant-pilot-upsheru', role: 'operasional', estateId: 101, aktif: true },
    { id: 9103, userId: 9004, tenantId: 'tenant-pilot-upsheru', role: 'kasir', estateId: 101, aktif: true },
    { id: 9104, userId: 9005, tenantId: 'tenant-pilot-upsheru', role: 'petugas', estateId: 101, aktif: true },
    { id: 9105, userId: 9006, tenantId: 'tenant-pilot-upsheru', role: 'pelanggan', estateId: 101, aktif: true },
  ];

  const houses = [
    { id: 1001, tenantId: 'tenant-pilot-upsheru', estateId: 101, kode: 'A-01', alamat: 'Blok A No. 1 (Demo)', status: 'aktif' },
    { id: 1002, tenantId: 'tenant-pilot-upsheru', estateId: 101, kode: 'A-02', alamat: 'Blok A No. 2 (Demo)', status: 'aktif' },
    { id: 1003, tenantId: 'tenant-pilot-upsheru', estateId: 101, kode: 'A-03', alamat: 'Blok A No. 3 (Demo)', status: 'kosong' },
    { id: 2001, tenantId: 'tenant-demo-sawangan', estateId: 201, kode: 'S-01', alamat: 'Blok S No. 1 (Demo)', status: 'aktif' },
  ];

  const pelanggan = Array.from({ length: 40 }, (_, i) => {
    const id = i + 1;
    const isPrimaryTenant = i < 20;
    const tenantId = isPrimaryTenant ? 'tenant-pilot-upsheru' : 'tenant-demo-sawangan';
    const sumberAkuisisi = i % 2 === 0 ? 'WASTEPAY' : 'MITRA';
    const komisiRate = sumberAkuisisi === 'WASTEPAY' ? 10 : 5;
    return {
      id,
      tenantId,
      kodePelanggan: `DEMO-${String(id).padStart(4, '0')}`,
      nama: `Warga Demo ${String(id).padStart(2, '0')}`,
      noTelepon: `0800001${String(id).padStart(4, '0')}`,
      alamat: `Jl. Simulasi Harmoni No. ${id} (Demo)`,
      kategori: 'level_1',
      status: 'aktif',
      sumberAkuisisi,
      komisiRate,
      houseId: id === 1 ? 1001 : id === 2 ? 1002 : id === 21 ? 2001 : null,
      kelurahanId: isPrimaryTenant ? 1 : 2,
      wilayahId: isPrimaryTenant ? 1 : 2,
    };
  });

  const tagihan = [
    {
      id: 1,
      tenantId: 'tenant-pilot-upsheru',
      pelangganId: 1,
      houseId: 1001,
      bulan: 4,
      tahun: 2026,
      jumlah: 50000,
      denda: 0,
      status: 'belum_bayar',
      noInvoice: 'INV/DEMO-0001/202604',
      jatuhTempo: new Date('2026-04-10T23:59:59.000Z'),
    },
    {
      id: 2,
      tenantId: 'tenant-pilot-upsheru',
      pelangganId: 2,
      houseId: 1002,
      bulan: 3,
      tahun: 2026,
      jumlah: 50000,
      denda: 0,
      status: 'lunas',
      noInvoice: 'INV/DEMO-0002/202603',
      jatuhTempo: new Date('2026-03-10T23:59:59.000Z'),
      tanggalLunas: now,
    },
  ];

  const payouts = [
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
      catatan: 'Simulasi pencairan saldo pool periode lalu',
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
      catatan: 'Menunggu persetujuan & disbursement simulasi superadmin',
    },
  ];

  const ledger = [
    {
      id: 1,
      tenantId: 'tenant-pilot-upsheru',
      tipe: 'CREDIT_PAYMENT',
      sumberAkuisisi: 'MITRA',
      komisiPersen: 5,
      nominalGross: 500000,
      feeGateway: 0,
      feePlatform: 25000,
      nominalNet: 475000,
      saldoSetelah: 475000,
      keterangan: 'Akumulasi pembayaran digital konsumen MITRA (5%)',
    },
    {
      id: 2,
      tenantId: 'tenant-pilot-upsheru',
      tipe: 'CREDIT_PAYMENT',
      sumberAkuisisi: 'WASTEPAY',
      komisiPersen: 10,
      nominalGross: 500000,
      feeGateway: 0,
      feePlatform: 50000,
      nominalNet: 450000,
      saldoSetelah: 925000,
      keterangan: 'Akumulasi pembayaran digital konsumen WASTEPAY (10%)',
    },
  ];

  return { tenants, users, estates, memberships, houses, pelanggan, tagihan, payouts, ledger };
}

async function runSeed() {
  const demoUrl = assertDemoSeedEnvironment(process.env);
  const isLocal = demoUrl.includes('localhost') || demoUrl.includes('127.0.0.1');
  const pool = new Pool({
    connectionString: demoUrl,
    ssl: isLocal ? undefined : { rejectUnauthorized: true },
  });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });
  const seed = buildDemoSeedData();

  try {
    console.log('[seed-demo] Connecting to isolated demo PostgreSQL...');
    for (const t of seed.tenants) {
      await prisma.tenant.upsert({ where: { id: t.id }, update: {}, create: t });
    }
    await prisma.kelurahan.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1, nama: 'Beji (Demo)', kode: 'BEJI-DEMO', kecamatan: 'Beji', kota: 'Kota Depok' },
    });
    await prisma.kelurahan.upsert({
      where: { id: 2 },
      update: {},
      create: { id: 2, nama: 'Sawangan (Demo)', kode: 'SWG-DEMO', kecamatan: 'Sawangan', kota: 'Kota Depok' },
    });
    await prisma.zona.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'Zona Harmoni (Demo)', kelurahanId: 1 },
    });
    await prisma.zona.upsert({
      where: { id: 2 },
      update: {},
      create: { id: 2, tenantId: 'tenant-demo-sawangan', nama: 'Zona Sawangan (Demo)', kelurahanId: 2 },
    });
    await prisma.wilayah.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1, tenantId: 'tenant-pilot-upsheru', nama: 'RW 01 Harmoni (Demo)', kelurahanId: 1, zonaId: 1 },
    });
    await prisma.wilayah.upsert({
      where: { id: 2 },
      update: {},
      create: { id: 2, tenantId: 'tenant-demo-sawangan', nama: 'RW 02 Sawangan (Demo)', kelurahanId: 2, zonaId: 2 },
    });
    await prisma.kategoriTarif.upsert({
      where: { kategori: 'level_1' },
      update: {},
      create: { kategori: 'level_1', label: 'Rumah Tangga Standar (Demo)', tarif: 50000 },
    });
    await prisma.tenantPaymentConfig.upsert({
      where: { tenantId: 'tenant-pilot-upsheru' },
      update: {},
      create: {
        tenantId: 'tenant-pilot-upsheru',
        gatewayMode: 'centralized_pool',
        commissionRateWastepay: 10,
        commissionRateMitra: 5,
        bankName: 'Bank Demo Nusantara',
        bankAccountNumber: '00001234001',
        bankAccountHolder: 'Mitra Hijau Depok (Demo)',
        aktif: true,
      },
    });

    for (const est of seed.estates) {
      await prisma.estate.upsert({ where: { id: est.id }, update: {}, create: est });
    }
    for (const h of seed.houses) {
      await prisma.house.upsert({ where: { id: h.id }, update: {}, create: h });
    }
    for (const p of seed.pelanggan) {
      await prisma.pelanggan.upsert({ where: { id: p.id }, update: {}, create: p });
    }
    for (const u of seed.users) {
      await prisma.user.upsert({ where: { id: u.id }, update: {}, create: u });
    }
    for (const m of seed.memberships) {
      await prisma.tenantMembership.upsert({ where: { id: m.id }, update: {}, create: m });
    }
    for (const tg of seed.tagihan) {
      await prisma.tagihan.upsert({ where: { id: tg.id }, update: {}, create: tg });
    }
    for (const po of seed.payouts) {
      await prisma.tenantPayout.upsert({ where: { id: po.id }, update: {}, create: po });
    }
    for (const lg of seed.ledger) {
      await prisma.tenantLedger.upsert({ where: { id: lg.id }, update: {}, create: lg });
    }

    await prisma.petugas.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        tenantId: 'tenant-pilot-upsheru',
        userId: 9005,
        nama: 'Petugas Rute Depok (Demo)',
        noTelepon: '08000009005',
        kelurahanId: 1,
        wilayahId: 1,
        aktif: true,
      },
    });
    await prisma.kendaraan.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        tenantId: 'tenant-pilot-upsheru',
        platNomor: 'B 9001 DEM',
        nama: 'Armada Demo 01',
        jenis: 'pickup',
        petugasId: 1,
        aktif: true,
      },
    });
    await prisma.rute.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        tenantId: 'tenant-pilot-upsheru',
        nama: 'Rute Harmoni Pagi (Demo)',
        hari: 'Senin, Rabu, Jumat',
        jam: '07:00',
        kelurahanId: 1,
        zonaId: 1,
        petugasId: 1,
        kendaraanId: 1,
        aktif: true,
      },
    });
    await prisma.jadwal.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        tenantId: 'tenant-pilot-upsheru',
        pelangganId: 1,
        ruteId: 1,
        hari: 'senin',
        jam: '07:00',
        aktif: true,
      },
    });
    await prisma.pengangkutan.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        tenantId: 'tenant-pilot-upsheru',
        pelangganId: 1,
        petugasId: 1,
        jadwalId: 1,
        zonaId: 1,
        tanggal: new Date('2026-04-01T07:00:00.000Z'),
        status: 'terjadwal',
      },
    });

    const syncSequences = [
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Kelurahan"', 'id'), COALESCE((SELECT MAX(id) FROM public."Kelurahan"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."KategoriTarif"', 'id'), COALESCE((SELECT MAX(id) FROM public."KategoriTarif"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."TenantPaymentConfig"', 'id'), COALESCE((SELECT MAX(id) FROM public."TenantPaymentConfig"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Zona"', 'id'), COALESCE((SELECT MAX(id) FROM public."Zona"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Wilayah"', 'id'), COALESCE((SELECT MAX(id) FROM public."Wilayah"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Estate"', 'id'), COALESCE((SELECT MAX(id) FROM public."Estate"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."House"', 'id'), COALESCE((SELECT MAX(id) FROM public."House"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Pelanggan"', 'id'), COALESCE((SELECT MAX(id) FROM public."Pelanggan"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."User"', 'id'), COALESCE((SELECT MAX(id) FROM public."User"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."TenantMembership"', 'id'), COALESCE((SELECT MAX(id) FROM public."TenantMembership"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Tagihan"', 'id'), COALESCE((SELECT MAX(id) FROM public."Tagihan"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."TenantPayout"', 'id'), COALESCE((SELECT MAX(id) FROM public."TenantPayout"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."TenantLedger"', 'id'), COALESCE((SELECT MAX(id) FROM public."TenantLedger"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Petugas"', 'id'), COALESCE((SELECT MAX(id) FROM public."Petugas"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Kendaraan"', 'id'), COALESCE((SELECT MAX(id) FROM public."Kendaraan"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Rute"', 'id'), COALESCE((SELECT MAX(id) FROM public."Rute"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Jadwal"', 'id'), COALESCE((SELECT MAX(id) FROM public."Jadwal"), 1), true)`,
      () => prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('public."Pengangkutan"', 'id'), COALESCE((SELECT MAX(id) FROM public."Pengangkutan"), 1), true)`,
    ];
    for (const runSeq of syncSequences) {
      await runSeq();
    }

    console.log('[seed-demo] Isolated synthetic demo dataset seeded idempotently.');
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runSeed().catch((err) => {
    console.error('[seed-demo] Failed:', err);
    process.exit(1);
  });
}
