import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import type { TenantRequestContext } from "../src/lib/tenant/types";

/**
 * SEC-07 / D3.2: gunakan wrapper otorisasi asli; hanya context service dan
 * transaksi DB di-mock. Target core harus eksplisit SEBELUM membaca pelanggan.
 * Bukti role+RLS nyata ada di p0-rls-runtime.integration.test.ts.
 */
const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  tenant: vi.fn(),
  authorized: vi.fn(),
  audit: vi.fn(),
  runtime: {},
  core: {},
  tx: {
    pelanggan: { findFirst: vi.fn(), update: vi.fn() },
    pembayaran: { updateMany: vi.fn() },
    tagihan: { updateMany: vi.fn() },
    jadwal: { updateMany: vi.fn() },
  },
}));
vi.mock("../src/lib/prisma", () => ({ prisma: {} }));
vi.mock("../src/lib/db/clients", () => ({
  corePrisma: mocks.core,
  runtimePrisma: mocks.runtime,
}));
vi.mock("../src/lib/tenant/context-service", () => ({
  requireTenantContext: mocks.context,
  resolveTenantByIdWithDbFallback: mocks.tenant,
}));
vi.mock("../src/lib/tenant/rls-client", () => ({ withAuthorizedTenant: mocks.authorized }));
vi.mock("../src/lib/audit", () => ({ logAudit: mocks.audit }));
vi.mock("../src/lib/wa", () => ({
  kirimNotifikasi: vi.fn(),
  templatePendaftaranDisetujui: vi.fn(),
}));

const { GET, DELETE } = await import("../src/app/api/pelanggan/[id]/route");

function context(isCore = true): TenantRequestContext {
  return {
    tenantId: isCore ? "tenant-core-o2w" : "tenant-a",
    tenantSlug: isCore ? "core" : "a",
    tenant: { id: isCore ? "tenant-core-o2w" : "tenant-a" } as TenantRequestContext["tenant"],
    isCore,
    isPilot: false,
    isDedicatedDb: false,
    role: "superadmin",
    estateScope: "tenant_all",
    estateId: null,
    user: { id: 1, nama: "Super", email: "s-at-test-synthetic", role: "superadmin", tenantId: "tenant-a" },
  };
}
const params = (id = "5") => ({ params: Promise.resolve({ id }) });
const req = (query = "") => new Request(`https://core.test/api/pelanggan/5${query}`);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.context.mockResolvedValue({ success: true, context: context() });
  mocks.tenant.mockResolvedValue({ id: "tenant-a", slug: "a" });
  mocks.authorized.mockImplementation(async (_scope, work) => work(mocks.tx));
  mocks.tx.pelanggan.findFirst.mockResolvedValue({ id: 5, nama: "Warga A", fotoRumah: "uploads/a.jpg", pembayaran: [{ id: 7, buktiBayar: "/uploads/private.jpg" }] });
  mocks.tx.tagihan.updateMany.mockResolvedValue({ count: 2 });
});

describe("SEC-07: tenant eksplisit sebelum membaca data pelanggan", () => {
  it.each([GET, DELETE])("core tanpa target ditolak meski sesi memiliki tenant", async (handler) => {
    expect((await handler(req(), params())).status).toBe(403);
    expect(mocks.tx.pelanggan.findFirst).not.toHaveBeenCalled();
    expect(mocks.authorized).not.toHaveBeenCalled();
  });

  it("core dengan target sah memakai client core dan tenant target", async () => {
    const res = await GET(req("?tenantId=tenant-a"), params());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.fotoRumah).toBe("/api/pelanggan/5/foto");
    expect(body.pembayaran[0].buktiBayar).toBe("/api/pembayaran/7/bukti");
    expect(JSON.stringify(body)).not.toContain("/uploads/");
    expect(mocks.authorized).toHaveBeenCalledWith({ tenantId: "tenant-a" }, expect.any(Function), mocks.core);
    expect(mocks.tx.pelanggan.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 5, tenantId: "tenant-a", deletedAt: null },
    }));
  });

  it("target tidak dikenal ditolak tanpa query bisnis", async () => {
    mocks.tenant.mockResolvedValue(null);
    expect((await GET(req("?tenantId=missing"), params())).status).toBe(404);
    expect(mocks.tx.pelanggan.findFirst).not.toHaveBeenCalled();
  });

  it("portal tenant memakai client runtime dan mengabaikan target klien", async () => {
    mocks.context.mockResolvedValue({ success: true, context: context(false) });
    expect((await GET(req("?tenantId=tenant-b"), params())).status).toBe(200);
    expect(mocks.authorized).toHaveBeenCalledWith({ tenantId: "tenant-a", estateId: null, actorId: 1, actorRole: 'superadmin', customerId: undefined }, expect.any(Function), mocks.runtime);
  });

  it.each([GET, DELETE])("baris tersembunyi (tenant lain/legacy/deleted) menghasilkan 404", async (handler) => {
    mocks.tx.pelanggan.findFirst.mockResolvedValue(null);
    expect((await handler(req("?tenantId=tenant-a"), params())).status).toBe(404);
    expect(mocks.tx.pelanggan.update).not.toHaveBeenCalled();
  });

  it.each([401, 403])("penolakan otorisasi %s tidak menyentuh query bisnis", async (status) => {
    mocks.context.mockResolvedValue({ success: false, response: NextResponse.json({ error: "Denied" }, { status }) });
    expect((await DELETE(req(), params())).status).toBe(status);
    expect(mocks.tx.pelanggan.findFirst).not.toHaveBeenCalled();
    expect(mocks.authorized).not.toHaveBeenCalled();
  });

  it("DELETE memakai minimum admin dan mempertahankan invoice lunas", async () => {
    const res = await DELETE(req("?tenantId=tenant-a"), params());
    expect(res.status).toBe(200);
    expect((await res.json()).canceledBillsCount).toBe(2);
    expect(mocks.context).toHaveBeenCalledWith(expect.any(Request), "admin");
    expect(mocks.tx.pelanggan.update).toHaveBeenCalledWith({
      where: { id: 5 }, data: { status: "nonaktif", deletedAt: expect.any(Date) },
    });
    expect(mocks.tx.tagihan.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { pelangganId: 5, tenantId: "tenant-a", deletedAt: null, status: { in: ["belum_bayar", "tunggakan"] } },
    }));
    expect(mocks.tx.pembayaran.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { pelangganId: 5, tenantId: "tenant-a", status: "pending", tagihan: { status: { in: ["belum_bayar", "tunggakan"] } } },
    }));
    expect(mocks.tx.jadwal.updateMany).toHaveBeenCalledWith({
      where: { pelangganId: 5, tenantId: "tenant-a" }, data: { aktif: false },
    });
    expect(mocks.audit).toHaveBeenCalledWith("delete", "Pelanggan", 5,
      expect.any(Object), { canceledBillsCount: 2 }, { tx: mocks.tx, tenantId: "tenant-a" });
  });

  it.each(["5x", "0", "-1", "9007199254740992"])("ID %s ditolak sebelum transaksi", async (id) => {
    expect((await DELETE(req(), params(id))).status).toBe(400);
    expect((await GET(req(), params(id))).status).toBe(400);
    expect(mocks.authorized).not.toHaveBeenCalled();
  });
});
