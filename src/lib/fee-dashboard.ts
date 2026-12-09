import { prisma } from "./prisma";
import { buildTenantFilter } from "./tenant";
import {
  calculateFeeSplit,
  DEFAULT_COMMISSION_MITRA,
  DEFAULT_COMMISSION_WASTEPAY,
} from "./commission";
import {
  getDepokKecamatanSlotSummaries,
  type KecamatanSlotSummary,
} from "./depok-kecamatan";

export interface FeeTierBucket {
  txCount: number;
  grossTarif: number;
  feeWastePay: number;
  hakMitra: number;
  ratePersen: number;
}

export interface MitraFeeSummary {
  bulanLabel: string;
  biayaBulanan: number; // Rp 0
  wastepayCustomerCount: number;
  mitraCustomerCount: number;
  tierWastepay: FeeTierBucket; // 10%
  tierMitra: FeeTierBucket; // 5%
  totalGross: number;
  totalFeeWastePay: number;
  totalHakMitra: number;
  digitalPoolGross: number;
  digitalHakMitra: number;
  tunaiGross: number;
  tunaiFeeWastePay: number;
  netEstimasiSettlement: number; // positif = hak cair mitra, negatif = komisi tunai terutang ke WastePay
  ledgerBalance: number;
}

export interface PlatformFeeSummary {
  biayaBulananMitra: number;
  tierWastepay: FeeTierBucket; // 10%
  tierMitra: FeeTierBucket; // 5%
  totalGross: number;
  totalFeeWastePay: number;
  totalHakMitra: number;
  digitalGross: number;
  tunaiGross: number;
  depokKecamatans: KecamatanSlotSummary[];
}

function isOnlineMethod(metode?: string | null): boolean {
  const m = String(metode || "").toLowerCase();
  return m.includes("duitku") || m.includes("qris") || m.includes("va") || m.includes("ewallet");
}

function summarizePayments(
  payments: Array<{
    jumlah: number;
    metode: string;
    tagihan: { jumlah: number } | null;
    pelanggan: { sumberAkuisisi?: string | null; komisiRate?: number | null } | null;
  }>,
  paymentCfg?: { commissionRateWastepay?: number | null; commissionRateMitra?: number | null } | null
) {
  const tierWastepay: FeeTierBucket = {
    txCount: 0,
    grossTarif: 0,
    feeWastePay: 0,
    hakMitra: 0,
    ratePersen: paymentCfg?.commissionRateWastepay ?? DEFAULT_COMMISSION_WASTEPAY,
  };
  const tierMitra: FeeTierBucket = {
    txCount: 0,
    grossTarif: 0,
    feeWastePay: 0,
    hakMitra: 0,
    ratePersen: paymentCfg?.commissionRateMitra ?? DEFAULT_COMMISSION_MITRA,
  };

  let digitalPoolGross = 0;
  let digitalHakMitra = 0;
  let tunaiGross = 0;
  let tunaiFeeWastePay = 0;

  for (const p of payments) {
    const tarif = p.tagihan?.jumlah ?? p.jumlah;
    const online = isOnlineMethod(p.metode);
    const split = calculateFeeSplit({
      tarif,
      sumberAkuisisi: p.pelanggan?.sumberAkuisisi,
      rateOverride: p.pelanggan?.komisiRate,
      isOnlinePoolPayment: online,
      feeGateway: 0,
      config: paymentCfg || undefined,
    });

    if (split.sumberAkuisisi === "WASTEPAY") {
      tierWastepay.txCount += 1;
      tierWastepay.grossTarif += split.grossTarif;
      tierWastepay.feeWastePay += split.feeWastePay;
      tierWastepay.hakMitra += split.hakBersihMitra;
    } else {
      tierMitra.txCount += 1;
      tierMitra.grossTarif += split.grossTarif;
      tierMitra.feeWastePay += split.feeWastePay;
      tierMitra.hakMitra += split.hakBersihMitra;
    }

    if (online) {
      digitalPoolGross += split.grossTarif;
      digitalHakMitra += split.hakBersihMitra;
    } else {
      tunaiGross += split.grossTarif;
      tunaiFeeWastePay += split.feeWastePay;
    }
  }

  return {
    tierWastepay,
    tierMitra,
    totalGross: tierWastepay.grossTarif + tierMitra.grossTarif,
    totalFeeWastePay: tierWastepay.feeWastePay + tierMitra.feeWastePay,
    totalHakMitra: tierWastepay.hakMitra + tierMitra.hakMitra,
    digitalPoolGross,
    digitalHakMitra,
    tunaiGross,
    tunaiFeeWastePay,
    netEstimasiSettlement: digitalHakMitra - tunaiFeeWastePay,
  };
}

/**
 * Hitung ringkasan fee bulanan & atribusi konsumen (10% WastePay / 5% Mitra) untuk 1 Mitra.
 */
export async function getMitraFeeSummary(
  tenantId: string,
  isPilot: boolean
): Promise<MitraFeeSummary> {
  const now = new Date();
  const bulanIniStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const bulanLabel = now.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
  const tenantWhere = buildTenantFilter(tenantId, isPilot);

  const empty: MitraFeeSummary = {
    bulanLabel,
    biayaBulanan: 0,
    wastepayCustomerCount: 0,
    mitraCustomerCount: 0,
    tierWastepay: { txCount: 0, grossTarif: 0, feeWastePay: 0, hakMitra: 0, ratePersen: 10 },
    tierMitra: { txCount: 0, grossTarif: 0, feeWastePay: 0, hakMitra: 0, ratePersen: 5 },
    totalGross: 0,
    totalFeeWastePay: 0,
    totalHakMitra: 0,
    digitalPoolGross: 0,
    digitalHakMitra: 0,
    tunaiGross: 0,
    tunaiFeeWastePay: 0,
    netEstimasiSettlement: 0,
    ledgerBalance: 0,
  };

  try {
    const [payments, paymentCfg, latestLedger, wastepayCount, mitraCount] = await Promise.all([
      prisma.pembayaran.findMany({
        where: {
          ...tenantWhere,
          status: "terverifikasi",
          tanggal: { gte: bulanIniStart },
        },
        select: {
          jumlah: true,
          metode: true,
          tagihan: { select: { jumlah: true } },
          pelanggan: { select: { sumberAkuisisi: true, komisiRate: true } },
        },
      }),
      prisma.tenantPaymentConfig
        .findUnique({ where: { tenantId } })
        .catch(() => null),
      prisma.tenantLedger
        .findFirst({
          where: { tenantId },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { saldoSetelah: true },
        })
        .catch(() => null),
      prisma.pelanggan
        .count({ where: { ...tenantWhere, deletedAt: null, sumberAkuisisi: "WASTEPAY" } })
        .catch(() => 0),
      prisma.pelanggan
        .count({ where: { ...tenantWhere, deletedAt: null, sumberAkuisisi: "MITRA" } })
        .catch(async () => prisma.pelanggan.count({ where: { ...tenantWhere, deletedAt: null } })),
    ]);

    const agg = summarizePayments(payments as any, paymentCfg);

    return {
      bulanLabel,
      biayaBulanan: 0,
      wastepayCustomerCount: wastepayCount,
      mitraCustomerCount: mitraCount,
      ...agg,
      ledgerBalance: latestLedger?.saldoSetelah ?? agg.netEstimasiSettlement,
    };
  } catch (err) {
    console.warn("[FeeDashboard] Fallback hitung fee mitra:", err);
    return empty;
  }
}

/**
 * Hitung ringkasan fee platform pusat WastePay (semua mitra + kuota 11 kecamatan Depok).
 */
export async function getPlatformFeeSummary(): Promise<PlatformFeeSummary> {
  const now = new Date();
  const bulanIniStart = new Date(now.getFullYear(), now.getMonth(), 1);

  try {
    const [payments, depokKecamatans] = await Promise.all([
      prisma.pembayaran.findMany({
        where: {
          status: "terverifikasi",
          tanggal: { gte: bulanIniStart },
        },
        select: {
          jumlah: true,
          metode: true,
          tagihan: { select: { jumlah: true } },
          pelanggan: { select: { sumberAkuisisi: true, komisiRate: true } },
        },
      }),
      getDepokKecamatanSlotSummaries(),
    ]);

    const agg = summarizePayments(payments as any, null);

    return {
      biayaBulananMitra: 0,
      tierWastepay: agg.tierWastepay,
      tierMitra: agg.tierMitra,
      totalGross: agg.totalGross,
      totalFeeWastePay: agg.totalFeeWastePay,
      totalHakMitra: agg.totalHakMitra,
      digitalGross: agg.digitalPoolGross,
      tunaiGross: agg.tunaiGross,
      depokKecamatans,
    };
  } catch {
    return {
      biayaBulananMitra: 0,
      tierWastepay: { txCount: 0, grossTarif: 0, feeWastePay: 0, hakMitra: 0, ratePersen: 10 },
      tierMitra: { txCount: 0, grossTarif: 0, feeWastePay: 0, hakMitra: 0, ratePersen: 5 },
      totalGross: 0,
      totalFeeWastePay: 0,
      totalHakMitra: 0,
      digitalGross: 0,
      tunaiGross: 0,
      depokKecamatans: await getDepokKecamatanSlotSummaries().catch(() => []),
    };
  }
}
