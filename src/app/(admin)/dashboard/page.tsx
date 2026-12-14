import { prisma } from "@/lib/prisma";
import { formatRupiah, KATEGORI_PENGELUARAN } from "@/lib/utils";
import Link from "next/link";
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { resolveTenantWithDbFallback, resolveTenantByIdWithDbFallback, buildTenantFilter } from "@/lib/tenant";
import { getBrandConfig } from "@/lib/brand";
import { getSession } from "@/lib/auth";
import { getAllowedMenus } from "@/lib/rbac";
import { SAAS_TIER_RATES } from "@/lib/saas-plans";
import { getMitraFeeSummary, getPlatformFeeSummary } from "@/lib/fee-dashboard";
import { MitraFeeDashboardCard } from "@/components/dashboard/MitraFeeDashboardCard";
import CoreSaaSDashboard, { type CoreStatsData } from "@/components/core/CoreSaaSDashboard";
import {
  Users,
  FileText,
  CheckCircle2,
  AlertCircle,
  Truck,
  UserCheck,
  Wallet,
  Scale,
  Megaphone,
  Clock,
  Receipt,
  MessageSquare,
  AlertTriangle,
  PhoneOff,
  CreditCard,
  Building2,
  Coins,
  UserPlus,
  MapPin,
  CalendarCheck,
  MessageSquareWarning,
  Trophy,
  ArrowRight,
  TrendingUp,
  Download,
  Plus,
  Bot
} from "lucide-react";

export const dynamic = "force-dynamic";

const NAMA_BULAN = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

function formatNominalSingkat(num: number): string {
  if (num >= 1_000_000_000) {
    return `Rp ${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (num >= 1_000_000) {
    return `Rp ${(num / 1_000_000).toFixed(0)}jt`;
  }
  if (num >= 1_000) {
    return `Rp ${(num / 1_000).toFixed(0)}rb`;
  }
  return `Rp ${num}`;
}

async function getStats(tenantId: string, isPilot: boolean) {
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
    pemasukanTren: [0,0,0,0,0,0], pengeluaranTren: [0,0,0,0,0,0],
    maxTren: 1, topTunggakan: [] as any[],
    pembayaranPending: 0, totalPendingNominal: 0,
    klaimMenunggu: 0, totalKlaimNominal: 0,
    chatBelumDibaca: 0, tidakDiangkut: 0, notifGagal: 0,
    pickupTotal: 0, pickupSelesai: 0, pickupVolume: 0, pickupBerat: 0,
    petugasHadir: 0, petugasBertugas: 0, pengeluaranBulanIni: 0,
    armadaAktif: 0, armadaTotal: 0, gatewayPending: 0, notifSent: 0, notifTotal: 0,
    rekonHariIni: null as any, armadaPerJenis: [] as any[], totalDendaBulanIni: 0,
    pengeluaranPerKategori: [] as any[], pengumumanPenting: null as any,
    topReferral: [] as any[], komposisiSampah: [] as any[], performaKelurahan: [] as any[]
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
      komposisiSampah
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
      
      prisma.pengangkutan.groupBy({ by: ["jenisSampah"], where: { ...tenantWhere, tanggal: { gte: bulanIniStart }, status: "diambil", jenisSampah: { not: null }, deletedAt: null }, _sum: { volume: true, berat: true }, _count: { id: true } })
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

    const performaKelurahan = performaKelurahanRaw.map(row => ({
      kelurahan: row.kelurahan || "Belum Ditentukan",
      total_tagihan: Number(row.total_tagihan),
      lunas: Number(row.lunas),
      persen_lunas: Number(row.persen_lunas || 0)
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
            .filter((r) => r.tanggal.getMonth() + 1 === m.bulan && r.tanggal.getFullYear() === m.tahun)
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
      totalPelanggan, pelangganAktif, tagihanBulanIni,
      totalTagihanBulanIni: totalTagihanBulanIni._sum.jumlah || 0,
      totalPembayaranBulanIni: totalPembayaranBulanIni._sum.jumlah || 0,
      komplainBaru, totalPetugas, bulanLabels, pemasukanTren,
      pengeluaranTren: pengeluaranTrenArr, maxTren, topTunggakan,
      pembayaranPending, totalPendingNominal: totalPendingNominal._sum.jumlah || 0,
      klaimMenunggu, totalKlaimNominal: totalKlaimNominal._sum.nominal || 0,
      chatBelumDibaca, tidakDiangkut, notifGagal,
      pickupTotal, pickupSelesai, 
      pickupVolume: pickupVolumeBerat._sum.volume || 0, 
      pickupBerat: pickupVolumeBerat._sum.berat || 0,
      petugasHadir, petugasBertugas,
      pengeluaranBulanIni: pengeluaranBulanIniResult._sum.jumlah || 0,
      armadaAktif, armadaTotal, gatewayPending, notifSent, notifTotal,
      rekonHariIni, armadaPerJenis,
      totalDendaBulanIni: totalDendaBulanIniResult._sum.denda || 0,
      pengeluaranPerKategori, pengumumanPenting, topReferral, komposisiSampah, performaKelurahan
    };
  } catch (err) {
    console.error("getStats dashboard error:", err);
    return fallback;
  }
}

async function getCoreStats(): Promise<CoreStatsData> {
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
      prisma.tenant.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.mitraRegistration.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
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

    // Hitung real MRR dari paket tenant aktif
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
    const tonaseSampahBulan = (pengangkutanRealAgg._sum.berat || 0) > 0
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
    console.error("getCoreStats dashboard error:", err);
    return fallback;
  }
}

export default async function DashboardPage() {
  const headersList = await headers();
  const host = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  const tenantCtx = await resolveTenantWithDbFallback(host);
  const session = await getSession();

  // Mode Platform Tunggal WastePay:
  // Superadmin di portal pusat melihat Control Tower + Fee Agregat + Kuota 11 Kecamatan Depok.
  // Mitra (admin/kasir/petugas) selalu diarahkan ke data tenant miliknya sendiri.
  const isSuperadminControl = tenantCtx.isCore && session?.role === "superadmin";
  if (isSuperadminControl) {
    const coreStats = await getCoreStats();
    return <CoreSaaSDashboard stats={coreStats} />;
  }

  let effectiveTenantId = tenantCtx.tenant.id;
  let effectiveIsPilot = tenantCtx.isPilot;
  let mitraBrandName = tenantCtx.tenant.branding?.namaMitra || getBrandConfig().name;

  if (tenantCtx.isCore && session?.tenantId && session.tenantId !== "tenant-core-o2w") {
    const mitraCfg = await resolveTenantByIdWithDbFallback(session.tenantId);
    effectiveTenantId = session.tenantId;
    effectiveIsPilot = mitraCfg?.slug === "upsheru";
    mitraBrandName = mitraCfg?.branding?.namaMitra || "Mitra WastePay";
  }

  const allowedSet = new Set(session ? getAllowedMenus(session.role) : []);
  const canAccess = (menuKey: string) => allowedSet.has(menuKey);
  const showFeeCard = canAccess("laporan") || canAccess("tagihan");

  const [stats, mitraFee] = await Promise.all([
    getStats(effectiveTenantId, effectiveIsPilot),
    showFeeCard ? getMitraFeeSummary(effectiveTenantId, effectiveIsPilot) : Promise.resolve(null),
  ]);

  const { bulanLabels, pemasukanTren, pengeluaranTren, maxTren, topTunggakan } = stats;
  const now = new Date();
  const bulan = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ][now.getMonth()];
  const tahun = now.getFullYear();

  const tagihanBulanIni = stats.totalTagihanBulanIni;
  const terkumpul = stats.totalPembayaranBulanIni;
  const sisa = Math.max(0, tagihanBulanIni - terkumpul);
  const persenTerkumpul = tagihanBulanIni > 0 ? Math.round((terkumpul / tagihanBulanIni) * 100) : 0;

  // Additional Calcs
  const saldoBersih = terkumpul - stats.pengeluaranBulanIni;
  const deliveryRate = stats.notifTotal > 0 ? Math.round((stats.notifSent / stats.notifTotal) * 100) : 100;

  let systemStatusLabel = "Aktif Normal";
  let systemStatusTone = "bg-[var(--em-good-soft)] text-[var(--em-good)]";
  if (stats.armadaTotal > 0 && stats.armadaAktif < stats.armadaTotal / 2) {
    systemStatusLabel = "Ada Gangguan";
    systemStatusTone = "bg-[var(--em-bad-soft)] text-[var(--em-bad)]";
  } else if (stats.gatewayPending > 0 || deliveryRate < 80) {
    systemStatusLabel = "Perlu Perhatian";
    systemStatusTone = "bg-[var(--em-warn-soft)] text-[var(--em-warn)]";
  }

  const stageActions = [
    {
      menuKey: "daftar",
      stage: "Tahap 2 · Warga",
      label: "Registrasi Warga",
      desc: "Daftarkan pelanggan baru (5 langkah)",
      href: "/registrasi",
      icon: <UserPlus size={17} strokeWidth={1.85} />,
    },
    {
      menuKey: "pelanggan",
      stage: "Tahap 2 · Warga",
      label: "Pelanggan & Survei",
      desc: `${stats.pelangganAktif.toLocaleString("id-ID")} warga aktif terdaftar`,
      href: "/pelanggan",
      icon: <Users size={17} strokeWidth={1.85} />,
    },
    {
      menuKey: "peta",
      stage: "Tahap 3 · Armada",
      label: "Peta & Navigasi",
      desc: `${stats.armadaAktif}/${stats.armadaTotal} armada siap rute`,
      href: "/peta",
      icon: <MapPin size={17} strokeWidth={1.85} />,
    },
    {
      menuKey: "tagihan",
      stage: "Tahap 4 · Tagihan",
      label: "Verifikasi & Tagihan",
      desc: stats.pembayaranPending > 0 ? `${stats.pembayaranPending} pembayaran menunggu` : `Kelola tagihan ${bulan}`,
      href: "/tagihan",
      icon: <CreditCard size={17} strokeWidth={1.85} />,
    },
    {
      menuKey: "rekonsiliasi",
      stage: "Tahap 4 · Kas",
      label: "Rekonsiliasi Kas",
      desc: stats.rekonHariIni ? "Audit kas hari ini selesai" : "Belum audit kas hari ini",
      href: "/rekonsiliasi",
      icon: <Scale size={17} strokeWidth={1.85} />,
    },
    {
      menuKey: "klaim",
      stage: "Tahap 4 · Klaim",
      label: "Klaim Petugas",
      desc: stats.klaimMenunggu > 0 ? `${stats.klaimMenunggu} klaim menunggu` : "Tidak ada klaim pending",
      href: "/klaim",
      icon: <Coins size={17} strokeWidth={1.85} />,
    },
    {
      menuKey: "komplain",
      stage: "Tahap 5 · Layanan",
      label: "Tiket Komplain",
      desc: stats.komplainBaru > 0 ? `${stats.komplainBaru} aduan baru` : "Semua aduan terselesaikan",
      href: "/komplain",
      icon: <MessageSquareWarning size={17} strokeWidth={1.85} />,
    },
    {
      menuKey: "absensi",
      stage: "Tahap 3 · Tim",
      label: "Presensi GPS",
      desc: `${stats.petugasHadir} dari ${stats.totalPetugas} petugas hadir`,
      href: "/absensi",
      icon: <CalendarCheck size={17} strokeWidth={1.85} />,
    },
  ].filter((a) => canAccess(a.menuKey));

  const actionQueue = [
    canAccess("tagihan") && stats.pembayaranPending > 0
      ? {
          id: "bayar",
          title: `${stats.pembayaranPending} Pembayaran Pending`,
          desc: "Menunggu verifikasi bukti transfer",
          href: "/tagihan",
          cta: "Verifikasi",
          tone: "text-[var(--em-warn)] bg-[var(--em-warn-soft)]",
          icon: <Clock size={15} />,
        }
      : null,
    canAccess("klaim") && stats.klaimMenunggu > 0
      ? {
          id: "klaim",
          title: `${stats.klaimMenunggu} Klaim Petugas`,
          desc: "Menunggu persetujuan dana",
          href: "/klaim",
          cta: "Review",
          tone: "text-[var(--em-accent-text)] bg-[var(--em-accent-soft)]",
          icon: <Receipt size={15} />,
        }
      : null,
    canAccess("pengangkutan") && stats.tidakDiangkut > 0
      ? {
          id: "angkut",
          title: `${stats.tidakDiangkut} Titik Terlewat`,
          desc: "Belum terangkut hari ini",
          href: "/pengangkutan?status=tidak_diangkut",
          cta: "Cek Ritase",
          tone: "text-[var(--em-bad)] bg-[var(--em-bad-soft)]",
          icon: <AlertTriangle size={15} />,
        }
      : null,
    canAccess("chat") && stats.chatBelumDibaca > 0
      ? {
          id: "chat",
          title: `${stats.chatBelumDibaca} Pesan Petugas`,
          desc: "Pesan lapangan belum dibaca",
          href: "/chat",
          cta: "Buka Chat",
          tone: "text-[var(--em-info)] bg-[var(--em-info-soft)]",
          icon: <MessageSquare size={15} />,
        }
      : null,
    canAccess("notifikasi") && stats.notifGagal > 0
      ? {
          id: "notif",
          title: `${stats.notifGagal} WA Gateway Gagal`,
          desc: "Notifikasi perlu dikirim ulang",
          href: "/notifikasi",
          cta: "Periksa",
          tone: "text-[var(--em-bad)] bg-[var(--em-bad-soft)]",
          icon: <PhoneOff size={15} />,
        }
      : null,
  ].filter(Boolean) as Array<{
    id: string;
    title: string;
    desc: string;
    href: string;
    cta: string;
    tone: string;
    icon: React.ReactNode;
  }>;

  const armadaMap: Record<string, string> = {
    dump_truck: "Dump Truck",
    pickup: "Pickup",
    gerobak: "Gerobak",
  };
  const armadaStr =
    stats.armadaPerJenis.length > 0
      ? stats.armadaPerJenis.map((a) => `${armadaMap[a.jenis] || a.jenis} (${a._count.id})`).join(" · ")
      : "Belum ada armada aktif";

  return (
    <div className="em-page space-y-6">
      {/* 1. Embrix Page Header */}
      <div className="em-phead">
        <div>
          <span className="em-pill">
            <span className="em-pill-dot" />
            Tahap 01 · Ringkasan Operasional
          </span>
          <h1 className="mt-2">Ringkasan — {bulan} {tahun}</h1>
          <p className="mt-1">
            Alur pantauan retribusi, ritase armada, dan tindak lanjut {mitraBrandName}
          </p>
        </div>

        <div className="em-phead-actions">
          {canAccess("laporan") && (
            <Link href="/laporan" className="em-btn">
              <Download size={14} />
              <span>Laporan</span>
            </Link>
          )}
          {canAccess("tagihan") && (
            <Link href="/tagihan" className="em-btn em-btn-primary">
              <Plus size={14} />
              <span>Kelola Tagihan</span>
            </Link>
          )}
        </div>
      </div>

      {/* Pengumuman Penting */}
      {stats.pengumumanPenting && (
        <div className="rounded-2xl border border-[var(--em-line-2)] bg-[var(--em-warn-soft)] px-4 py-3 flex items-start gap-3">
          <Megaphone size={16} className="text-[var(--em-warn)] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <strong className="text-xs font-bold text-[var(--em-ink)]">
              {stats.pengumumanPenting.judul}
            </strong>
            <p className="text-xs text-[var(--em-muted)] mt-0.5">{stats.pengumumanPenting.isi}</p>
          </div>
        </div>
      )}

      {/* Antrean Tindak Lanjut Prioritas */}
      {actionQueue.length > 0 && (
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--em-line)] flex items-center justify-between bg-[var(--em-well)]">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#ff5b1f] animate-pulse" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--em-ink)]">
                Antrean Tindak Lanjut ({actionQueue.length})
              </h2>
            </div>
            <span className="text-[11px] font-mono text-[var(--em-muted)]">Prioritas Harian</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-[var(--em-line)]">
            {actionQueue.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="bg-[var(--em-card)] hover:bg-[var(--em-well)] p-3.5 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${item.tone}`}>
                    {item.icon}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--em-ink)] truncate">{item.title}</p>
                    <p className="text-[11px] text-[var(--em-muted)] truncate">{item.desc}</p>
                  </div>
                </div>
                <span className="text-xs font-bold text-[var(--em-accent-text)] shrink-0 flex items-center gap-1">
                  {item.cta} <ArrowRight size={12} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 2. 4 KPI Utama Operasional */}
      <div className="em-statrow">
        <div className="em-card em-stat">
          <small>Warga Aktif</small>
          <div className="em-stat-v">{(stats.pelangganAktif || 0).toLocaleString("id-ID")}</div>
          <div className="em-stat-sub">
            dari {(stats.totalPelanggan || 0).toLocaleString("id-ID")} pelanggan terdaftar
          </div>
        </div>
        <div className="em-card em-stat">
          <small>Realisasi Tagihan</small>
          <div className="em-stat-v">{persenTerkumpul}%</div>
          <div className="em-stat-sub">
            {formatRupiah(terkumpul)} · {(stats.tagihanBulanIni || 0).toLocaleString("id-ID")} belum lunas
          </div>
        </div>
        <div className="em-card em-stat">
          <small>Pengangkutan Hari Ini</small>
          <div className="em-stat-v">
            {stats.pickupSelesai}/{stats.pickupTotal}
          </div>
          <div className="em-stat-sub">
            {stats.pickupTotal === 0
              ? `${stats.petugasHadir}/${stats.totalPetugas} petugas hadir`
              : `${stats.pickupVolume}m³ · ${stats.petugasHadir} petugas hadir`}
          </div>
        </div>
        <div className="em-card em-stat">
          <small>Saldo Bersih Bulan Ini</small>
          <div className="em-stat-v">
            {saldoBersih >= 0 ? "+" : ""}
            {formatNominalSingkat(saldoBersih)}
          </div>
          <div className="em-stat-sub">
            Keluar {formatRupiah(stats.pengeluaranBulanIni)} · Komplain baru {stats.komplainBaru}
          </div>
        </div>
      </div>

      {/* 2b. Perhitungan Fee Mitra (Rp 0/bln · 5% Mitra vs 10% WastePay) */}
      {mitraFee && (
        <MitraFeeDashboardCard fee={mitraFee} mitraName={mitraBrandName} />
      )}

      {/* 3. Akses Cepat per Tahapan Operasional (Filtered by Role) */}
      {stageActions.length > 0 && (
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--em-ink)]">
                Alur Kerja Operasional
              </h2>
              <p className="text-xs text-[var(--em-muted)] mt-0.5">
                Pintasan cepat sesuai tahap kerja harian &amp; hak akses Anda
              </p>
            </div>
            {canAccess("ai-command") && (
              <Link
                href="/ai-command"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--em-accent-soft)] text-[var(--em-accent-text)] text-xs font-bold hover:opacity-90 transition"
              >
                <Bot size={13} />
                <span>AI Hub &amp; Approval</span>
                <ArrowRight size={12} />
              </Link>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {stageActions.map((a) => (
              <Link
                key={a.menuKey}
                href={a.href}
                className="group p-3 rounded-xl border border-[var(--em-line)] bg-[var(--em-card-2)] hover:border-[var(--em-accent-text)]/40 hover:bg-[var(--em-well)] transition-all flex items-start gap-3"
              >
                <span className="w-8 h-8 rounded-lg bg-[var(--em-card)] border border-[var(--em-line)] text-[var(--em-accent-text)] flex items-center justify-center shrink-0">
                  {a.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--em-muted)]">
                    {a.stage}
                  </span>
                  <span className="block text-xs font-bold text-[var(--em-ink)] truncate mt-0.5">
                    {a.label}
                  </span>
                  <span className="block text-[11px] text-[var(--em-muted)] truncate mt-0.5">
                    {a.desc}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 4. Analitik Inti (Penagihan, Arus Kas, Tunggakan & Wilayah) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Progress Penagihan + Cashflow 6 Bulan */}
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--em-ink)]">
                  Realisasi &amp; Arus Kas 6 Bulan
                </h2>
                <p className="text-xs text-[var(--em-muted)] mt-0.5">
                  Terkumpul {formatRupiah(terkumpul)} dari target {formatRupiah(tagihanBulanIni)}
                </p>
              </div>
              <span className="text-lg font-extrabold font-mono tabular-nums text-[var(--em-accent-text)]">
                {persenTerkumpul}%
              </span>
            </div>

            <div className="h-2.5 w-full bg-[var(--em-well)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#ff5b1f] rounded-full transition-all"
                style={{ width: `${Math.min(100, persenTerkumpul)}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-[var(--em-line)] text-xs">
              <div>
                <span className="text-[11px] text-[var(--em-muted)] block">Belum Terbayar</span>
                <span className="font-bold font-mono tabular-nums text-[var(--em-ink)]">
                  {formatRupiah(sisa)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--em-muted)] block">Pengeluaran</span>
                <span className="font-bold font-mono tabular-nums text-[var(--em-ink)]">
                  {formatRupiah(stats.pengeluaranBulanIni)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-[var(--em-muted)] block">Denda Terhitung</span>
                <span className="font-bold font-mono tabular-nums text-[var(--em-warn)]">
                  {formatRupiah(stats.totalDendaBulanIni)}
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] text-[var(--em-muted)] mb-2">
              <span>Tren Kas 6 Bulan</span>
              <span className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#3fb46a]" /> Masuk
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#ff5b1f]" /> Keluar
                </span>
              </span>
            </div>
            <div className="flex items-end gap-2 h-32 border-b border-[var(--em-line)] pb-2">
              {bulanLabels.map((m, i) => {
                const masuk = pemasukanTren[i];
                const keluar = pengeluaranTren[i];
                const hMasuk = Math.max(5, Math.round((masuk / maxTren) * 100));
                const hKeluar = Math.max(5, Math.round((keluar / maxTren) * 100));
                return (
                  <div
                    key={m.label}
                    className="flex-1 h-full flex items-end justify-center gap-1"
                    title={`${m.label} — Masuk ${formatRupiah(masuk)} · Keluar ${formatRupiah(keluar)}`}
                  >
                    <div className="w-3 sm:w-4 bg-[#3fb46a] rounded-t" style={{ height: `${hMasuk}%` }} />
                    <div className="w-3 sm:w-4 bg-[#ff5b1f] rounded-t" style={{ height: `${hKeluar}%` }} />
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              {bulanLabels.map((m) => (
                <span key={m.label} className="flex-1 text-center text-[10px] font-mono text-[var(--em-muted)]">
                  {m.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Tunggakan Prioritas & Kinerja Kelurahan */}
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--em-ink)]">
                  Tunggakan Perlu Follow-up
                </h2>
                <p className="text-xs text-[var(--em-muted)] mt-0.5">
                  Pelanggan dengan akumulasi tagihan terbesar
                </p>
              </div>
              {canAccess("tagihan") && (
                <Link href="/tagihan" className="text-xs font-bold text-[var(--em-accent-text)] hover:underline">
                  Lihat Semua →
                </Link>
              )}
            </div>
            {topTunggakan.length === 0 ? (
              <div className="py-5 text-center rounded-xl bg-[var(--em-well)] text-xs text-[var(--em-muted)]">
                Nihil tunggakan kritis bulan ini.
              </div>
            ) : (
              <div className="space-y-2">
                {topTunggakan.slice(0, 4).map((t, i) => (
                  <div
                    key={t.kode}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--em-card-2)] border border-[var(--em-line)]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 h-5 rounded-md bg-[var(--em-card)] border border-[var(--em-line)] flex items-center justify-center text-[11px] font-mono font-bold text-[var(--em-muted)] shrink-0">
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--em-ink)] truncate">{t.nama}</p>
                        <p className="text-[11px] text-[var(--em-muted)] font-mono truncate">
                          {t.kode} · {t.wilayah || "—"}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold text-[var(--em-bad)] font-mono tabular-nums">
                        {formatRupiah(t.total)}
                      </p>
                      <span className="text-[11px] text-[var(--em-muted)]">{t.jumlahTagihan} bln</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[var(--em-line)]">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--em-ink)]">
                Status Operasional &amp; Wilayah
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${systemStatusTone}`}>
                {systemStatusLabel}
              </span>
            </div>

            {stats.performaKelurahan.length > 0 ? (
              <div className="space-y-2 mb-3">
                {stats.performaKelurahan.slice(0, 4).map((k) => (
                  <div key={k.kelurahan} className="flex items-center gap-3 text-xs">
                    <span className="w-28 shrink-0 truncate font-medium text-[var(--em-ink)]">
                      {k.kelurahan}
                    </span>
                    <div className="flex-1 bg-[var(--em-well)] h-1.5 rounded-full overflow-hidden">
                      <div className="h-full bg-[#3fb46a] rounded-full" style={{ width: `${k.persen_lunas}%` }} />
                    </div>
                    <span className="w-10 text-right font-mono font-bold text-[var(--em-ink)]">
                      {k.persen_lunas}%
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--em-muted)] mb-3">
                Armada: {stats.armadaAktif}/{stats.armadaTotal} unit ({armadaStr}) · Delivery WA {deliveryRate}%
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--em-muted)] pt-2 border-t border-[var(--em-line)]">
              <span>Armada: {armadaStr}</span>
              <div className="flex items-center gap-3">
                {canAccess("pengeluaran") && (
                  <Link href="/pengeluaran" className="font-semibold text-[var(--em-accent-text)] hover:underline">
                    + Catat Biaya
                  </Link>
                )}
                {canAccess("rute") && (
                  <Link href="/rute?tab=jadwal" className="font-semibold text-[var(--em-accent-text)] hover:underline">
                    Jadwal Rute →
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
