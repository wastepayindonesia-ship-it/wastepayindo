// @ts-nocheck
import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchesTenantScope, withTenantWhere } from "../src/lib/tenant/isolation";
import { getKlaimById, getPengeluaranById } from "../src/lib/slip";
import { getRekonsiliasiById } from "../src/lib/rekonsiliasi";
import { getPembayaranById } from "../src/lib/kwitansi";
import { getTagihanMassal } from "../src/lib/invoice";
import { getRekapAbsensi } from "../src/lib/absensi";
import { getManifestPengangkutan } from "../src/lib/surat-jalan";
import { getLaporan } from "../src/lib/laporan";
import { prisma } from "../src/lib/prisma";

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    klaimPetugas: { findUnique: vi.fn() },
    pengeluaran: { findUnique: vi.fn(), findMany: vi.fn() },
    rekonsiliasi: { findUnique: vi.fn() },
    pembayaran: { findUnique: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() },
    tagihan: { findMany: vi.fn() },
    absensi: { findMany: vi.fn() },
    pengangkutan: { findMany: vi.fn(), aggregate: vi.fn(), groupBy: vi.fn() },
    pelanggan: { count: vi.fn(), groupBy: vi.fn() },
    liburSementara: { count: vi.fn() },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Tenant isolation helpers (withTenantWhere / matchesTenantScope)", () => {
  it("scopes strictly by tenantId for standard tenants without clobbering existing OR", () => {
    const where = withTenantWhere(
      { deletedAt: null, OR: [{ tahun: 2025 }, { bulan: 1 }] },
      { tenantId: "tenant-alpha", isPilot: false }
    );
    expect(where.tenantId).toBe("tenant-alpha");
    expect(where.OR).toEqual([{ tahun: 2025 }, { bulan: 1 }]);
  });

  it("wraps pilot OR fallback inside AND so existing OR conditions are preserved", () => {
    const where = withTenantWhere(
      { deletedAt: null, OR: [{ tahun: 2025 }, { bulan: 1 }] },
      { tenantId: "tenant-pilot-upsheru", isPilot: true }
    );
    expect(where.OR).toEqual([{ tahun: 2025 }, { bulan: 1 }]);
    expect(where.AND).toEqual([
      { OR: [{ tenantId: "tenant-pilot-upsheru" }, { tenantId: null }] },
    ]);
  });

  it("enforces record ownership checks accurately for strict vs pilot tenants", () => {
    expect(matchesTenantScope("tenant-a", { tenantId: "tenant-a", isPilot: false })).toBe(true);
    expect(matchesTenantScope("tenant-b", { tenantId: "tenant-a", isPilot: false })).toBe(false);
    expect(matchesTenantScope(null, { tenantId: "tenant-a", isPilot: false })).toBe(false);
    expect(matchesTenantScope(null, { tenantId: "tenant-pilot-upsheru", isPilot: true })).toBe(true);
    expect(matchesTenantScope("tenant-b", { tenantId: "tenant-pilot-upsheru", isPilot: true })).toBe(false);
  });
});

describe("Printable single-record helpers enforce cross-tenant isolation", () => {
  it("blocks cross-tenant access on getKlaimById and getPengeluaranById", async () => {
    vi.mocked(prisma.klaimPetugas.findUnique).mockResolvedValue({
      id: 10,
      tenantId: "tenant-other",
      petugas: { id: 1, userId: 2, tenantId: "tenant-other", nama: "Budi", jabatan: "Sopir" },
      diperiksaBy: null,
    } as never);
    vi.mocked(prisma.pengeluaran.findUnique).mockResolvedValue({
      id: 20,
      tenantId: "tenant-other",
      dicatatBy: { id: 3, tenantId: "tenant-other", nama: "Admin" },
    } as never);

    expect(await getKlaimById(10, { tenantId: "tenant-mine", isPilot: false })).toBeNull();
    expect(await getPengeluaranById(20, { tenantId: "tenant-mine", isPilot: false })).toBeNull();

    expect(await getKlaimById(10, { tenantId: "tenant-other", isPilot: false })).not.toBeNull();
    expect(await getPengeluaranById(20, { tenantId: "tenant-other", isPilot: false })).not.toBeNull();
  });

  it("blocks cross-tenant access on getRekonsiliasiById and getPembayaranById", async () => {
    vi.mocked(prisma.rekonsiliasi.findUnique).mockResolvedValue({
      id: 5,
      tenantId: null,
      user: { id: 1, tenantId: "tenant-other", nama: "Admin B" },
    } as never);
    vi.mocked(prisma.pembayaran.findUnique).mockResolvedValue({
      id: 8,
      tenantId: "tenant-other",
      pelanggan: { id: 99, tenantId: "tenant-other" },
      tagihan: { id: 50, tenantId: "tenant-other" },
    } as never);

    expect(await getRekonsiliasiById(5, { tenantId: "tenant-mine", isPilot: false })).toBeNull();
    expect(await getPembayaranById(8, { tenantId: "tenant-mine", isPilot: false })).toBeNull();

    expect(await getRekonsiliasiById(5, { tenantId: "tenant-other", isPilot: false })).not.toBeNull();
    expect(await getPembayaranById(8, { tenantId: "tenant-other", isPilot: false })).not.toBeNull();
  });
});

describe("Printable list & aggregate helpers inject tenant filter", () => {
  it("passes tenantId filter in getTagihanMassal, getRekapAbsensi, getManifestPengangkutan, and getLaporan", async () => {
    vi.mocked(prisma.tagihan.findMany).mockResolvedValue([]);
    vi.mocked(prisma.absensi.findMany).mockResolvedValue([]);
    vi.mocked(prisma.pengangkutan.findMany).mockResolvedValue([]);
    vi.mocked(prisma.pembayaran.findMany).mockResolvedValue([]);
    vi.mocked(prisma.pembayaran.groupBy).mockResolvedValue([]);
    vi.mocked(prisma.pengeluaran.findMany).mockResolvedValue([]);
    vi.mocked(prisma.pengangkutan.aggregate).mockResolvedValue({ _sum: { berat: 0, volume: 0 }, _count: 0 } as never);
    vi.mocked(prisma.pengangkutan.groupBy).mockResolvedValue([]);
    vi.mocked(prisma.pelanggan.count).mockResolvedValue(0);
    vi.mocked(prisma.pelanggan.groupBy).mockResolvedValue([]);
    vi.mocked(prisma.liburSementara.count).mockResolvedValue(0);

    const scope = { tenantId: "tenant-kota-a", isPilot: false };
    await getTagihanMassal(5, 2026, scope);
    await getRekapAbsensi(5, 2026, scope);
    await getManifestPengangkutan({ tanggal: new Date("2026-05-01T00:00:00"), tenantScope: scope });
    await getLaporan(5, 2026, scope);

    expect(prisma.tagihan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-kota-a" }) })
    );
    expect(prisma.absensi.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-kota-a" }) })
    );
    expect(prisma.pengangkutan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-kota-a" }) })
    );
    expect(prisma.pengeluaran.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-kota-a" }) })
    );
    expect(prisma.pelanggan.count).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: "tenant-kota-a" }) })
    );
  });
});
