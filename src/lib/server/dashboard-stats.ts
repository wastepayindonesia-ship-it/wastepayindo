import { prisma } from "@/lib/prisma";
import { KATEGORI_PENGELUARAN } from "@/lib/utils";
import { Prisma } from "@prisma/client";
import { buildTenantFilter } from "@/lib/tenant";
import { SAAS_TIER_RATES } from "@/lib/saas-plans";
import { getPlatformFeeSummary } from "@/lib/fee-dashboard";
import type { CoreStatsData } from "@/components/core/CoreSaaSDashboard";

const NAMA_BULAN = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

export async function getMitraDashboardStats(tenantId: string, isPilot: boolean) {
  const tenantWhere = buildTenantFilter(tenantId, isPilot);
  const now = new Date();
  const bulanIni = now.getMonth();
  const tahunIni = now.getFullYear();

  const todayStart = new Date(tahunIni, bulanIni, now.getDate());
  const todayEnd = new Date(todayStart);
  todayEnd.setDate(todayEnd.getDate() + 1);
  const tujuhHariLalu = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const bulanIniStart = new Date(tahunIni, bulanIni, 1);

  const bulanLabels: { bulan: number; tahun: number; label: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(tahunIni, bulanIni - i, 1);
    bulanLabels.push({
      bulan: d.getMonth() + 1,
      tahun: d.getFullYear(),
      label: `${NAMA_BULAN[d.getMonth()]} '${String(d.getFullYear()).slice(2)}`,
    });
  }

  const fallback = {
    totalPelanggan: 0, pelangganAktif: 0, tagihanBulanIni: 0,
    totalTagihanBulanIni: 0, totalPembayaranBulanIni: 0,
    komplainBaru: 0, totalPetugas: 0, bulanLabels,
    pemasukanTren: [0, 0, 0, 0, 0, 0], pengeluaranTren: [0, 0, 0, 0, 0, 0],
    maxTren: 1, topTunggakan: [] as any[],
    pembayaranPending: 0, totalPendingNominal: 0,
    klaimMenunggu: 0, totalKlaimNominal: 0,
    chatBelumDibaca: 0, tidakDiangkut: 0, notifGagal: 0,
    pickupTotal: 0, pickupSelesai: 0, pickupVolume: 0, pickupBerat: 0,
    petugasHadir: 0, petugasBertugas: 0, pengeluaranBulanIni: 0,
    armadaAktif: 0, armadaTotal: 0, gatewayPending: 0, notifSent: 0, notifTotal: 0,
    rekonHariIni: null as any, armadaPerJenis: [] as any[], totalDendaBulanIni: 0,
    pengeluaranPerKategori: [] as any[], pengumumanPenting: null as any,
    topReferral: [] as any[], komposisiSampah: [] as any[], performaKelurahan: [] as any[],
  };

  try {
    const [
      totalPelanggan, pelangganAktif, tagihanBulanIni, totalTagihanBulanIni, totalPembayaranBulanIni,
      komplainBaru, totalPetugas,
      pembayaranPending, totalPendingNominal,
      klaimMenunggu, totalKlaimNominal,
      chatBelumDibaca, tidakDiangkut, notifGagal,
      pickupTotal, pickupSelesai, pickupVolumeBerat,
      petugasHadir, petugasBertugas,
      pengeluaranBulanIniResult,
      armadaAktif, armadaTotal, gatewayPending, notifSent, notifTotal,
      rekonHariIni,
      armadaPerJenis,
      totalDendaBulanIniResult,
      pengeluaranPerKategori,
      pengumumanPenting,
      topReferral,
      komposisiSampah,
    ] = await Promise.all([
      prisma.pelanggan.count({ where: { ...tenantWhere, deletedAt: null } }),
      prisma.pelanggan.count({ where: { ...tenantWhere, status: "aktif", deletedAt: null } }),
      prisma.tagihan.count({
        where: { ...tenantWhere, bulan: bulanIni + 1, tahun: tahunIni, status: { in: ["belum_bayar", "tunggakan"] }, deletedAt: null },
      }),
      prisma.tagihan.aggregate({
        where: { ...tenantWhere, bulan: bulanIni + 1, tahun: tahunIni, deletedAt: null },
        _sum: { jumlah: true },
      }),
      prisma.pembayaran.aggregate({
        where: { ...tenantWhere, tanggal: { gte: bulanIniStart }, status: "terverifikasi" },
        _sum: { jumlah: true },
      }),
      prisma.komplain.count({ where: { ...tenantWhere, status: "baru" } }),
      prisma.petugas.count({ where: { ...tenantWhere, aktif: true, deletedAt: null } }),
      prisma.pembayaran.count({ where: { ...tenantWhere, status: "pending", metode: { not: "duitku" } } }),
      prisma.pembayaran.aggregate({ where: { ...tenantWhere, status: "pending", metode: { not: "duitku" } }, _sum: { jumlah: true } }),
      prisma.klaimPetugas.count({ where: { ...tenantWhere, status: "menunggu" } }),
      prisma.klaimPetugas.aggregate({ where: { ...tenantWhere, status: "menunggu" }, _sum: { nominal: true } }),
      prisma.chatPesan.count({ where: { ...tenantWhere, dariPetugas: true, dibaca: false } }),
      prisma.pengangkutan.count({ where: { ...tenantWhere, tanggal: { gte: todayStart, lt: todayEnd }, status: "tidak_diangkut", deletedAt: null } }),
      prisma.notifikasi.count({ where: { ...tenantWhere, status: "gagal" } }),
      prisma.pengangkutan.count({ where: { ...tenantWhere, tanggal: { gte: todayStart, lt: todayEnd }, deletedAt: null } }),
      prisma.pengangkutan.count({ where: { ...tenantWhere, tanggal: { gte: todayStart, lt: todayEnd }, status: "diambil", deletedAt: null } }),
      prisma.pengangkutan.aggregate({ where: { ...tenantWhere, tanggal: { gte: todayStart, lt: todayEnd }, status: "diambil", deletedAt: null }, _sum: { volume: true, berat: true } }),
      prisma.absensi.count({ where: { ...tenantWhere, waktuMasuk: { gte: todayStart }, status: "hadir" } }),
      prisma.absensi.count({ where: { ...tenantWhere, waktuMasuk: { gte: todayStart }, waktuSelesai: null, status: "hadir" } }),
      prisma.pengeluaran.aggregate({ where: { ...tenantWhere, tanggal: { gte: bulanIniStart } }, _sum: { jumlah: true } }),
      prisma.kendaraan.count({ where: { ...tenantWhere, aktif: true, deletedAt: null } }),
      prisma.kendaraan.count({ where: { ...tenantWhere, deletedAt: null } }),
      prisma.duitkuTransaction.count({ where: { ...tenantWhere, statusCode: "01" } }),
      prisma.notifikasi.count({ where: { ...tenantWhere, status: "terkirim", createdAt: { gte: bulanIniStart } } }),
      prisma.notifikasi.count({ where: { ...tenantWhere, createdAt: { gte: bulanIniStart } } }),
      prisma.rekonsiliasi.findFirst({ where: { ...tenantWhere, tanggal: { gte: todayStart } }, orderBy: { tanggal: "desc" }, select: { selisih: true, totalTunaiSistem: true, totalTunaiFisik: true } }),
      prisma.kendaraan.groupBy({ by: ["jenis"], where: { ...tenantWhere, aktif: true, deletedAt: null }, _count: { id: true } }),
      prisma.tagihan.aggregate({ where: { ...tenantWhere, bulan: bulanIni + 1, tahun: tahunIni, deletedAt: null, denda: { not: null } }, _sum: { denda: true } }),
      prisma.pengeluaran.groupBy({ by: ["kategori"], where: { ...tenantWhere, tanggal: { gte: bulanIniStart } }, _sum: { jumlah: true }, orderBy: { _sum: { jumlah: "desc" } } }),
      prisma.pengumuman.findFirst({ where: { ...tenantWhere, penting: true, createdAt: { gte: tujuhHariLalu } }, orderBy: { createdAt: "desc" }, select: { judul: true, isi: true, createdAt: true } }),
      prisma.pelanggan.groupBy({ by: ["referal"], where: { ...tenantWhere, referal: { not: null }, deletedAt: null }, _count: { id: true }, orderBy: { _count: { id: "desc" } }, take: 5 }),
      prisma.pengangkutan.groupBy({ by: ["jenisSampah"], where: { ...tenantWhere, tanggal: { gte: bulanIniStart }, status: "diambil", jenisSampah: { not: null }, deletedAt: null }, _sum: { volume: true, berat: true }, _count: { id: true } }),
    ]);

    const tenantSqlFilter = isPilot
      ? Prisma.sql`AND (t."tenantId" = ${tenantId} OR t."tenantId" IS NULL) AND (p."tenantId" = ${tenantId} OR p."tenantId" IS NULL)`
      : Prisma.sql`AND t."tenantId" = ${tenantId} AND p."tenantId" = ${tenantId}`;

    const performaKelurahanRaw = await prisma.$queryRaw<any[]>`
      SELECT
        k.nama AS kelurahan,
        COUNT(t.id) AS total_tagihan,
        COUNT(CASE WHEN t.status = 'lunas' THEN 1 END) AS lunas,
        ROUND(
          COUNT(CASE WHEN t.status = 'lunas' THEN 1 END) * 100.0
          / NULLIF(COUNT(t.id), 0)
        ) AS persen_lunas
      FROM "Tagihan" t
      JOIN "Pelanggan" p ON t."pelangganId" = p.id
      LEFT JOIN "Kelurahan" k ON p."kelurahanId" = k.id
      WHERE t.bulan = ${bulanIni + 1}
        AND t.tahun = ${tahunIni}
        AND t."deletedAt" IS NULL
        AND p."deletedAt" IS NULL
        ${tenantSqlFilter}
      GROUP BY k.nama
      ORDER BY persen_lunas ASC
      LIMIT 8
    `;

    const performaKelurahan = performaKelurahanRaw.map((row) => ({
      kelurahan: row.kelurahan || "Belum Ditentukan",
      total_tagihan: Number(row.total_tagihan),
      lunas: Number(row.lunas),
      persen_lunas: Number(row.persen_lunas || 0),
    }));

    const startTren = new Date(tahunIni, bulanIni - 5, 1);
    const [pembayaranTren, pengeluaranTren] = await Promise.all([
      prisma.pembayaran.findMany({
        where: { ...tenantWhere, status: "terverifikasi", tanggal: { gte: startTren } },
        select: { tanggal: true, jumlah: true },
      }),
      prisma.pengeluaran.findMany({
        where: { ...tenantWhere, tanggal: { gte: startTren } },
        select: { tanggal: true, jumlah: true },
      }),
    ]);

    const sumPerBulan = (rows: { tanggal: Date; jumlah: number }[]) =>
      bulanLabels.map((m) =>
        Math.round(
          rows
            .filter((r) => new Date(r.tanggal).getMonth() + 1 === m.bulan && new Date(r.tanggal).getFullYear() === m.tahun)
            .reduce((s, r) => s + r.jumlah, 0)
        )
      );
    const pemasukanTren = sumPerBulan(pembayaranTren);
    const pengeluaranTrenArr = sumPerBulan(pengeluaranTren);
    const maxTren = Math.max(1, ...pemasukanTren, ...pengeluaranTrenArr);

    const topTunggakanRaw = await prisma.$queryRaw<any[]>`
      SELECT
        p.nama AS nama,
        p."kodePelanggan" AS kode,
        COALESCE(k.nama, '—') AS wilayah,
        SUM(t.jumlah + COALESCE(t.denda, 0)) AS total,
        COUNT(t.id) AS jumlah_tagihan
      FROM "Tagihan" t
      JOIN "Pelanggan" p ON t."pelangganId" = p.id
      LEFT JOIN "Kelurahan" k ON p."kelurahanId" = k.id
      WHERE t."deletedAt" IS NULL
        AND p."deletedAt" IS NULL
        AND t.status IN ('belum_bayar', 'tunggakan')
        ${tenantSqlFilter}
      GROUP BY p.id, p.nama, p."kodePelanggan", k.nama
      ORDER BY total DESC
      LIMIT 5
    `;

    const topTunggakan = topTunggakanRaw.map((row) => ({
      nama: String(row.nama),
      kode: String(row.kode),
      wilayah: String(row.wilayah || "—"),
      total: Number(row.total || 0),
      jumlahTagihan: Number(row.jumlah_tagihan || 0),
    }));

    return {
      totalPelanggan,
      pelangganAktif,
      tagihanBulanIni,
      totalTagihanBulanIni: totalTagihanBulanIni._sum.jumlah || 0,
      totalPembayaranBulanIni: totalPembayaranBulanIni._sum.jumlah || 0,
      komplainBaru,
      totalPetugas,
      bulanLabels,
      pemasukanTren,
      pengeluaranTren: pengeluaranTrenArr,
      maxTren,
      topTunggakan,
      pembayaranPending,
      totalPendingNominal: totalPendingNominal._sum.jumlah || 0,
      klaimMenunggu,
      totalKlaimNominal: totalKlaimNominal._sum.nominal || 0,
      chatBelumDibaca,
      tidakDiangkut,
      notifGagal,
      pickupTotal,
      pickupSelesai,
      pickupVolume: Math.round((pickupVolumeBerat._sum.volume || 0) * 10) / 10,
      pickupBerat: Math.round(pickupVolumeBerat._sum.berat || 0),
      petugasHadir,
      petugasBertugas,
      pengeluaranBulanIni: pengeluaranBulanIniResult._sum.jumlah || 0,
      armadaAktif,
      armadaTotal,
      gatewayPending,
      notifSent,
      notifTotal,
      rekonHariIni,
      armadaPerJenis,
      totalDendaBulanIni: totalDendaBulanIniResult._sum.denda || 0,
      pengeluaranPerKategori: pengeluaranPerKategori.map((k: any) => ({
        kategori: KATEGORI_PENGELUARAN[k.kategori] || k.kategori,
        total: k._sum?.jumlah || 0,
      })),
      pengumumanPenting,
      topReferral: topReferral.map((r: any) => ({
        referal: r.referal || "-",
        jumlah: r._count?.id || 0,
      })),
      komposisiSampah,
      performaKelurahan,
    };
  } catch (err) {
    console.error("getMitraDashboardStats error:", err);
    return fallback;
  }
}

export async function getCoreDashboardStats(): Promise<CoreStatsData> {
  const fallback: CoreStatsData = {
    totalTenants: 0,
    activeTenants: 0,
    pendingRegistrations: 0,
    estimasiWargaEkosistem: 0,
    mrrEstimasi: 0,
    grossVolumeBulan: 0,
    tonaseSampahBulan: 0,
    reduksiKarbonTon: 0,
    tenantsList: [],
    recentRegistrations: [],
  };

  const now = new Date();
  const bulanIniStart = new Date(now.getFullYear(), now.getMonth(), 1);

  try {
    const [
      totalTenants,
      activeTenants,
      pendingRegistrations,
      tenantsList,
      recentRegistrations,
      totalWargaDb,
      pembayaranRealAgg,
      pengangkutanRealAgg,
    ] = await Promise.all([
      prisma.tenant.count(),
      prisma.tenant.count({ where: { status: "aktif" } }),
      prisma.mitraRegistration.count({ where: { status: "menunggu_review" } }),
      prisma.tenant.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
      prisma.mitraRegistration.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
      prisma.pelanggan.count({ where: { deletedAt: null } }),
      prisma.pembayaran.aggregate({
        where: { status: "terverifikasi", tanggal: { gte: bulanIniStart } },
        _sum: { jumlah: true },
      }),
      prisma.pengangkutan.aggregate({
        where: { deletedAt: null, status: "diambil", tanggal: { gte: bulanIniStart } },
        _sum: { berat: true, volume: true },
      }),
    ]);

    const allActiveTenants = await prisma.tenant.findMany({
      where: { status: "aktif" },
      select: { paketLangganan: true },
    });

    let mrrEstimasi = 0;
    for (const t of allActiveTenants) {
      const p = (t.paketLangganan || "").toLowerCase();
      mrrEstimasi += SAAS_TIER_RATES[p] ?? 0;
    }

    const platformFee = await getPlatformFeeSummary();
    const estimasiWargaEkosistem = totalWargaDb;
    const grossVolumeBulan = pembayaranRealAgg._sum.jumlah || 0;
    const tonaseSampahBulan =
      (pengangkutanRealAgg._sum.berat || 0) > 0
        ? Math.round(Number(pengangkutanRealAgg._sum.berat) / 1000)
        : Math.round((totalWargaDb * 2.5 * 30) / 1000);
    const reduksiKarbonTon = Math.round(tonaseSampahBulan * 0.85);

    return {
      totalTenants,
      activeTenants,
      pendingRegistrations,
      estimasiWargaEkosistem,
      mrrEstimasi,
      grossVolumeBulan,
      tonaseSampahBulan,
      reduksiKarbonTon,
      tenantsList,
      recentRegistrations,
      platformFee,
    };
  } catch (err) {
    console.error("getCoreDashboardStats error:", err);
    return fallback;
  }
}
