import { prisma } from "./prisma";

export const DEFAULT_COMMISSION_WASTEPAY = 10; // 10% untuk konsumen yang berasal dari WastePay
export const DEFAULT_COMMISSION_MITRA = 5; // 5% untuk konsumen yang dimasukkan dari mitra
export const DEFAULT_MONTHLY_FEE = 0; // Rp 0 biaya bulanan mitra

export type AcquisitionSource = "WASTEPAY" | "MITRA";

export interface FeeSplitCalculation {
  sumberAkuisisi: AcquisitionSource;
  grossTarif: number;
  ratePersen: number;
  feeWastePay: number;
  feeGateway: number;
  hakBersihMitra: number;
  netLedgerDelta: number;
  ledgerTipe: "CREDIT_PAYMENT" | "DEBIT_CASH_COMMISSION";
}

export function normalizeAcquisitionSource(value?: string | null): AcquisitionSource {
  return String(value || "").toUpperCase() === "WASTEPAY" ? "WASTEPAY" : "MITRA";
}

export function resolveCommissionRate(
  sumberAkuisisi?: string | null,
  rateOverride?: number | null,
  config?: { commissionRateWastepay?: number | null; commissionRateMitra?: number | null }
): { sumberAkuisisi: AcquisitionSource; ratePersen: number } {
  const source = normalizeAcquisitionSource(sumberAkuisisi);
  if (typeof rateOverride === "number" && Number.isFinite(rateOverride) && rateOverride >= 0) {
    return { sumberAkuisisi: source, ratePersen: rateOverride };
  }
  if (source === "WASTEPAY") {
    return {
      sumberAkuisisi: "WASTEPAY",
      ratePersen: config?.commissionRateWastepay ?? DEFAULT_COMMISSION_WASTEPAY,
    };
  }
  return {
    sumberAkuisisi: "MITRA",
    ratePersen: config?.commissionRateMitra ?? DEFAULT_COMMISSION_MITRA,
  };
}

/**
 * Hitung pembagian komisi WastePay vs hak mitra pada satu tagihan/pembayaran:
 * - Biaya bulanan mitra: Rp 0
 * - Konsumen dari WastePay: komisi 10% dari tarif (hak mitra 90%)
 * - Konsumen dari Mitra: komisi 5% dari tarif (hak mitra 95%)
 * - Pembayaran digital (pool WastePay): saldo mitra dikreditkan +(tarif - feeWastePay - feeGateway)
 * - Pembayaran tunai langsung ke mitra: komisi WastePay didebitkan -(feeWastePay) di buku kas mitra
 */
export function calculateFeeSplit(opts: {
  tarif: number;
  sumberAkuisisi?: string | null;
  rateOverride?: number | null;
  isOnlinePoolPayment: boolean;
  feeGateway?: number;
  config?: { commissionRateWastepay?: number | null; commissionRateMitra?: number | null };
}): FeeSplitCalculation {
  const grossTarif = Math.max(0, Math.round(opts.tarif || 0));
  const { sumberAkuisisi, ratePersen } = resolveCommissionRate(
    opts.sumberAkuisisi,
    opts.rateOverride,
    opts.config
  );
  const feeWastePay = Math.round(grossTarif * (ratePersen / 100));
  const feeGateway = Math.max(0, Math.round(opts.feeGateway || 0));

  if (opts.isOnlinePoolPayment) {
    const hakBersihMitra = Math.max(0, grossTarif - feeWastePay - feeGateway);
    return {
      sumberAkuisisi,
      grossTarif,
      ratePersen,
      feeWastePay,
      feeGateway,
      hakBersihMitra,
      netLedgerDelta: hakBersihMitra,
      ledgerTipe: "CREDIT_PAYMENT",
    };
  }

  // Pembayaran tunai/langsung ke mitra: mitra pegang 100%, berutang komisi WastePay (5% atau 10%)
  const hakBersihMitra = Math.max(0, grossTarif - feeWastePay);
  return {
    sumberAkuisisi,
    grossTarif,
    ratePersen,
    feeWastePay,
    feeGateway: 0,
    hakBersihMitra,
    netLedgerDelta: -feeWastePay,
    ledgerTipe: "DEBIT_CASH_COMMISSION",
  };
}

/**
 * Tentukan sumber akuisisi pelanggan baru dengan perlindungan anti-gaming:
 * Jika nomor HP yang sama pernah terdaftar sebagai pelanggan `WASTEPAY` (10%) dalam 12 bulan terakhir
 * pada tenant manapun (termasuk yang dihapus/nonaktif), tag `WASTEPAY` (10%) tetap dipertahankan.
 */
export async function resolvePelangganAttribution(opts: {
  requestedSource: AcquisitionSource;
  noTelepon: string;
  tenantId: string;
}): Promise<{ sumberAkuisisi: AcquisitionSource; komisiRate: number; lockInherited: boolean }> {
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - 1);

  if (opts.requestedSource === "MITRA" && opts.noTelepon) {
    try {
      const priorWastepay = await prisma.pelanggan.findFirst({
        where: {
          noTelepon: opts.noTelepon,
          sumberAkuisisi: "WASTEPAY",
          createdAt: { gte: cutoff },
        },
        select: { id: true },
      });
      if (priorWastepay) {
        return {
          sumberAkuisisi: "WASTEPAY",
          komisiRate: DEFAULT_COMMISSION_WASTEPAY,
          lockInherited: true,
        };
      }
    } catch {
      // Abaikan bila kolom belum dimigrasi di lingkungan non-migrasi
    }
  }

  return {
    sumberAkuisisi: opts.requestedSource,
    komisiRate:
      opts.requestedSource === "WASTEPAY"
        ? DEFAULT_COMMISSION_WASTEPAY
        : DEFAULT_COMMISSION_MITRA,
    lockInherited: false,
  };
}

/**
 * Catat transaksi buku kas mitra (`TenantLedger`) untuk pembayaran lunas (online maupun tunai).
 * Idempotent per `pembayaranId` agar tidak terjadi pencatatan ganda.
 */
export async function recordCommissionLedgerTx(
  tx: any,
  opts: {
    tenantId: string;
    pembayaranId: number;
    tarif: number;
    sumberAkuisisi?: string | null;
    komisiRateOverride?: number | null;
    isOnlinePoolPayment: boolean;
    metodeLabel?: string | null;
    feeGateway?: number;
  }
): Promise<void> {
  if (!opts.tenantId || opts.tenantId === "tenant-core-o2w") return;

  try {
    const alreadyRecorded = await tx.tenantLedger.findFirst({
      where: {
        pembayaranId: opts.pembayaranId,
        tipe: { in: ["CREDIT_PAYMENT", "DEBIT_CASH_COMMISSION"] },
      },
      select: { id: true },
    });
    if (alreadyRecorded) return;

    const paymentCfg = await tx.tenantPaymentConfig
      .findUnique({ where: { tenantId: opts.tenantId } })
      .catch(() => null);

    const split = calculateFeeSplit({
      tarif: opts.tarif,
      sumberAkuisisi: opts.sumberAkuisisi,
      rateOverride: opts.komisiRateOverride,
      isOnlinePoolPayment: opts.isOnlinePoolPayment,
      feeGateway: opts.feeGateway ?? 0,
      config: paymentCfg || undefined,
    });

    const lastLedger = await tx.tenantLedger.findFirst({
      where: { tenantId: opts.tenantId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { saldoSetelah: true },
    });
    const prevSaldo = lastLedger?.saldoSetelah ?? 0;
    const saldoSetelah = prevSaldo + split.netLedgerDelta;

    const sourceLabel =
      split.sumberAkuisisi === "WASTEPAY" ? "Konsumen WastePay (10%)" : "Konsumen Mitra (5%)";
    const payMode = opts.isOnlinePoolPayment
      ? `Online ${opts.metodeLabel || "QRIS/Gateway"}`
      : `Tunai/Manual (${opts.metodeLabel || "Kasir"})`;

    await tx.tenantLedger.create({
      data: {
        tenantId: opts.tenantId,
        pembayaranId: opts.pembayaranId,
        tipe: split.ledgerTipe,
        sumberAkuisisi: split.sumberAkuisisi,
        komisiPersen: split.ratePersen,
        nominalGross: split.grossTarif,
        feeGateway: split.feeGateway,
        feePlatform: split.feeWastePay,
        nominalNet: split.netLedgerDelta,
        saldoSetelah,
        keterangan: `${payMode} #${opts.pembayaranId} [${sourceLabel}] — Komisi WastePay ${split.ratePersen}%: Rp ${split.feeWastePay.toLocaleString("id-ID")}`,
      },
    });
  } catch (err) {
    console.warn("[Commission Ledger] Gagal mencatat ledger komisi:", err);
  }
}
