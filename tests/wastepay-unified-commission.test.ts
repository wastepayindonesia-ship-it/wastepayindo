import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  calculateFeeSplit,
  resolvePelangganAttribution,
  DEFAULT_COMMISSION_MITRA,
  DEFAULT_COMMISSION_WASTEPAY,
  DEFAULT_MONTHLY_FEE,
} from "../src/lib/commission";
import {
  DEPOK_KECAMATAN_LIST,
  MIN_MITRA_PER_KECAMATAN,
  MAX_MITRA_PER_KECAMATAN,
  computeQuotaStatus,
  allocateMitraSlotInTx,
} from "../src/lib/depok-kecamatan";
import { createSession } from "../src/lib/auth";
import { proxy } from "../src/proxy";
import { prisma } from "../src/lib/prisma";

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    pelanggan: { findFirst: vi.fn() },
    tenantDomain: { findUnique: vi.fn() },
    tenant: { findFirst: vi.fn(), findUnique: vi.fn() },
  },
}));

describe("WastePay Unified Commission Engine (Rp 0/bln · 10% WastePay / 5% Mitra)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces Rp 0/bln default and 10% vs 5% split for online & cash payments", () => {
    expect(DEFAULT_MONTHLY_FEE).toBe(0);
    expect(DEFAULT_COMMISSION_WASTEPAY).toBe(10);
    expect(DEFAULT_COMMISSION_MITRA).toBe(5);

    const wastepayOnline = calculateFeeSplit({
      tarif: 40000,
      sumberAkuisisi: "WASTEPAY",
      isOnlinePoolPayment: true,
    });
    expect(wastepayOnline.ratePersen).toBe(10);
    expect(wastepayOnline.feeWastePay).toBe(4000);
    expect(wastepayOnline.hakBersihMitra).toBe(36000);
    expect(wastepayOnline.netLedgerDelta).toBe(36000);
    expect(wastepayOnline.ledgerTipe).toBe("CREDIT_PAYMENT");

    const mitraOnline = calculateFeeSplit({
      tarif: 40000,
      sumberAkuisisi: "MITRA",
      isOnlinePoolPayment: true,
    });
    expect(mitraOnline.ratePersen).toBe(5);
    expect(mitraOnline.feeWastePay).toBe(2000);
    expect(mitraOnline.hakBersihMitra).toBe(38000);
    expect(mitraOnline.netLedgerDelta).toBe(38000);
    expect(mitraOnline.ledgerTipe).toBe("CREDIT_PAYMENT");

    const mitraCash = calculateFeeSplit({
      tarif: 40000,
      sumberAkuisisi: "MITRA",
      isOnlinePoolPayment: false,
    });
    expect(mitraCash.feeWastePay).toBe(2000);
    expect(mitraCash.hakBersihMitra).toBe(38000);
    expect(mitraCash.netLedgerDelta).toBe(-2000);
    expect(mitraCash.ledgerTipe).toBe("DEBIT_CASH_COMMISSION");

    const wastepayCash = calculateFeeSplit({
      tarif: 40000,
      sumberAkuisisi: "WASTEPAY",
      isOnlinePoolPayment: false,
    });
    expect(wastepayCash.feeWastePay).toBe(4000);
    expect(wastepayCash.netLedgerDelta).toBe(-4000);
    expect(wastepayCash.ledgerTipe).toBe("DEBIT_CASH_COMMISSION");
  });

  it("retains 10% WASTEPAY attribution when Mitra re-imports a prior WastePay customer phone", async () => {
    vi.mocked(prisma.pelanggan.findFirst).mockResolvedValueOnce({ id: 99 } as never);
    const locked = await resolvePelangganAttribution({
      requestedSource: "MITRA",
      noTelepon: "6281234567890",
      tenantId: "tenant-mitra-beji",
    });
    expect(locked.sumberAkuisisi).toBe("WASTEPAY");
    expect(locked.komisiRate).toBe(10);
    expect(locked.lockInherited).toBe(true);

    vi.mocked(prisma.pelanggan.findFirst).mockResolvedValueOnce(null);
    const own = await resolvePelangganAttribution({
      requestedSource: "MITRA",
      noTelepon: "6289999888877",
      tenantId: "tenant-mitra-beji",
    });
    expect(own.sumberAkuisisi).toBe("MITRA");
    expect(own.komisiRate).toBe(5);
    expect(own.lockInherited).toBe(false);
  });
});

describe("Depok Kecamatan Quota (Min 1 - Max 5 Mitra per Kecamatan)", () => {
  it("contains all 11 Depok kecamatans and enforces 1..5 slot states", () => {
    expect(MIN_MITRA_PER_KECAMATAN).toBe(1);
    expect(MAX_MITRA_PER_KECAMATAN).toBe(5);
    expect(DEPOK_KECAMATAN_LIST).toHaveLength(11);
    expect(DEPOK_KECAMATAN_LIST).toEqual(
      expect.arrayContaining(["Beji", "Cilodong", "Cimanggis", "Pancoran Mas", "Sukmajaya", "Tapos"])
    );
    expect(computeQuotaStatus(0)).toBe("BLANK_SPOT");
    expect(computeQuotaStatus(1)).toBe("TERBUKA");
    expect(computeQuotaStatus(4)).toBe("TERBUKA");
    expect(computeQuotaStatus(5)).toBe("PENUH");
  });

  it("allocates AKTIF below 5 slots and pushes overflow to WAITLIST atomically", async () => {
    const fakeTx = {
      kecamatanQuota: {
        upsert: vi.fn().mockResolvedValue({ id: 7, kecamatan: "Beji", maxMitra: 5 }),
      },
      $executeRaw: vi.fn().mockResolvedValue(1),
      tenantKecamatanAllocation: {
        count: vi.fn().mockResolvedValueOnce(4).mockResolvedValueOnce(5),
        upsert: vi.fn().mockResolvedValue({}),
      },
    };

    const fifth = await allocateMitraSlotInTx(fakeTx, {
      tenantId: "tenant-5",
      kecamatan: "Beji",
    });
    expect(fifth.status).toBe("AKTIF");
    expect(fifth.occupied).toBe(5);

    const sixth = await allocateMitraSlotInTx(fakeTx, {
      tenantId: "tenant-6",
      kecamatan: "Beji",
    });
    expect(sixth.status).toBe("WAITLIST");
    expect(sixth.occupied).toBe(5);
  });
});

describe("Unified WastePay Single-Host Isolation for Mitra vs Superadmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows bound Mitra admin on unified platform host for Mitra routes, while blocking platform-wide superadmin routes", async () => {
    const mitraAdmin = {
      id: 42,
      nama: "Admin Mitra Beji",
      email: "mitra.beji@wastepay.id",
      role: "admin",
      tenantId: "tenant-mitra-beji",
      tokenVersion: 1,
      aktif: true,
    };
    vi.mocked(prisma.user.findUnique).mockResolvedValue(mitraAdmin as never);
    const token = await createSession(mitraAdmin);

    const req = (path: string) =>
      new NextRequest(`https://bersihinid.vercel.app${path}`, {
        headers: {
          host: "bersihinid.vercel.app",
          "x-forwarded-host": "bersihinid.vercel.app",
          authorization: `Bearer ${token}`,
        },
      });

    // Mitra dapat mengakses dashboard dan pelanggan miliknya di host WastePay tunggal
    expect((await proxy(req("/dashboard"))).status).toBe(200);
    expect((await proxy(req("/pelanggan"))).status).toBe(200);
    expect((await proxy(req("/api/pelanggan"))).status).not.toBe(403);

    // Mitra DILARANG melihat modul platform pusat (daftar semua mitra, fee pusat, kuota)
    for (const blockedPage of ["/tenants", "/revenue", "/crm-prospek", "/platform-settings"]) {
      const res = await proxy(req(blockedPage));
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/dashboard?notice=core_scope_only");
    }
    expect((await proxy(req("/api/core/control-tower"))).status).toBe(403);
    expect((await proxy(req("/api/core/kecamatan-quota"))).status).toBe(403);
  });
});
