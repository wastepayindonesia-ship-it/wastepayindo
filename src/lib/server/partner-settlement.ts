import type { Prisma } from "@prisma/client";
import { logAudit } from "@/lib/audit";
import { DEFAULT_COMMISSION_MITRA, DEFAULT_COMMISSION_WASTEPAY } from "@/lib/commission";
import { CORE_TENANT } from "@/lib/tenant/config";

export class PartnerSettlementError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "PartnerSettlementError";
    this.status = status;
  }
}

export interface SettlementActor {
  userId: number;
  role: string;
  tenantId: string;
  isCore: boolean;
}

export interface PartnerEscrowSummary {
  tenantId: string;
  totalCreditNet: number;
  totalCashCommissionDebit: number;
  netPoolEarned: number;
  totalPayoutPaid: number;
  totalPayoutPending: number;
  disbursableEscrow: number;
  availableForNewRequest: number;
  commissionRules: {
    mitraPercent: number;
    wastepayPercent: number;
  };
}

export interface RequestPayoutInput {
  tenantId: string;
  totalNominal: number;
  biayaTransfer?: number;
  bankTujuan?: string;
  rekeningTujuan?: string;
  namaPenerima?: string;
  catatan?: string;
  idempotencyKey?: string;
}

export interface ProcessPayoutInput {
  payoutId: number;
  action: "approve_disburse" | "reject";
  catatan?: string;
  buktiTransfer?: string;
}

type DbLike = {
  tenant: { findUnique: (args: any) => Promise<any>; findMany: (args: any) => Promise<any[]> };
  tenantPaymentConfig?: { findUnique: (args: any) => Promise<any> };
  tenantLedger: {
    findMany: (args: any) => Promise<any[]>;
    findFirst: (args: any) => Promise<any>;
    create: (args: any) => Promise<any>;
  };
  tenantPayout: {
    findMany: (args: any) => Promise<any[]>;
    findUnique: (args: any) => Promise<any>;
    findFirst: (args: any) => Promise<any>;
    create: (args: any) => Promise<any>;
    update: (args: any) => Promise<any>;
    updateMany: (args: any) => Promise<{ count: number }>;
  };
  auditLog: { create: (args: any) => Promise<any> };
  $queryRaw?: (query: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
  $transaction?: <T>(fn: (tx: any) => Promise<T>) => Promise<T>;
};

export function assertPositiveSafeInt(value: unknown, fieldName: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new PartnerSettlementError(
      400,
      `${fieldName} harus berupa bilangan bulat (integer Rupiah) lebih dari 0.`
    );
  }
  return value;
}

export function assertNonNegativeSafeInt(value: unknown, fieldName: string): number {
  if (value === undefined || value === null || value === "") return 0;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new PartnerSettlementError(
      400,
      `${fieldName} harus berupa bilangan bulat >= 0 (tanpa desimal).`
    );
  }
  return value;
}

function buildSimulatedBatchCode(tenantId: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const suffix = String(Date.now()).slice(-4) + String(Math.floor(Math.random() * 90) + 10);
  const tag = tenantId.replace(/[^a-z0-9]/gi, "").slice(-4).toUpperCase() || "MTRA";
  return `PO/${y}${m}${d}/${tag}${suffix}`;
}

function normalizeIdempotencyMarker(raw?: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const clean = trimmed.replace(/[^a-zA-Z0-9:_-]/g, "").slice(0, 64);
  return clean || null;
}

export async function computePartnerEscrowSummary(
  db: DbLike,
  tenantId: string
): Promise<PartnerEscrowSummary> {
  const [ledgers, payouts] = await Promise.all([
    db.tenantLedger.findMany({
      where: { tenantId },
      select: { tipe: true, nominalNet: true },
    }),
    db.tenantPayout.findMany({
      where: { tenantId },
      select: { status: true, totalNominal: true },
    }),
  ]);

  let totalCreditNet = 0;
  let totalCashCommissionDebit = 0;
  for (const row of ledgers) {
    const net = Math.round(Number(row.nominalNet || 0));
    if (row.tipe === "CREDIT_PAYMENT") {
      totalCreditNet += Math.max(0, net);
    } else if (row.tipe === "DEBIT_CASH_COMMISSION") {
      totalCashCommissionDebit += Math.abs(net);
    }
  }

  let totalPayoutPaid = 0;
  let totalPayoutPending = 0;
  for (const payout of payouts) {
    const amt = Math.round(Number(payout.totalNominal || 0));
    if (payout.status === "berhasil") {
      totalPayoutPaid += Math.max(0, amt);
    } else if (payout.status === "proses") {
      totalPayoutPending += Math.max(0, amt);
    }
  }

  const netPoolEarned = Math.max(0, totalCreditNet - totalCashCommissionDebit);
  const disbursableEscrow = Math.max(0, netPoolEarned - totalPayoutPaid);
  const availableForNewRequest = Math.max(0, disbursableEscrow - totalPayoutPending);

  return {
    tenantId,
    totalCreditNet,
    totalCashCommissionDebit,
    netPoolEarned,
    totalPayoutPaid,
    totalPayoutPending,
    disbursableEscrow,
    availableForNewRequest,
    commissionRules: {
      mitraPercent: DEFAULT_COMMISSION_MITRA,
      wastepayPercent: DEFAULT_COMMISSION_WASTEPAY,
    },
  };
}

export async function listPartnerPayouts(
  db: DbLike,
  actor: SettlementActor,
  filterTenantId?: string | null
) {
  const scopedTenantId =
    actor.role === "superadmin"
      ? filterTenantId && filterTenantId !== "all"
        ? filterTenantId
        : undefined
      : actor.tenantId;

  const payouts = await db.tenantPayout.findMany({
    where: scopedTenantId ? { tenantId: scopedTenantId } : undefined,
    include: {
      tenant: { select: { id: true, slug: true, namaMitra: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  const targetTenantIds = scopedTenantId
    ? [scopedTenantId]
    : Array.from(
        new Set(
          (
            await db.tenant.findMany({
              where: { id: { not: CORE_TENANT.id } },
              select: { id: true },
            })
          ).map((t) => t.id)
        )
      );

  const summaries: Record<string, PartnerEscrowSummary> = {};
  for (const tid of targetTenantIds) {
    summaries[tid] = await computePartnerEscrowSummary(db, tid);
  }

  return { payouts, summaries };
}

export async function requestPartnerPayout(
  db: DbLike,
  actor: SettlementActor,
  input: RequestPayoutInput
) {
  if (actor.role !== "superadmin" && actor.role !== "admin") {
    throw new PartnerSettlementError(403, "Peran Anda tidak diizinkan mengajukan settlement mitra.");
  }

  const targetTenantId = String(input.tenantId || "").trim();
  if (!targetTenantId || targetTenantId === CORE_TENANT.id) {
    throw new PartnerSettlementError(400, "Tenant mitra tujuan settlement tidak valid.");
  }

  if (actor.role !== "superadmin" && targetTenantId !== actor.tenantId) {
    throw new PartnerSettlementError(403, "Dilarang mengajukan settlement untuk tenant mitra lain.");
  }

  const totalNominal = assertPositiveSafeInt(input.totalNominal, "Nominal settlement");
  const biayaTransfer = assertNonNegativeSafeInt(input.biayaTransfer, "Biaya transfer");
  if (biayaTransfer >= totalNominal) {
    throw new PartnerSettlementError(
      400,
      "Biaya transfer harus lebih kecil dari total nominal settlement."
    );
  }
  const nominalDiterima = totalNominal - biayaTransfer;
  const idemKey = normalizeIdempotencyMarker(input.idempotencyKey);

  const runTx = async (tx: DbLike) => {
    if (typeof tx.$queryRaw === "function") {
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${targetTenantId} FOR UPDATE`;
    }
    const tenant = await tx.tenant.findUnique({
      where: { id: targetTenantId },
      select: { id: true, namaMitra: true, status: true },
    });
    if (!tenant) {
      throw new PartnerSettlementError(404, "Tenant mitra tidak ditemukan.");
    }

    const payCfg = tx.tenantPaymentConfig
      ? await tx.tenantPaymentConfig
          .findUnique({
            where: { tenantId: targetTenantId },
            select: {
              bankName: true,
              bankAccountNumber: true,
              bankAccountHolder: true,
            },
          })
          .catch(() => null)
      : null;

    const bankTujuan = String(input.bankTujuan || payCfg?.bankName || "").trim();
    const rekeningTujuan = String(input.rekeningTujuan || payCfg?.bankAccountNumber || "").trim();
    const namaPenerima = String(input.namaPenerima || payCfg?.bankAccountHolder || tenant.namaMitra || "").trim();

    if (!bankTujuan || !rekeningTujuan || !namaPenerima) {
      throw new PartnerSettlementError(
        400,
        "Data rekening tujuan mitra (bank, nomor rekening, dan atas nama) harus lengkap."
      );
    }

    const existingPending = await tx.tenantPayout.findMany({
      where: { tenantId: targetTenantId },
      select: { id: true, status: true, totalNominal: true, catatan: true },
    });

    if (idemKey) {
      const marker = `[IDEM:${idemKey}]`;
      const duplicateByKey = existingPending.find(
        (p) => typeof p.catatan === "string" && p.catatan.includes(marker)
      );
      if (duplicateByKey) {
        throw new PartnerSettlementError(
          409,
          "Permintaan settlement duplikat: kunci idempotensi sudah tercatat."
        );
      }
    }

    const duplicatePendingSameAmount = existingPending.find(
      (p) => p.status === "proses" && Math.round(Number(p.totalNominal || 0)) === totalNominal
    );
    if (duplicatePendingSameAmount) {
      throw new PartnerSettlementError(
        409,
        "Sudah ada pengajuan settlement berstatus 'proses' dengan nominal yang sama."
      );
    }

    const escrow = await computePartnerEscrowSummary(tx, targetTenantId);
    if (totalNominal > escrow.availableForNewRequest) {
      throw new PartnerSettlementError(
        400,
        `Nominal Rp ${totalNominal.toLocaleString("id-ID")} melebihi saldo escrow tersedia (Rp ${escrow.availableForNewRequest.toLocaleString("id-ID")}).`
      );
    }

    const baseNote = String(input.catatan || "Pengajuan pencairan escrow mitra (simulasi)").trim();
    const fullNote = idemKey ? `${baseNote} [IDEM:${idemKey}]` : baseNote;

    const created = await tx.tenantPayout.create({
      data: {
        tenantId: targetTenantId,
        nomorBatch: buildSimulatedBatchCode(targetTenantId),
        totalNominal,
        biayaTransfer,
        nominalDiterima,
        bankTujuan,
        rekeningTujuan,
        namaPenerima,
        status: "proses",
        buktiTransfer: null,
        catatan: fullNote,
      },
      include: {
        tenant: { select: { id: true, slug: true, namaMitra: true } },
      },
    });

    await logAudit(
      "create",
      "TenantPayout",
      created.id,
      null,
      {
        nomorBatch: created.nomorBatch,
        tenantId: targetTenantId,
        totalNominal,
        nominalDiterima,
        status: "proses",
        mode: "SIMULASI",
      },
      { tx: tx as unknown as Prisma.TransactionClient, tenantId: targetTenantId, actorId: actor.userId }
    );

    const updatedEscrow = await computePartnerEscrowSummary(tx, targetTenantId);
    return { payout: created, escrow: updatedEscrow };
  };

  return db.$transaction ? db.$transaction(runTx) : runTx(db);
}

export async function processPartnerPayout(
  db: DbLike,
  actor: SettlementActor,
  input: ProcessPayoutInput
) {
  if (actor.role !== "superadmin") {
    throw new PartnerSettlementError(
      403,
      "Hanya superadmin platform yang dapat menyetujui atau menolak pencairan mitra."
    );
  }

  const payoutId = assertPositiveSafeInt(input.payoutId, "ID payout");
  if (input.action !== "approve_disburse" && input.action !== "reject") {
    throw new PartnerSettlementError(400, "Aksi settlement tidak valid (gunakan approve_disburse atau reject).");
  }

  const runTx = async (tx: DbLike) => {
    if (typeof tx.$queryRaw === "function") {
      await tx.$queryRaw`SELECT id, status FROM "TenantPayout" WHERE id = ${payoutId} FOR UPDATE`;
    }
    const existing = await tx.tenantPayout.findUnique({
      where: { id: payoutId },
      include: {
        tenant: { select: { id: true, slug: true, namaMitra: true } },
      },
    });

    if (!existing) {
      throw new PartnerSettlementError(404, "Data settlement mitra tidak ditemukan.");
    }

    if (existing.status !== "proses") {
      throw new PartnerSettlementError(
        409,
        `Settlement ${existing.nomorBatch} sudah berstatus '${existing.status}' dan tidak dapat diproses ulang.`
      );
    }

    const totalNominal = assertPositiveSafeInt(
      Math.round(Number(existing.totalNominal)),
      "Nominal settlement tersimpan"
    );
    const biayaTransfer = assertNonNegativeSafeInt(
      Math.round(Number(existing.biayaTransfer ?? 0)),
      "Biaya transfer tersimpan"
    );
    const nominalDiterima = totalNominal - biayaTransfer;

    if (input.action === "reject") {
      const rejectNote = String(input.catatan || "Ditolak oleh superadmin platform (simulasi)").trim();
      const transition = await tx.tenantPayout.updateMany({
        where: { id: payoutId, status: "proses" },
        data: {
          status: "ditolak",
          catatan: rejectNote,
          updatedAt: new Date(),
        },
      });
      if (transition.count !== 1) {
        throw new PartnerSettlementError(
          409,
          `Settlement ${existing.nomorBatch} sudah diproses oleh permintaan lain.`
        );
      }
      const updated = await tx.tenantPayout.findUnique({
        where: { id: payoutId },
        include: {
          tenant: { select: { id: true, slug: true, namaMitra: true } },
        },
      });

      await logAudit(
        "update",
        "TenantPayout",
        payoutId,
        { status: "proses", totalNominal },
        { status: "ditolak", catatan: rejectNote, actorUserId: actor.userId },
        { tx: tx as unknown as Prisma.TransactionClient, tenantId: existing.tenantId, actorId: actor.userId }
      );

      const updatedEscrow = await computePartnerEscrowSummary(tx, existing.tenantId);
      return { payout: updated, ledger: null, escrow: updatedEscrow };
    }

    const escrow = await computePartnerEscrowSummary(tx, existing.tenantId);
    if (totalNominal > escrow.disbursableEscrow) {
      throw new PartnerSettlementError(
        409,
        `Saldo escrow yang dapat dicairkan (Rp ${escrow.disbursableEscrow.toLocaleString("id-ID")}) tidak mencukupi nominal payout (Rp ${totalNominal.toLocaleString("id-ID")}).`
      );
    }

    // Catat debit pencairan ke TenantLedger (tanpa panggilan bank/gateway eksternal apa pun)
    const lastLedger = await tx.tenantLedger.findFirst({
      where: { tenantId: existing.tenantId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { saldoSetelah: true },
    });
    const prevSaldo = Math.round(Number(lastLedger?.saldoSetelah ?? 0));
    const saldoSetelah = prevSaldo - totalNominal;

    const buktiTransfer = String(
      input.buktiTransfer || `SIMULASI-DISBURSE-${existing.nomorBatch}`
    ).trim();
    const approveNote = String(
      input.catatan || `Simulasi disbursement disetujui oleh superadmin (${buktiTransfer})`
    ).trim();

    const ledger = await tx.tenantLedger.create({
      data: {
        tenantId: existing.tenantId,
        pembayaranId: null,
        tipe: "DEBIT_PAYOUT",
        sumberAkuisisi: null,
        komisiPersen: null,
        nominalGross: totalNominal,
        feeGateway: biayaTransfer,
        feePlatform: 0,
        nominalNet: -totalNominal,
        saldoSetelah,
        keterangan: `Simulasi disbursement ${existing.nomorBatch} ke ${existing.bankTujuan} (${existing.rekeningTujuan}) — Netto Rp ${nominalDiterima.toLocaleString("id-ID")}`,
      },
    });

    const transition = await tx.tenantPayout.updateMany({
      where: { id: payoutId, status: "proses" },
      data: {
        status: "berhasil",
        nominalDiterima,
        buktiTransfer,
        catatan: approveNote,
        updatedAt: new Date(),
      },
    });
    if (transition.count !== 1) {
      throw new PartnerSettlementError(
        409,
        `Settlement ${existing.nomorBatch} sudah diproses oleh permintaan lain.`
      );
    }

    const updated = await tx.tenantPayout.findUnique({
      where: { id: payoutId },
      include: {
        tenant: { select: { id: true, slug: true, namaMitra: true } },
      },
    });

    await logAudit(
      "update",
      "TenantPayout",
      payoutId,
      { status: "proses", totalNominal },
      {
        status: "berhasil",
        nominalDiterima,
        buktiTransfer,
        ledgerId: ledger.id,
        mode: "SIMULASI",
        actorUserId: actor.userId,
      },
      { tx: tx as unknown as Prisma.TransactionClient, tenantId: existing.tenantId, actorId: actor.userId }
    );

    const updatedEscrow = await computePartnerEscrowSummary(tx, existing.tenantId);
    return { payout: updated, ledger, escrow: updatedEscrow };
  };

  return db.$transaction ? db.$transaction(runTx) : runTx(db);
}
