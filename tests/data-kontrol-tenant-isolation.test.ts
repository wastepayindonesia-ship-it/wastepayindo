import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Rekap data-kontrol memuat PII (nama, nomor WA, alamat, tarif).
 * Setiap query wajib ter-scope tenant; mitra lain tidak boleh ikut terbaca.
 */
const mockPrisma = vi.hoisted(() => ({
  pelanggan: { findMany: vi.fn() },
  petugas: { findMany: vi.fn() },
  user: { findMany: vi.fn() },
}));

vi.mock("../src/lib/prisma", () => ({ prisma: mockPrisma }));

const { getKontrolContacts } = await import("../src/lib/data-kontrol-service");

describe("data-kontrol tenant scoping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.pelanggan.findMany.mockResolvedValue([]);
    mockPrisma.petugas.findMany.mockResolvedValue([]);
    mockPrisma.user.findMany.mockResolvedValue([]);
  });

  it("mitra non-pilot hanya membaca pelanggan, petugas, dan user miliknya", async () => {
    await getKontrolContacts({ tenantId: "tenant-mitra-b", isPilot: false });

    expect(mockPrisma.pelanggan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "tenant-mitra-b", deletedAt: null } })
    );
    expect(mockPrisma.petugas.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "tenant-mitra-b", deletedAt: null } })
    );
    expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "tenant-mitra-b" } })
    );
  });

  it("pilot tidak boleh mewarisi baris legacy tanpa pemilik tenant", async () => {
    await getKontrolContacts({ tenantId: "tenant-pilot-upsheru", isPilot: true });

    const pelangganArgs = mockPrisma.pelanggan.findMany.mock.calls[0][0];
    expect(pelangganArgs.where.deletedAt).toBeNull();
    expect(pelangganArgs.where.tenantId).toBe('tenant-pilot-upsheru');
    expect(pelangganArgs.where).not.toHaveProperty('OR');
  });

  it("tidak pernah memakai query tanpa scope tenant", async () => {
    await getKontrolContacts({ tenantId: "tenant-mitra-c", isPilot: false });

    for (const model of [mockPrisma.pelanggan, mockPrisma.petugas]) {
      const where = model.findMany.mock.calls[0][0].where;
      expect(where.tenantId).toBe("tenant-mitra-c");
    }
    const userWhere = mockPrisma.user.findMany.mock.calls[0][0].where;
    expect(userWhere.tenantId).toBe("tenant-mitra-c");
  });
});
