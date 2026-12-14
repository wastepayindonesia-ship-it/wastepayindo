import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regresi SEC-05: snapshot offline `/api/sync/master` tidak boleh membawa PII
 * dan data finansial ke perangkat petugas.
 *
 * Snapshot ini disimpan di IndexedDB perangkat lapangan. Sebelumnya field
 * `noTelepon`, `referal`, `customTarif`, `penanggungjawab`, dan `catatan`
 * selalu dikirim untuk semua peran.
 */

const mockPrisma = vi.hoisted(() => ({
  pelanggan: { findMany: vi.fn() },
  wilayah: { findMany: vi.fn() },
  zona: { findMany: vi.fn() },
  kelurahan: { findMany: vi.fn() },
  paket: { findMany: vi.fn() },
  rute: { findMany: vi.fn() },
  petugas: { findMany: vi.fn() },
  kendaraan: { findMany: vi.fn() },
  jadwal: { findMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

const mockRequireTenantContext = vi.fn();
vi.mock("@/lib/tenant", async () => {
  const isolation = await vi.importActual<typeof import("../src/lib/tenant/isolation")>(
    "../src/lib/tenant/isolation"
  );
  return {
    ...isolation,
    requireTenantContext: (...a: unknown[]) => mockRequireTenantContext(...a),
  };
});

const { GET } = await import("../src/app/api/sync/master/route");

const ctx = (role: string) => ({
  success: true as const,
  context: {
    tenantId: "tenant-a",
    tenantSlug: "mitra-a",
    isCore: false,
    isPilot: false,
    isDedicatedDb: false,
    role,
    estateScope: "deny",
    estateId: null,
    user: { id: 3, nama: "U", role, email: "u-at-a-synthetic", tenantId: "tenant-a" },
  },
  db: mockPrisma,
});

const req = () => new Request("https://mitra-a.test/api/sync/master");

function pelangganSelect() {
  return mockPrisma.pelanggan.findMany.mock.calls[0][0].select as Record<string, unknown>;
}

describe("SEC-05 sync/master: minimisasi data petugas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const model of Object.values(mockPrisma)) {
      model.findMany.mockResolvedValue([]);
    }
  });

  it("petugas tidak menerima noTelepon, referal, customTarif, penanggungjawab, catatan", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("petugas"));

    const res = await GET(req());
    expect(res.status).toBe(200);

    const select = pelangganSelect();
    expect(select.noTelepon).toBe(false);
    expect(select.referal).toBe(false);
    expect(select.customTarif).toBe(false);
    expect(select.penanggungjawab).toBe(false);
    expect(select.catatan).toBe(false);
  });

  it("petugas tetap menerima data operasional yang dibutuhkan", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("petugas"));
    await GET(req());

    const select = pelangganSelect();
    for (const field of [
      "id",
      "kodePelanggan",
      "nama",
      "alamat",
      "rtRw",
      "patokanLokasi",
      "latitude",
      "longitude",
      "status",
    ]) {
      expect(select[field], field).toBe(true);
    }
  });

  it("kasir menerima noTelepon dan data finansial", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("kasir"));
    await GET(req());

    const select = pelangganSelect();
    expect(select.noTelepon).toBe(true);
    expect(select.customTarif).toBe(true);
    expect(select.referal).toBe(true);
  });

  it("admin menerima seluruh field", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("admin"));
    await GET(req());

    const select = pelangganSelect();
    expect(select.noTelepon).toBe(true);
    expect(select.penanggungjawab).toBe(true);
    expect(select.catatan).toBe(true);
  });

  it("query tetap ter-scope tenant", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("admin"));
    await GET(req());

    expect(mockPrisma.pelanggan.findMany.mock.calls[0][0].where).toEqual({
      deletedAt: null,
      tenantId: "tenant-a",
    });
  });
});
