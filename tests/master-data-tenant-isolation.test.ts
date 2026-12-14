import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regresi SEC-19 — isolasi tenant pada route master data.
 *
 * Sebelum perbaikan, route berikut terdaftar di `API_ROLE_MAP` (butuh level
 * role tertentu) tetapi handler-nya tidak memanggil `getSession` maupun
 * `requireTenantContext`. Akibatnya:
 *  - otorisasi hanya bergantung pada level role global di proxy, dan
 *  - query tidak di-scope tenant, sehingga admin tenant A dapat membaca,
 *    mengubah, atau menghapus baris tenant B hanya dengan menebak ID (IDOR).
 *
 * Test ini mengunci tiga hal:
 *  1. setiap handler menolak request tanpa konteks tenant (fail-closed),
 *  2. `tenantId` untuk mutasi berasal dari konteks server, bukan body,
 *  3. baris milik tenant lain ditolak (403) dan tidak pernah disentuh.
 */

const mockPrisma = vi.hoisted(() => ({
  kategoriTarif: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  paket: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  jadwal: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), delete: vi.fn() },
  kendaraan: { findUnique: vi.fn(), update: vi.fn() },
  pengeluaran: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
  pengumuman: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
  titikTransit: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  wilayah: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), count: vi.fn() },
  kelurahan: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  zona: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), count: vi.fn() },
  petugas: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), count: vi.fn() },
  pelanggan: { findUnique: vi.fn(), count: vi.fn() },
  rute: { findUnique: vi.fn(), updateMany: vi.fn() },
  user: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  tenantMembership: { upsert: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
  tenant: { findMany: vi.fn(), findUnique: vi.fn() },
  zonaPetugas: { deleteMany: vi.fn(), createMany: vi.fn() },
  pengangkutan: { updateMany: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma)),
}));

vi.mock("../src/lib/prisma", () => ({ prisma: mockPrisma }));

// D3.1: administrasi user dipindahkan ke `src/lib/server/user-admin.ts` yang
// memakai client `wastepay_admin`. Test mengarahkan client itu ke mock yang sama
// agar asersi query (where tenantId, dsb.) tetap valid.
vi.mock("@/lib/db/clients", () => ({
  identityPrisma: mockPrisma,
  identityAdminPrisma: mockPrisma,
  runtimePrisma: mockPrisma,
  corePrisma: mockPrisma,
  workerPrisma: mockPrisma,
  getIdentityPrisma: () => mockPrisma,
  getIdentityAdminPrisma: () => mockPrisma,
  getRuntimePrisma: () => mockPrisma,
  getCorePrisma: () => mockPrisma,
  getWorkerPrisma: () => mockPrisma,
}));

vi.mock("../src/lib/auth", () => ({
  hashPassword: vi.fn().mockResolvedValue("hashed"),
  getSession: vi.fn(),
}));

const mockLogAudit = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("../src/lib/audit", () => ({ logAudit: mockLogAudit }));

const mockRequireTenantContext = vi.fn();
vi.mock("@/lib/tenant", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/tenant")>("../src/lib/tenant");
  return {
    ...actual,
    requireTenantContext: (...args: unknown[]) => mockRequireTenantContext(...args),
  };
});

const okCtx = (role: "petugas" | "kasir" | "admin" = "admin", tenantId = "tenant-a") => ({
  success: true as const,
  context: {
    tenantId,
    tenantSlug: "mitra-a",
    isCore: false,
    isPilot: false,
    isDedicatedDb: false,
    role,
    estateScope: role === "admin" ? ("tenant_all" as const) : ("deny" as const),
    estateId: null,
    user: { id: 7, nama: "Admin A", role, email: "admin-at-test-synthetic", tenantId },
  },
});

const denyCtx = (status = 403) => ({
  success: false as const,
  status,
  error: "Forbidden: Tenant Mismatch",
  response: new Response(JSON.stringify({ error: "Forbidden" }), { status }),
});

const jsonReq = (url: string, method: string, body?: unknown) =>
  new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  mockRequireTenantContext.mockResolvedValue(okCtx());
});

// ---------------------------------------------------------------------------
// Kategori tarif
// ---------------------------------------------------------------------------
describe("SEC-19 /api/kategori-tarif", () => {
  it("GET menolak request tanpa konteks tenant", async () => {
    mockRequireTenantContext.mockResolvedValueOnce(denyCtx(403));
    const { GET } = await import("../src/app/api/kategori-tarif/route");

    const res = await GET(new Request("https://mitra-a.test/api/kategori-tarif"));
    expect(res.status).toBe(403);
    expect(mockPrisma.kategoriTarif.findMany).not.toHaveBeenCalled();
  });

  it("GET memfilter tarif berdasarkan tenant aktif", async () => {
    mockPrisma.kategoriTarif.findMany.mockResolvedValueOnce([]);
    const { GET } = await import("../src/app/api/kategori-tarif/route");

    const res = await GET(new Request("https://mitra-a.test/api/kategori-tarif"));
    expect(res.status).toBe(200);
    expect(mockPrisma.kategoriTarif.findMany).toHaveBeenCalledWith({
      where: { tenantId: "tenant-a" },
    });
  });

  it("POST menempelkan tenantId dari konteks, bukan dari body", async () => {
    mockPrisma.kategoriTarif.create.mockResolvedValueOnce({
      id: 1,
      tenantId: "tenant-a",
      kategori: "level_1",
      label: "Level 1",
      tarif: 40000,
    });
    const { POST } = await import("../src/app/api/kategori-tarif/route");

    const res = await POST(
      jsonReq("https://mitra-a.test/api/kategori-tarif", "POST", {
        kategori: "level_1",
        label: "Level 1",
        tarif: 40000,
        tenantId: "tenant-b",
      })
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.kategoriTarif.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenantId: "tenant-a" }),
    });
  });

  it("PUT menolak baris milik tenant lain dan tidak memanggil update", async () => {
    mockPrisma.kategoriTarif.findUnique.mockResolvedValueOnce({
      id: 9,
      tenantId: "tenant-b",
      kategori: "level_1",
      tarif: 1000,
    });
    const { PUT } = await import("../src/app/api/kategori-tarif/[id]/route");

    const res = await PUT(
      jsonReq("https://mitra-a.test/api/kategori-tarif/9", "PUT", { tarif: 1 }),
      params("9")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.kategoriTarif.update).not.toHaveBeenCalled();
  });

  it("DELETE menolak baris milik tenant lain", async () => {
    mockPrisma.kategoriTarif.findUnique.mockResolvedValueOnce({
      id: 9,
      tenantId: "tenant-b",
      kategori: "level_1",
      tarif: 1000,
    });
    const { DELETE } = await import("../src/app/api/kategori-tarif/[id]/route");

    const res = await DELETE(
      jsonReq("https://mitra-a.test/api/kategori-tarif/9", "DELETE"),
      params("9")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.kategoriTarif.delete).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Paket
// ---------------------------------------------------------------------------
describe("SEC-19 /api/paket", () => {
  it("GET memfilter paket berdasarkan tenant aktif", async () => {
    mockPrisma.paket.findMany.mockResolvedValueOnce([]);
    const { GET } = await import("../src/app/api/paket/route");

    const res = await GET(new Request("https://mitra-a.test/api/paket"));
    expect(res.status).toBe(200);
    expect(mockPrisma.paket.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "tenant-a" } })
    );
  });

  it("PUT menolak paket tenant lain", async () => {
    mockPrisma.paket.findUnique.mockResolvedValueOnce({ id: 5, tenantId: "tenant-b", nama: "Paket B" });
    const { PUT } = await import("../src/app/api/paket/[id]/route");

    const res = await PUT(
      jsonReq("https://mitra-a.test/api/paket/5", "PUT", { nama: "Diambil alih" }),
      params("5")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.paket.update).not.toHaveBeenCalled();
  });

  it("POST seed tidak menyentuh paket tenant lain", async () => {
    mockPrisma.paket.findFirst.mockResolvedValue({ id: 1, tenantId: "tenant-a", nama: "Paket A (2x/minggu)" });
    const { POST } = await import("../src/app/api/paket/seed/route");

    const res = await POST(new Request("https://mitra-a.test/api/paket/seed", { method: "POST" }));
    expect(res.status).toBe(200);
    expect(mockPrisma.paket.findFirst).toHaveBeenCalledWith({
      where: { tenantId: "tenant-a", nama: expect.any(String) },
    });
    expect(mockPrisma.paket.create).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Jadwal — PII pelanggan
// ---------------------------------------------------------------------------
describe("SEC-19 /api/jadwal", () => {
  it("GET meng-scope tenant dan menyembunyikan noTelepon untuk petugas", async () => {
    mockPrisma.jadwal.findMany.mockResolvedValueOnce([]);
    mockRequireTenantContext.mockResolvedValueOnce(okCtx("petugas"));
    const { GET } = await import("../src/app/api/jadwal/route");

    const res = await GET(new Request("https://mitra-a.test/api/jadwal"));
    expect(res.status).toBe(200);

    const args = mockPrisma.jadwal.findMany.mock.calls.at(-1)?.[0] as {
      where: Record<string, unknown>;
      include: { pelanggan: { select: Record<string, unknown> } };
    };
    expect(args.where.tenantId).toBe("tenant-a");
    expect(args.include.pelanggan.select).not.toHaveProperty("noTelepon");
  });

  it("GET menyertakan noTelepon untuk kasir", async () => {
    mockPrisma.jadwal.findMany.mockResolvedValueOnce([]);
    mockRequireTenantContext.mockResolvedValueOnce(okCtx("kasir"));
    const { GET } = await import("../src/app/api/jadwal/route");

    await GET(new Request("https://mitra-a.test/api/jadwal"));
    const args = mockPrisma.jadwal.findMany.mock.calls.at(-1)?.[0] as {
      include: { pelanggan: { select: Record<string, unknown> } };
    };
    expect(args.include.pelanggan.select).toHaveProperty("noTelepon");
  });

  it("POST menolak pelanggan tenant lain", async () => {
    mockPrisma.pelanggan.findUnique.mockResolvedValueOnce({ id: 11, tenantId: "tenant-b" });
    mockPrisma.rute.findUnique.mockResolvedValueOnce({ id: 3, tenantId: "tenant-a" });
    const { POST } = await import("../src/app/api/jadwal/route");

    const res = await POST(
      jsonReq("https://mitra-a.test/api/jadwal", "POST", {
        hari: "senin",
        pelangganId: 11,
        ruteId: 3,
      })
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.jadwal.upsert).not.toHaveBeenCalled();
  });

  it("PUT menolak jadwal tenant lain", async () => {
    mockPrisma.jadwal.findUnique.mockResolvedValueOnce({ id: 21, tenantId: "tenant-b" });
    const { PUT } = await import("../src/app/api/jadwal/[id]/route");

    const res = await PUT(
      jsonReq("https://mitra-a.test/api/jadwal/21", "PUT", { jam: "07:00" }),
      params("21")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.jadwal.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Mutasi master data lain
// ---------------------------------------------------------------------------
describe("SEC-19 mutasi master data", () => {
  it("kendaraan: PUT menolak armada tenant lain", async () => {
    mockPrisma.kendaraan.findUnique.mockResolvedValueOnce({ id: 3, tenantId: "tenant-b", nama: "Truk B" });
    const { PUT } = await import("../src/app/api/kendaraan/[id]/route");

    const res = await PUT(
      jsonReq("https://mitra-a.test/api/kendaraan/3", "PUT", { nama: "Diambil alih" }),
      params("3")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.kendaraan.update).not.toHaveBeenCalled();
  });

  it("pengeluaran: DELETE menolak catatan finansial tenant lain", async () => {
    mockPrisma.pengeluaran.findUnique.mockResolvedValueOnce({ id: 4, tenantId: "tenant-b", jumlah: 500000 });
    const { DELETE } = await import("../src/app/api/pengeluaran/[id]/route");

    const res = await DELETE(
      jsonReq("https://mitra-a.test/api/pengeluaran/4", "DELETE"),
      params("4")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.pengeluaran.delete).not.toHaveBeenCalled();
  });

  it("pengumuman: PUT menolak pengumuman tenant lain", async () => {
    mockPrisma.pengumuman.findUnique.mockResolvedValueOnce({ id: 6, tenantId: "tenant-b", judul: "Milik B" });
    const { PUT } = await import("../src/app/api/pengumuman/[id]/route");

    const res = await PUT(
      jsonReq("https://mitra-a.test/api/pengumuman/6", "PUT", { judul: "Diambil alih" }),
      params("6")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.pengumuman.update).not.toHaveBeenCalled();
  });

  it("transit: GET memakai tenant konteks dan POST menstempel tenantId konteks", async () => {
    mockPrisma.titikTransit.findMany.mockResolvedValueOnce([]);
    mockPrisma.titikTransit.create.mockResolvedValueOnce({ id: 12, tenantId: "tenant-a", nama: "Lapak A" });
    const { GET, POST } = await import("../src/app/api/transit/route");

    await GET(new Request("https://mitra-a.test/api/transit"));
    expect(mockPrisma.titikTransit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "tenant-a" } })
    );

    const res = await POST(
      jsonReq("https://mitra-a.test/api/transit", "POST", {
        nama: "Lapak A",
        latitude: -6.4,
        longitude: 106.8,
        tenantId: "tenant-b",
      })
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.titikTransit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenantId: "tenant-a" }),
    });
  });

  it("transit: PUT menolak titik transit tenant lain", async () => {
    mockPrisma.titikTransit.findUnique.mockResolvedValueOnce({ id: 12, tenantId: "tenant-b", nama: "Lapak B" });
    const { PUT } = await import("../src/app/api/transit/[id]/route");

    const res = await PUT(
      jsonReq("https://mitra-a.test/api/transit/12", "PUT", { nama: "Diambil alih" }),
      params("12")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.titikTransit.update).not.toHaveBeenCalled();
  });

  it("wilayah: GET meng-scope tenant", async () => {
    mockPrisma.wilayah.findMany.mockResolvedValueOnce([]);
    const { GET } = await import("../src/app/api/wilayah/route");

    const res = await GET(new Request("https://mitra-a.test/api/wilayah"));
    expect(res.status).toBe(200);
    expect(mockPrisma.wilayah.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "tenant-a" } })
    );
  });

  it("wilayah: DELETE menolak wilayah tenant lain", async () => {
    mockPrisma.wilayah.findUnique.mockResolvedValueOnce({ id: 8, tenantId: "tenant-b", nama: "Blok B" });
    const { DELETE } = await import("../src/app/api/wilayah/[id]/route");

    const res = await DELETE(
      jsonReq("https://mitra-a.test/api/wilayah/8", "DELETE"),
      params("8")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.wilayah.delete).not.toHaveBeenCalled();
  });

  it("zona: GET menolak tanpa konteks tenant", async () => {
    mockRequireTenantContext.mockResolvedValueOnce(denyCtx(403));
    const { GET } = await import("../src/app/api/zona/[id]/route");

    const res = await GET(
      new Request("https://mitra-a.test/api/zona/2"),
      params("2")
    );
    expect(res.status).toBe(403);
  });

  it("petugas: GET menyembunyikan kontak untuk peran petugas", async () => {
    mockPrisma.petugas.findFirst.mockResolvedValueOnce({
      id: 5,
      tenantId: "tenant-a",
      nama: "Petugas A",
      noTelepon: "0000000001",
      email: "p-at-test-synthetic",
    });
    mockRequireTenantContext.mockResolvedValueOnce(okCtx("petugas"));
    const { GET } = await import("../src/app/api/petugas/[id]/route");

    const res = await GET(new Request("https://mitra-a.test/api/petugas/5"), params("5"));
    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.noTelepon).toBeNull();
    expect(json.email).toBeNull();
    expect(mockPrisma.petugas.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 5, tenantId: "tenant-a" } })
    );
  });

  it("petugas: PUT menolak petugas tenant lain", async () => {
    mockPrisma.petugas.findUnique.mockResolvedValueOnce({ id: 5, tenantId: "tenant-b", nama: "Petugas B" });
    const { PUT } = await import("../src/app/api/petugas/[id]/route");

    const res = await PUT(
      jsonReq("https://mitra-a.test/api/petugas/5", "PUT", { nama: "Diambil alih" }),
      params("5")
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.petugas.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// SEC-18 — users/route.ts
// ---------------------------------------------------------------------------
describe("SEC-18 /api/users otorisasi dari membership", () => {
  it("GET menolak request tanpa membership aktif", async () => {
    mockRequireTenantContext.mockResolvedValueOnce(denyCtx(403));
    const { GET } = await import("../src/app/api/users/route");

    const res = await GET(new Request("https://mitra-a.test/api/users"));
    expect(res.status).toBe(403);
    expect(mockPrisma.user.findMany).not.toHaveBeenCalled();
  });

  it("GET memakai tenant dari konteks, bukan fallback tenant pilot", async () => {
    mockPrisma.user.findMany.mockResolvedValueOnce([]);
    const { GET } = await import("../src/app/api/users/route");

    const res = await GET(new Request("https://mitra-a.test/api/users"));
    expect(res.status).toBe(200);
    const args = mockPrisma.user.findMany.mock.calls.at(-1)?.[0] as {
      where: { tenantId?: string };
    };
    expect(args.where.tenantId).toBe("tenant-a");
    expect(args.where.tenantId).not.toBe("tenant-pilot-upsheru");
  });

  it("POST mengunci tenantId user baru ke konteks, bukan body", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(null);
    mockPrisma.user.create.mockResolvedValueOnce({ id: 30, tenantId: "tenant-a", role: "kasir" });
    const { POST } = await import("../src/app/api/users/route");

    const res = await POST(
      jsonReq("https://mitra-a.test/api/users", "POST", {
        email: "baru-at-test-synthetic",
        password: "rahasia-uji-123",
        nama: "Kasir Baru",
        role: "kasir",
        tenantId: "tenant-b",
      })
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tenantId: "tenant-a" }),
      })
    );
  });

  it("POST menolak pembuatan superadmin oleh admin tenant", async () => {
    const { POST } = await import("../src/app/api/users/route");

    const res = await POST(
      jsonReq("https://mitra-a.test/api/users", "POST", {
        email: "super-at-test-synthetic",
        password: "rahasia-uji-123",
        nama: "Super",
        role: "superadmin",
      })
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.user.create).not.toHaveBeenCalled();
  });

  it("PUT menolak perubahan user tenant lain", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: 44, tenantId: "tenant-b", role: "kasir" });
    const { PUT } = await import("../src/app/api/users/route");

    const res = await PUT(
      jsonReq("https://mitra-a.test/api/users", "PUT", { id: 44, nama: "Diambil alih" })
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it("DELETE menolak penghapusan user tenant lain", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: 45, tenantId: "tenant-b", role: "kasir" });
    const { DELETE } = await import("../src/app/api/users/route");

    const res = await DELETE(
      jsonReq("https://mitra-a.test/api/users", "DELETE", { id: 45 })
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.user.delete).not.toHaveBeenCalled();
  });
});
