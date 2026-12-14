import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUT } from "../src/app/api/pembayaran/[id]/route";
import { getSession } from "../src/lib/auth";
import { NextResponse } from "next/server";

const tx = vi.hoisted(() => ({
  pembayaran: {
    findFirst: vi.fn(),
    updateMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
  },
  tagihan: {
    updateMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    findFirst: vi.fn(),
  },
  tenantLedger: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(async (fn: (value: typeof tx) => unknown) => fn(tx)),
}));

vi.mock("../src/lib/auth", () => ({ getSession: vi.fn() }));
vi.mock("../src/lib/prisma", () => ({ prisma: tx }));
vi.mock("../src/lib/audit", () => ({ logAudit: vi.fn() }));
vi.mock("../src/lib/wa", () => ({ isWaEnabled: () => false }));

vi.mock("@/lib/tenant/authorized-request", () => ({
  withTenantRequest: async (
    _req: Request,
    minRole: string,
    work: (client: typeof tx, ctx: unknown) => Promise<unknown>
  ) => {
    const session = await getSession();
    if (!session) {
      return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const levels: Record<string, number> = { superadmin: 100, admin: 50, kasir: 20, petugas: 10 };
    if ((levels[session.role] ?? 0) < (levels[minRole] ?? 0)) {
      return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
    const context = {
      tenantId: session.tenantId ?? "tenant-test",
      tenantSlug: "test",
      isCore: false,
      isPilot: false,
      user: session,
      role: session.role,
    };
    return { ok: true, data: await work(tx, context), context };
  },
}));

const invoke = () =>
  PUT(
    new Request("https://test.invalid/api/pembayaran/2", {
      method: "PUT",
      body: JSON.stringify({ status: "terverifikasi" }),
    }),
    { params: Promise.resolve({ id: "2" }) }
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSession).mockResolvedValue({
    id: 1,
    nama: "Admin",
    role: "admin",
    email: "a-synthetic",
    tenantId: "tenant-test",
  } as never);
  tx.pembayaran.findFirst.mockResolvedValue({
    id: 2,
    tagihanId: 10,
    jumlah: 50000,
    status: "pending",
    metode: "tunai",
    tenantId: "tenant-test",
    pelanggan: { kelurahanId: 1 },
  });
  tx.tagihan.updateMany.mockResolvedValue({ count: 1 });
  tx.tagihan.findUniqueOrThrow.mockResolvedValue({
    jumlah: 50000,
    denda: 0,
    tenantId: "tenant-test",
    pelanggan: { tenantId: "tenant-test", sumberAkuisisi: "MITRA", komisiRate: 5 },
  });
  tx.tagihan.findFirst.mockResolvedValue(null);
  tx.tenantLedger.findFirst.mockResolvedValue(null);
  tx.tenantLedger.create.mockResolvedValue({ id: 1 });
  tx.pembayaran.updateMany.mockResolvedValue({ count: 1 });
  tx.pembayaran.findUniqueOrThrow.mockResolvedValue({ id: 2, status: "terverifikasi" });
});

describe("independent payment approval security", () => {
  it("rejects unauthenticated request", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect((await invoke()).status).toBe(401);
    expect(tx.pembayaran.findFirst).not.toHaveBeenCalled();
  });

  it.each(["petugas", "kasir"])("rejects approval by %s", async (role) => {
    vi.mocked(getSession).mockResolvedValue({
      id: 1,
      nama: "Collector",
      role,
      email: "a-synthetic",
      tenantId: "tenant-test",
    } as never);
    expect((await invoke()).status).toBe(403);
    expect(tx.pembayaran.findFirst).not.toHaveBeenCalled();
  });

  it("claims unpaid invoice atomically before verifying payment", async () => {
    expect((await invoke()).status).toBe(200);
    expect(tx.tagihan.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 10,
          status: { in: ["belum_bayar", "tunggakan"] },
          deletedAt: null,
        }),
      })
    );
    expect(tx.pembayaran.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 2, status: "pending" },
        data: expect.objectContaining({ verifiedById: 1 }),
      })
    );
  });

  it("rejects already-paid, cancelled or deleted invoice without verifying second payment", async () => {
    tx.tagihan.updateMany.mockResolvedValue({ count: 0 });
    expect((await invoke()).status).toBe(409);
    expect(tx.pembayaran.updateMany).not.toHaveBeenCalled();
  });

  it("rejects approval when another request already processed payment", async () => {
    tx.pembayaran.updateMany.mockResolvedValue({ count: 0 });
    expect((await invoke()).status).toBe(409);
  });

  it("rejects insufficient amount against current invoice", async () => {
    tx.tagihan.findUniqueOrThrow.mockResolvedValue({ jumlah: 75000, denda: 0 });
    expect((await invoke()).status).toBe(409);
    expect(tx.pembayaran.updateMany).not.toHaveBeenCalled();
  });
});
