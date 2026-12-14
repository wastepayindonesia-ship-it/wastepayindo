import { prisma } from "./prisma";

export const DEFAULT_COMMISSION_WASTEPAY = 10; // 10% untuk konsumen yang berasal dari WastePay
export const DEFAULT_COMMISSION_MITRA = 5; // 5% untuk konsumen yang dimasukkan dari mitra
export const DEFAULT_MONTHLY_FEE = 0; // Rp 0 biaya bulanan mitra

export type AcquisitionSource = "WASTEPAY" | "MITRA";

/** Tarif untuk event baru. Kontrak historis berbeda memerlukan rekonsiliasi,
 * bukan diam-diam diubah atau dihitung ulang. */
export function officialRateForNewCommission(
  source: string | null | undefined,
  customerRate?: number | null,
  config?: { commissionRateWastepay?: number | null; commissionRateMitra?: number | null }
): { sumberAkuisisi: AcquisitionSource; ratePersen: number } {
  const normalized = typeof source === "string" ? source.trim().toUpperCase() : "";
  if (normalized !== "MITRA" && normalized !== "WASTEPAY") {
    throw new Error("Sumber akuisisi tidak valid; rekonsiliasi diperlukan");
  }
  const expected = normalized === "MITRA" ? DEFAULT_COMMISSION_MITRA : DEFAULT_COMMISSION_WASTEPAY;
  const configured = normalized === "MITRA" ? config?.commissionRateMitra : config?.commissionRateWastepay;
  if ((customerRate != null && (!Number.isFinite(customerRate) || customerRate !== expected)) ||
      (configured != null && (!Number.isFinite(configured) || configured !== expected))) {
    throw new Error("Tarif komisi historis berbeda; rekonsiliasi kontrak diperlukan");
  }
  return { sumberAkuisisi: normalized, ratePersen: expected };
}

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
 * Baca hanya dua kolom tarif komisi. Tidak menyentuh kolom kredensial gateway.
 * Mengembalikan `undefined` bila client tidak mendukung raw query (unit test
 * dengan tx tiruan) — pemanggil lalu memakai tarif default 5%/10%.
 */
async function loadCommissionConfig(
  tx: { $queryRaw?: unknown },
  tenantId: string
): Promise<{ commissionRateWastepay: number | null; commissionRateMitra: number | null } | undefined> {
  if (typeof tx?.$queryRaw !== "function") return undefined;
  try {
    const rows = await (
      tx as {
        $queryRaw: <T>(q: TemplateStringsArray, ...v: unknown[]) => Promise<T>;
      }
    ).$queryRaw<
      Array<{ commissionRateWastepay: number | null; commissionRateMitra: number | null }>
    >`SELECT "commissionRateWastepay","commissionRateMitra" FROM "TenantPaymentConfig" WHERE "tenantId" = ${tenantId} LIMIT 1`;
    return rows[0];
  } catch (err) {
    const code = (err as { meta?: { code?: string }; message?: string }).meta?.code;
    // Tabel belum ada pada skema lama → pakai tarif default, jangan gagalkan
    // pencatatan komisi. Error izin (42501) TIDAK ditelan: itu bug konfigurasi.
    if (code === "42P01" || /relation .* does not exist/i.test(String((err as Error)?.message))) {
      return undefined;
    }
    throw err;
  }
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

  const alreadyRecorded = await tx.tenantLedger.findFirst({
    where: {
      pembayaranId: opts.pembayaranId,
      tipe: { in: ["CREDIT_PAYMENT", "DEBIT_CASH_COMMISSION"] },
    },
    select: { id: true },
  });
  if (alreadyRecorded) return;

  // Konfigurasi tarif komisi dibaca dengan SELECT kolom sempit via SQL
  // berparameter. Runtime TIDAK memiliki akses tabel penuh (kredensial gateway
  // `apiKey`/`merchantCode` ada di tabel yang sama), sehingga grant-nya
  // column-level. Prisma `select` tetap menyusun query yang membutuhkan
  // privilege tabel, jadi raw query eksplisit dipakai di sini.
  //
  // Sengaja tanpa `.catch`: kegagalan pencatatan komisi harus terlihat, bukan
  // meninggalkan transaksi yang sudah ter-abort (PostgreSQL 25P02).
  const paymentCfg = await loadCommissionConfig(tx, opts.tenantId);

  const official = officialRateForNewCommission(opts.sumberAkuisisi, opts.komisiRateOverride, paymentCfg);
  const split = calculateFeeSplit({
    tarif: opts.tarif,
    sumberAkuisisi: official.sumberAkuisisi,
    rateOverride: official.ratePersen,
    isOnlinePoolPayment: opts.isOnlinePoolPayment,
    feeGateway: opts.feeGateway ?? 0,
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
}
