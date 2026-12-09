import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";

const mockPrisma = vi.hoisted(() => ({
  mitraRegistration: {
    create: vi.fn(),
  },
  pelanggan: {
    findMany: vi.fn(),
  },
  tagihan: {
    findMany: vi.fn(),
    create: vi.fn(),
  },
  kategoriTarif: {
    findMany: vi.fn(),
  },
  auditLog: {
    create: vi.fn(),
  },
  kelurahan: {
    findMany: vi.fn(),
  },
  paket: {
    findMany: vi.fn(),
  },
  zona: {
    findMany: vi.fn(),
  },
  petugas: {
    findMany: vi.fn(),
  },
  rute: {
    findMany: vi.fn(),
  },
  tenant: {
    findMany: vi.fn(),
  },
  notifikasi: {
    findMany: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/rate-limit", () => ({
  allowAttempt: vi.fn().mockResolvedValue(true),
  retryAfterSeconds: vi.fn().mockReturnValue(60),
}));

const mockRequireTenantContext = vi.fn();
const mockGetTenantFromRequest = vi.fn();

vi.mock("@/lib/tenant", () => ({
  requireTenantContext: (...args: unknown[]) => mockRequireTenantContext(...args),
  getTenantFromRequest: (...args: unknown[]) => mockGetTenantFromRequest(...args),
  buildTenantFilter: (tenantId: string, isPilot: boolean) =>
    isPilot ? { OR: [{ tenantId }, { tenantId: null }] } : { tenantId },
}));

vi.mock("@/lib/tagihan", () => ({
  updateTunggakan: vi.fn().mockResolvedValue(0),
  hitungJatuhTempoKonsumen: vi.fn().mockReturnValue(new Date("2026-12-20T00:00:00Z")),
}));

vi.mock("@/lib/wa", () => ({
  buildTagihanWa: vi.fn().mockReturnValue("Tagihan Anda siap"),
  isWaEnabled: vi.fn().mockReturnValue(false),
  kirimBlastWa: vi.fn().mockResolvedValue({ terkirim: 0, gagal: 0 }),
  kirimWhatsApp: vi.fn().mockResolvedValue({ terkirim: true }),
  templateReminder: vi.fn().mockReturnValue("Reminder jatuh tempo"),
  templateTagihanBaru: vi.fn().mockReturnValue("Tagihan baru"),
}));

describe("Commercial P0 fixes: Registration, Tenant Isolation, Cron Billing & Account Deletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("POST /api/core/mitra/register normalizes shared_rls -> shared and stores paketPilihan", async () => {
    mockPrisma.mitraRegistration.create.mockResolvedValueOnce({
      id: 42,
      namaInstansi: "TPS3R Nusantara",
      status: "menunggu_review",
    });

    const { POST } = await import("../src/app/api/core/mitra/register/route");
    const req = new Request("https://wastepayindo.vercel.app/api/core/mitra/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "127.0.0.10" },
      body: JSON.stringify({
        namaLengkap: "Budi Santoso",
        namaInstansi: "TPS3R Nusantara",
        jenisUsaha: "tps3r",
        noWhatsapp: "081234567890",
        email: "budi@tps3r.id",
        kota: "Kota Bandung",
        estimasiWarga: 450,
        kebutuhanDb: "shared_rls",
        paketPilihan: "starter",
      }),
    });

    const res = await POST(req);
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(json.success).toBe(true);
    expect(mockPrisma.mitraRegistration.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kebutuhanDb: "shared",
          noWhatsapp: "6281234567890",
          kota: "Kota Bandung",
          catatanAdmin: "Paket Dipilih: starter",
        }),
      })
    );
  });

  it("POST /api/tagihan/generate blocks unauthenticated access and enforces tenantId scope", async () => {
    mockRequireTenantContext.mockResolvedValueOnce({
      success: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });

    const { POST } = await import("../src/app/api/tagihan/generate/route");
    const unauthReq = new Request("https://mitra.wastepay.id/api/tagihan/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bulan: 12, tahun: 2026 }),
    });
    const unauthRes = await POST(unauthReq);
    expect(unauthRes.status).toBe(401);

    mockRequireTenantContext.mockResolvedValueOnce({
      success: true,
      context: {
        tenantId: "tenant-bandung",
        isPilot: false,
        user: { id: 9, nama: "Admin Bandung", role: "admin" },
      },
    });
    mockPrisma.pelanggan.findMany.mockResolvedValueOnce([
      {
        id: 101,
        nama: "Warga 1",
        kodePelanggan: "BDG-0001",
        kategori: "rumah_tangga",
        noTelepon: "62811111111",
        customTarif: null,
        paket: { nama: "Reguler", harga: 50000 },
        createdAt: new Date("2026-01-01"),
        hariSiklus: 10,
        skemaBayar: "mandiri",
      },
    ]);
    mockPrisma.tagihan.findMany.mockResolvedValueOnce([]);
    mockPrisma.kategoriTarif.findMany.mockResolvedValueOnce([]);
    mockPrisma.tagihan.create.mockResolvedValueOnce({
      id: 9001,
      noInvoice: "INV/BDG-0001/202612",
      pelangganId: 101,
      jumlah: 50000,
    });
    mockPrisma.auditLog.create.mockResolvedValueOnce({ id: 1 });

    const authReq = new Request("https://bandung.wastepay.id/api/tagihan/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bulan: 12, tahun: 2026 }),
    });
    const authRes = await POST(authReq);
    expect(authRes.status).toBe(200);
    expect(mockPrisma.pelanggan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: "tenant-bandung" }),
      })
    );
    expect(mockPrisma.tagihan.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tenantId: "tenant-bandung" }),
      })
    );
  });

  it("GET /api/publik/daftar-options scopes kelurahan queries strictly by tenant", async () => {
    mockGetTenantFromRequest.mockResolvedValueOnce({
      isValid: true,
      isCore: false,
      isPilot: false,
      tenant: { id: "tenant-surabaya", namaMitra: "Surabaya Bersih" },
    });
    mockPrisma.kelurahan.findMany.mockResolvedValueOnce([]);
    mockPrisma.paket.findMany.mockResolvedValueOnce([]);
    mockPrisma.kategoriTarif.findMany.mockResolvedValueOnce([]);
    mockPrisma.zona.findMany.mockResolvedValueOnce([]);
    mockPrisma.petugas.findMany.mockResolvedValueOnce([]);
    mockPrisma.rute.findMany.mockResolvedValueOnce([]);
    mockPrisma.pelanggan.findMany.mockResolvedValueOnce([]);

    const { GET } = await import("../src/app/api/publik/daftar-options/route");
    const req = new Request("https://surabaya.wastepay.id/api/publik/daftar-options");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(mockPrisma.kelurahan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: expect.arrayContaining([
            { wilayah: { some: { tenantId: "tenant-surabaya" } } },
            { rute: { some: { tenantId: "tenant-surabaya" } } },
          ]),
        },
      })
    );
  });

  it("GET /api/cron/billing rejects missing/bad CRON_SECRET and allows authorized dry run", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token-123";
    const { GET } = await import("../src/app/api/cron/billing/route");

    const badRes = await GET(
      new Request("https://wastepayindo.vercel.app/api/cron/billing", {
        headers: { authorization: "Bearer wrong-token" },
      })
    );
    expect(badRes.status).toBe(401);

    mockPrisma.tenant.findMany.mockResolvedValueOnce([]);
    const okRes = await GET(
      new Request("https://wastepayindo.vercel.app/api/cron/billing", {
        headers: { authorization: "Bearer super-secret-cron-token-123" },
      })
    );
    const json = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(json.ok).toBe(true);
  });

  it("POST /api/publik/hapus-akun validates input and writes deletion audit ticket", async () => {
    mockGetTenantFromRequest.mockResolvedValueOnce({
      isValid: true,
      isCore: false,
      isPilot: false,
      tenant: { id: "tenant-1", namaMitra: "WastePay Indonesia" },
    });
    mockPrisma.auditLog.create.mockResolvedValueOnce({ id: 77 });

    const { POST } = await import("../src/app/api/publik/hapus-akun/route");
    const res = await POST(
      new Request("https://wastepayindo.vercel.app/api/publik/hapus-akun", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama: "Siti Aminah",
          noTelepon: "081299988877",
          kategoriAkun: "pelanggan",
          kodePelanggan: "0101-0023",
          alasan: "Pindah kota",
        }),
      })
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.ticketRef).toMatch(/^DEL-/);
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          aksi: "REQUEST_HAPUS_AKUN",
          entitas: "Pelanggan",
          tenantId: "tenant-1",
        }),
      })
    );
  });
});
