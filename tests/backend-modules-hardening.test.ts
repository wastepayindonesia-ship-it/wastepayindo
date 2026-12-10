import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSession, getSession } from "../src/lib/auth";
import { proxy } from "../src/proxy";
import { prisma } from "../src/lib/prisma";

vi.mock("../src/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/auth")>();
  return {
    ...actual,
    getSession: vi.fn(),
  };
});

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    tenantDomain: { findUnique: vi.fn() },
    tenantMembership: { findUnique: vi.fn() },
    tenant: { findFirst: vi.fn(), findUnique: vi.fn() },
    pelanggan: { updateMany: vi.fn() },
    petugas: { findUnique: vi.fn() },
    klaimPetugas: { findUnique: vi.fn(), create: vi.fn() },
  },
}));

vi.mock("../src/lib/audit", () => ({
  logAudit: vi.fn().mockResolvedValue(true),
}));

const adminUser = {
  id: 10,
  nama: "Admin Mitra",
  email: "admin@upsheru.test",
  role: "admin",
  tenantId: "tenant-pilot-upsheru",
  tokenVersion: 1,
  aktif: true,
};

const kasirUser = {
  id: 11,
  nama: "Kasir Mitra",
  email: "kasir@upsheru.test",
  role: "kasir",
  tenantId: "tenant-pilot-upsheru",
  tokenVersion: 1,
  aktif: true,
};

const petugasUser = {
  id: 12,
  nama: "Petugas Mitra",
  email: "petugas@upsheru.test",
  role: "petugas",
  tenantId: "tenant-pilot-upsheru",
  tokenVersion: 1,
  aktif: true,
};

const superUser = {
  id: 1,
  nama: "Super Admin",
  email: "root@o2whero.com",
  role: "superadmin",
  tenantId: "tenant-core-o2w",
  tokenVersion: 1,
  aktif: true,
};

function makeReq(path: string, host: string, token?: string, method = "GET", body?: unknown) {
  return new NextRequest(`https://${host}${path}`, {
    method,
    headers: {
      host,
      origin: `https://${host}`,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Backend modules RBAC, payload compatibility & tenant isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("permits valid operational endpoints in proxy API_ROLE_MAP while preserving cross-tenant isolation", async () => {
    const adminToken = await createSession(adminUser);
    const kasirToken = await createSession(kasirUser);
    const petugasToken = await createSession(petugasUser);
    const superToken = await createSession(superUser);

    vi.mocked(prisma.user.findUnique).mockResolvedValue(kasirUser as never);
    expect((await proxy(makeReq("/api/pelanggan/cek-wa", "upsheru.com", kasirToken, "POST"))).status).not.toBe(403);
    expect((await proxy(makeReq("/api/pelanggan/import", "upsheru.com", kasirToken, "POST"))).status).toBe(403);

    vi.mocked(prisma.user.findUnique).mockResolvedValue(petugasUser as never);
    expect((await proxy(makeReq("/api/pelanggan/cek-wa", "upsheru.com", petugasToken, "POST"))).status).toBe(403);

    vi.mocked(prisma.user.findUnique).mockResolvedValue(adminUser as never);
    expect((await proxy(makeReq("/api/pelanggan/import", "upsheru.com", adminToken, "POST"))).status).not.toBe(403);
    expect((await proxy(makeReq("/api/core/tenants/current/settings", "upsheru.com", adminToken, "GET"))).status).not.toBe(403);
    expect((await proxy(makeReq("/api/core/tenants/current/settings", "upsheru.com", adminToken, "PUT"))).status).not.toBe(403);
    expect((await proxy(makeReq("/api/core/tenants/current/check-wa-device", "upsheru.com", adminToken, "POST"))).status).not.toBe(403);
    // Admin must still be blocked from accessing another tenant's ID directly
    expect((await proxy(makeReq("/api/core/tenants/tenant-other/settings", "upsheru.com", adminToken, "GET"))).status).toBe(403);
    expect((await proxy(makeReq("/api/core/tenants/tenant-other/settings", "upsheru.com", adminToken, "PUT"))).status).toBe(403);

    vi.mocked(prisma.user.findUnique).mockResolvedValue(superUser as never);
    expect((await proxy(makeReq("/api/core/tenants/tenant-other/settings", "o2whero.com", superToken, "PUT"))).status).not.toBe(403);
    expect((await proxy(makeReq("/api/core/tenants/tenant-other/check-wa-device", "o2whero.com", superToken, "POST"))).status).not.toBe(403);
  });

  it("blocks tenant admin IDOR on /api/core/tenants/[id]/settings and check-wa-device", async () => {
    vi.mocked(getSession).mockResolvedValue(adminUser as never);
    vi.mocked(prisma.tenant.findFirst).mockResolvedValue({
      id: "tenant-other-mitra",
      slug: "other-mitra",
      namaMitra: "Other Mitra",
    } as never);

    const { GET: settingsGet, PUT: settingsPut } = await import("../src/app/api/core/tenants/[id]/settings/route");
    const { POST: checkWaPost } = await import("../src/app/api/core/tenants/[id]/check-wa-device/route");

    const resGet = await settingsGet(makeReq("/api/core/tenants/tenant-other-mitra/settings", "upsheru.com"), {
      params: Promise.resolve({ id: "tenant-other-mitra" }),
    });
    expect(resGet.status).toBe(403);

    const resPut = await settingsPut(
      makeReq("/api/core/tenants/tenant-other-mitra/settings", "upsheru.com", undefined, "PUT", { waConfig: {} }),
      { params: Promise.resolve({ id: "tenant-other-mitra" }) }
    );
    expect(resPut.status).toBe(403);

    const resWa = await checkWaPost(
      makeReq("/api/core/tenants/tenant-other-mitra/check-wa-device", "upsheru.com", undefined, "POST", { deviceIndex: 1 }),
      { params: Promise.resolve({ id: "tenant-other-mitra" }) }
    );
    expect(resWa.status).toBe(403);
  });

  it("scopes /api/pelanggan/bulk by tenant and supports both status payload formats", async () => {
    vi.mocked(getSession).mockResolvedValue(adminUser as never);
    vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue({
      id: 1,
      userId: adminUser.id,
      tenantId: adminUser.tenantId,
      role: "admin",
      aktif: true,
    } as never);
    vi.mocked(prisma.pelanggan.updateMany).mockResolvedValue({ count: 2 } as never);

    const { POST: bulkPost } = await import("../src/app/api/pelanggan/bulk/route");
    const res = await bulkPost(
      makeReq("/api/pelanggan/bulk", "upsheru.com", undefined, "POST", {
        ids: [1, 2],
        action: "update_status",
        status: "aktif",
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.affected).toBe(2);
    expect(json.count).toBe(2);
    expect(prisma.pelanggan.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: [1, 2] },
          deletedAt: null,
        }),
        data: { status: "aktif" },
      })
    );
  });

  it("validates nominal and enforces tenant ownership on /api/klaim", async () => {
    vi.mocked(getSession).mockResolvedValue(petugasUser as never);
    vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue({
      id: 2,
      userId: petugasUser.id,
      tenantId: petugasUser.tenantId,
      role: "petugas",
      aktif: true,
    } as never);
    vi.mocked(prisma.petugas.findUnique).mockResolvedValue({
      id: 5,
      tenantId: petugasUser.tenantId,
    } as never);

    const { POST: klaimPost, PUT: klaimPut } = await import("../src/app/api/klaim/route");
    const invalidRes = await klaimPost(
      makeReq("/api/klaim", "upsheru.com", undefined, "POST", {
        kategori: "bbm",
        nominal: -5000,
        keterangan: "Solar",
      })
    );
    expect(invalidRes.status).toBe(400);

    vi.mocked(getSession).mockResolvedValue(adminUser as never);
    vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue({
      id: 1,
      userId: adminUser.id,
      tenantId: adminUser.tenantId,
      role: "admin",
      aktif: true,
    } as never);
    vi.mocked(prisma.klaimPetugas.findUnique).mockResolvedValue({
      id: 99,
      tenantId: "tenant-other-mitra",
      status: "menunggu",
    } as never);

    const crossPut = await klaimPut(
      makeReq("/api/klaim", "upsheru.com", undefined, "PUT", {
        id: 99,
        status: "disetujui",
      })
    );
    expect(crossPut.status).toBe(403);
  });
});
