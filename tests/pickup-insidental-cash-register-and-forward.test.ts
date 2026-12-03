import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  buildPickupCustomerAssignMessage,
  buildPickupForwardMessage,
  buildWaMeLink,
  calculatePickupCashRegister,
  computeCashPaymentSettlement,
  csvEscape,
  getWibDateRangeBounds,
  normalizeWaPhone,
  resolveSetoranStatus,
} from "../src/lib/pickup-helpers";
import { createSession } from "../src/lib/auth";
import { getAllowedMenus } from "../src/lib/rbac";

// Mock dependencies used by proxy & route handlers
const mockFindUniqueUser = vi.fn();
const mockPesananFindUnique = vi.fn();
const mockPesananUpdate = vi.fn();
const mockPetugasFindFirst = vi.fn();
const mockNotifikasiCreate = vi.fn();
const mockAuditLogCreate = vi.fn();
const mockRequireTenantContext = vi.fn();
const mockGetTenantFromRequest = vi.fn();
const mockKirimWhatsApp = vi.fn();
const mockResolveTenantWaDispatch = vi.fn();

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    user: { findUnique: (...args: any[]) => mockFindUniqueUser(...args) },
    auditLog: { create: (...args: any[]) => mockAuditLogCreate(...args) },
    pesananPickup: {
      findUnique: (...args: any[]) => mockPesananFindUnique(...args),
      update: (...args: any[]) => mockPesananUpdate(...args),
    },
  },
}));

vi.mock("../src/lib/tenant", async (importOriginal) => {
  const actual = (await importOriginal()) as any;
  return {
    ...actual,
    requireTenantContext: (...args: any[]) => mockRequireTenantContext(...args),
    getTenantFromRequest: (...args: any[]) => mockGetTenantFromRequest(...args),
  };
});

vi.mock("../src/lib/wa", async (importOriginal) => {
  const actual = (await importOriginal()) as any;
  return {
    ...actual,
    isWaEnabled: () => true,
    kirimWhatsApp: (...args: any[]) => mockKirimWhatsApp(...args),
    resolveTenantWaDispatch: (...args: any[]) => mockResolveTenantWaDispatch(...args),
  };
});

describe("Pickup Insidental: Helpers, Cash Register, & Forward Message", () => {
  it("normalizes Indonesian WhatsApp numbers properly even with leading spaces or symbols", () => {
    expect(normalizeWaPhone(" 0812-3456-7890 ")).toBe("6281234567890");
    expect(normalizeWaPhone("+62 813 1111 2222")).toBe("6281311112222");
    expect(normalizeWaPhone("085353286062")).toBe("6285353286062");
    expect(buildWaMeLink("120363430666363149@g.us", "Halo")).toBeNull();
    expect(buildWaMeLink(" 08123456789", "Tes")).toContain("https://wa.me/628123456789?text=");
  });

  it("calculates Cash Register totals accurately and excludes dibatalkan orders from revenue", () => {
    const summary = calculatePickupCashRegister([
      // 1. COD lunas, sudah disetor ke laci kasir (+150.000 laci)
      {
        id: 1,
        noOrder: "PKP/20261203/1001",
        namaPemesan: "Budi",
        status: "selesai",
        statusBayar: "lunas",
        metodeBayar: "cod",
        metodeBayarAktual: "cod",
        setoranStatus: "sudah_disetor",
        estimasiBiaya: 100000,
        biayaFinal: 150000,
        jumlahDibayar: 200000,
        kembalian: 50000,
        petugasId: 10,
        petugas: { id: 10, nama: "Supir A" },
      },
      // 2. COD lunas, masih dipegang driver (+120.000 di driver)
      {
        id: 2,
        noOrder: "PKP/20261203/1002",
        namaPemesan: "Siti",
        status: "selesai",
        statusBayar: "lunas",
        metodeBayar: "cod",
        setoranStatus: "belum_disetor",
        estimasiBiaya: 120000,
        biayaFinal: null,
        petugasId: 10,
        petugas: { id: 10, nama: "Supir A" },
      },
      // 3. Non-tunai QRIS lunas (+250.000 non-tunai)
      {
        id: 3,
        noOrder: "PKP/20261203/1003",
        namaPemesan: "Andi",
        status: "ditugaskan",
        statusBayar: "lunas",
        metodeBayar: "qris",
        setoranStatus: "non_tunai",
        estimasiBiaya: 250000,
        biayaFinal: 250000,
        petugasId: 11,
        petugas: { id: 11, nama: "Supir B" },
      },
      // 4. Belum bayar / Piutang (+80.000 piutang)
      {
        id: 4,
        noOrder: "PKP/20261203/1004",
        namaPemesan: "Dewi",
        status: "menunggu_konfirmasi",
        statusBayar: "belum_bayar",
        metodeBayar: "cod",
        estimasiBiaya: 80000,
        biayaFinal: null,
      },
      // 5. Dibatalkan (TIDAK BOLEH masuk omzet / kas)
      {
        id: 5,
        noOrder: "PKP/20261203/1005",
        namaPemesan: "BatalUser",
        status: "dibatalkan",
        statusBayar: "belum_bayar",
        metodeBayar: "cod",
        estimasiBiaya: 500000,
        biayaFinal: 500000,
      },
    ]);

    expect(summary.totalOrder).toBe(5);
    expect(summary.counts).toEqual({
      menunggu: 1,
      aktif: 1,
      selesai: 2,
      dibatalkan: 1,
      lunas: 3,
      belumBayar: 1,
    });
    expect(summary.nilaiDibatalkan).toBe(500000);
    expect(summary.grossOrderNonBatal).toBe(600000); // 150k + 120k + 250k + 80k
    expect(summary.totalLunas).toBe(520000); // 150k + 120k + 250k
    expect(summary.totalPiutang).toBe(80000);
    expect(summary.tunaiDiLaciKasir).toBe(150000);
    expect(summary.tunaiDiDriverBelumSetor).toBe(120000);
    expect(summary.totalTunai).toBe(270000);
    expect(summary.totalNonTunai).toBe(250000);
    expect(summary.selisihPenyesuaianTarif).toBe(50000);
    expect(summary.totalKembalian).toBe(50000);
    expect(summary.driverPendingSetoran).toHaveLength(1);
    expect(summary.driverPendingSetoran[0]).toMatchObject({
      petugasId: 10,
      petugasNama: "Supir A",
      orderCount: 1,
      totalNominal: 120000,
      orderIds: [2],
    });
  });

  it("computes cash change and setoran status deterministically", () => {
    expect(computeCashPaymentSettlement(150000, 200000)).toEqual({
      billAmount: 150000,
      jumlahDibayar: 200000,
      kembalian: 50000,
      cukup: true,
    });
    expect(computeCashPaymentSettlement(150000, 100000).cukup).toBe(false);

    expect(resolveSetoranStatus("cod", "belum_bayar", "sudah_disetor")).toBe("belum_disetor");
    expect(resolveSetoranStatus("qris", "lunas", "belum_disetor")).toBe("non_tunai");
    expect(resolveSetoranStatus("cod", "lunas", "sudah_disetor")).toBe("sudah_disetor");
    expect(resolveSetoranStatus("tunai", "lunas")).toBe("belum_disetor");
  });

  it("computes WIB date boundaries accurately (UTC-7h)", () => {
    const bounds = getWibDateRangeBounds("2026-12-03", "2026-12-03");
    expect(bounds?.gte?.toISOString()).toBe("2026-12-02T17:00:00.000Z");
    expect(bounds?.lt?.toISOString()).toBe("2026-12-03T17:00:00.000Z");
  });

  it("builds complete WhatsApp forward detail message with Maps, photo, and COD billing instruction", () => {
    const { judul, pesan } = buildPickupForwardMessage({
      noOrder: "PKP/20261203/8899",
      targetName: "Pak Slamet",
      namaMitra: "UPS HERU",
      kategoriNama: "Puing Bangunan",
      estimasiMuatan: "12 karung",
      tanggalJemput: "2026-12-03T00:00:00.000Z",
      waktuJemput: "pagi",
      namaPemesan: "Ibu Rina",
      noTeleponPemesan: "08123456789",
      alamat: "Jl. Nusantara No. 12",
      patokan: "Sebelah Masjid",
      kelurahan: "Beji",
      kecamatan: "Beji",
      latitude: -6.385,
      longitude: 106.815,
      fotoSampahUrl: "https://upsheru.com/uploads/sampah.jpg",
      estimasiBiaya: 150000,
      biayaFinal: 175000,
      metodeBayar: "cod",
      statusBayar: "belum_bayar",
      armadaLabel: "Pickup L300 (B 1234 Z)",
      catatanAdmin: "Bawa sekop tambahan",
      driverAppUrl: "https://upsheru.com/m/pickup",
      trackingUrl: "https://upsheru.com/pickup/order/PKP%2F20261203%2F8899",
    });

    expect(judul).toContain("PKP/20261203/8899");
    expect(pesan).toContain("PKP/20261203/8899");
    expect(pesan).toContain("https://wa.me/628123456789");
    expect(pesan).toContain("https://www.google.com/maps?q=-6.385,106.815");
    expect(pesan).toContain("https://upsheru.com/uploads/sampah.jpg");
    expect(pesan).toContain("TAGIH TUNAI / COD Rp 175.000");
    expect(pesan).toContain("Bawa sekop tambahan");
    expect(pesan).toContain("https://upsheru.com/m/pickup");

    const cust = buildPickupCustomerAssignMessage({
      noOrder: "PKP/20261203/8899",
      namaPemesan: "Ibu Rina",
      kategoriNama: "Puing Bangunan",
      tanggalJemput: "2026-12-03",
      waktuJemput: "pagi",
      petugasNama: "Pak Slamet",
      armadaLabel: "Pickup L300",
      nominal: 175000,
      statusBayar: "belum_bayar",
      trackingUrl: "https://upsheru.com/pickup/order/PKP%2F20261203%2F8899",
    });
    expect(cust.pesan).toContain("Pak Slamet");
    expect(cust.pesan).toContain("175.000");
  });
});

describe("Pickup Insidental: RBAC, Tenant Isolation & Route Regression Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuditLogCreate.mockResolvedValue({ id: 1 });
    mockNotifikasiCreate.mockResolvedValue({ id: 1 });
  });

  it("allows kasir role to access /pickup-insidental menu & route while blocking petugas", async () => {
    expect(getAllowedMenus("kasir")).toContain("pickup-insidental");

    const { proxy } = await import("../src/proxy");
    const kasirUser = {
      id: 2,
      nama: "Kasir Loket",
      email: "kasir@upsheru.com",
      role: "kasir",
      tokenVersion: 1,
      aktif: true,
    };
    const petugasUser = {
      id: 3,
      nama: "Driver",
      email: "driver@upsheru.com",
      role: "petugas",
      tokenVersion: 1,
      aktif: true,
    };

    mockFindUniqueUser.mockResolvedValueOnce(kasirUser);
    const kasirRes = await proxy(
      new NextRequest("https://upsheru.com/pickup-insidental", {
        headers: { authorization: `Bearer ${await createSession(kasirUser)}` },
      })
    );
    expect(kasirRes.status).not.toBe(307);

    mockFindUniqueUser.mockResolvedValueOnce(petugasUser);
    const petugasRes = await proxy(
      new NextRequest("https://upsheru.com/pickup-insidental", {
        headers: { authorization: `Bearer ${await createSession(petugasUser)}` },
      })
    );
    expect(petugasRes.status).toBe(307);

    mockFindUniqueUser.mockResolvedValueOnce(kasirUser);
    const deleteCatRes = await proxy(
      new NextRequest("https://upsheru.com/api/admin/pickup/kategori/1", {
        method: "DELETE",
        headers: { authorization: `Bearer ${await createSession(kasirUser)}` },
      })
    );
    expect(deleteCatRes.status).toBe(403);
  });

  it("PATCH /api/admin/pickup/orders/[id] preserves null biayaFinal, validates cash underpayment, and isolates tenants", async () => {
    const dbMock = {
      pesananPickup: {
        findUnique: (...args: any[]) => mockPesananFindUnique(...args),
        update: (...args: any[]) => mockPesananUpdate(...args),
      },
      petugas: { findUnique: vi.fn() },
      kendaraan: { findUnique: vi.fn() },
    };

    mockRequireTenantContext.mockResolvedValue({
      success: true,
      context: {
        tenantId: "tenant-a",
        isCore: false,
        isPilot: false,
        user: { id: 99, nama: "Kasir A", role: "kasir" },
      },
      db: dbMock,
    });

    const { PATCH } = await import("../src/app/api/admin/pickup/orders/[id]/route");

    // 1. Cross-tenant order -> 403
    mockPesananFindUnique.mockResolvedValueOnce({
      id: 10,
      tenantId: "tenant-b",
      estimasiBiaya: 100000,
      biayaFinal: null,
      status: "menunggu_konfirmasi",
      statusBayar: "belum_bayar",
      metodeBayar: "cod",
      setoranStatus: "belum_disetor",
    });

    const resCross = await PATCH(
      new NextRequest("https://a.o2whero.com/api/admin/pickup/orders/10", {
        method: "PATCH",
        body: JSON.stringify({ status: "dikonfirmasi" }),
      }),
      { params: Promise.resolve({ id: "10" }) }
    );
    expect(resCross.status).toBe(403);

    // 2. biayaFinal: null stays null (never coerced to 0!), and cash settlement computes change
    mockPesananFindUnique.mockResolvedValueOnce({
      id: 11,
      tenantId: "tenant-a",
      estimasiBiaya: 120000,
      biayaFinal: 150000,
      status: "selesai",
      statusBayar: "belum_bayar",
      metodeBayar: "cod",
      metodeBayarAktual: null,
      setoranStatus: "belum_disetor",
      petugasId: 5,
      kendaraanId: 2,
      selesaiAt: new Date(),
      verifiedPaymentAt: null,
      cashSettledAt: null,
    });
    mockPesananUpdate.mockImplementationOnce(async ({ data }: any) => ({
      id: 11,
      ...data,
    }));

    const resUpdate = await PATCH(
      new NextRequest("https://a.o2whero.com/api/admin/pickup/orders/11", {
        method: "PATCH",
        body: JSON.stringify({
          biayaFinal: null,
          statusBayar: "lunas",
          metodeBayarAktual: "tunai",
          jumlahDibayar: 150000,
          setoranStatus: "sudah_disetor",
        }),
      }),
      { params: Promise.resolve({ id: "11" }) }
    );
    expect(resUpdate.status).toBe(200);
    const updateArg = mockPesananUpdate.mock.calls[0][0].data;
    expect(updateArg.biayaFinal).toBeNull();
    expect(updateArg.jumlahDibayar).toBe(150000);
    expect(updateArg.kembalian).toBe(30000); // 150000 - estimasiBiaya(120000)
    expect(updateArg.setoranStatus).toBe("sudah_disetor");
    expect(updateArg.cashSettledById).toBe(99);

    // 3. Cash underpayment must be rejected with 400
    mockPesananFindUnique.mockResolvedValueOnce({
      id: 12,
      tenantId: "tenant-a",
      estimasiBiaya: 120000,
      biayaFinal: null,
      status: "selesai",
      statusBayar: "belum_bayar",
      metodeBayar: "cod",
      metodeBayarAktual: null,
      setoranStatus: "belum_disetor",
    });

    const resUnderpay = await PATCH(
      new NextRequest("https://a.o2whero.com/api/admin/pickup/orders/12", {
        method: "PATCH",
        body: JSON.stringify({
          statusBayar: "lunas",
          metodeBayarAktual: "tunai",
          jumlahDibayar: 50000,
        }),
      }),
      { params: Promise.resolve({ id: "12" }) }
    );
    expect(resUnderpay.status).toBe(400);
  });

  it("POST /api/admin/pickup/orders blocks cross-tenant petugasId, invalid date, and cash underpayment", async () => {
    const mockKategoriFindUnique = vi.fn().mockResolvedValue({
      id: 1,
      tenantId: "tenant-a",
      tarifDasar: 100000,
      tarifPerUnit: 20000,
      satuanMuatan: "karung",
    });
    const mockPetugasFindUnique = vi.fn();

    mockRequireTenantContext.mockResolvedValue({
      success: true,
      context: {
        tenantId: "tenant-a",
        isCore: false,
        isPilot: false,
        user: { id: 99, nama: "Kasir A", role: "kasir" },
      },
      db: {
        kategoriPickup: { findUnique: mockKategoriFindUnique },
        petugas: { findUnique: mockPetugasFindUnique },
        kendaraan: { findUnique: vi.fn() },
        pesananPickup: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
      },
    });

    const { POST } = await import("../src/app/api/admin/pickup/orders/route");

    // 1. Invalid tanggalJemput -> 400
    const resBadDate = await POST(
      new NextRequest("https://a.o2whero.com/api/admin/pickup/orders", {
        method: "POST",
        body: JSON.stringify({
          namaPemesan: "Budi",
          noTelepon: "08123456789",
          alamat: "Jl. Test",
          kategoriPickupId: 1,
          tanggalJemput: "not-a-date",
        }),
      })
    );
    expect(resBadDate.status).toBe(400);

    // 2. Cross-tenant petugasId -> 403
    mockPetugasFindUnique.mockResolvedValueOnce({ id: 77, tenantId: "tenant-b" });
    const resCrossPetugas = await POST(
      new NextRequest("https://a.o2whero.com/api/admin/pickup/orders", {
        method: "POST",
        body: JSON.stringify({
          namaPemesan: "Budi",
          noTelepon: "08123456789",
          alamat: "Jl. Test",
          kategoriPickupId: 1,
          tanggalJemput: "2026-12-03",
          petugasId: 77,
        }),
      })
    );
    expect(resCrossPetugas.status).toBe(403);

    // 3. Cash underpayment when lunas -> 400
    const resUnderpaid = await POST(
      new NextRequest("https://a.o2whero.com/api/admin/pickup/orders", {
        method: "POST",
        body: JSON.stringify({
          namaPemesan: "Budi",
          noTelepon: "08123456789",
          alamat: "Jl. Test",
          kategoriPickupId: 1,
          tanggalJemput: "2026-12-03",
          metodeBayar: "tunai",
          statusBayar: "lunas",
          jumlahDibayar: 50000,
        }),
      })
    );
    expect(resUnderpaid.status).toBe(400);
  });

  it("POST /api/admin/pickup/orders/setor atomically guards setoranStatus and returns 409 on race conflict", async () => {
    const mockFindMany = vi.fn().mockResolvedValue([
      {
        id: 41,
        noOrder: "PKP/20261203/4100",
        metodeBayar: "cod",
        metodeBayarAktual: null,
        estimasiBiaya: 100000,
        biayaFinal: null,
        catatanPetugas: null,
      },
    ]);
    const mockTxUpdateMany = vi.fn().mockResolvedValueOnce({ count: 0 });
    const mockTxUpdate = vi.fn();

    mockRequireTenantContext.mockResolvedValue({
      success: true,
      context: {
        tenantId: "tenant-a",
        isCore: false,
        isPilot: false,
        user: { id: 99, nama: "Kasir A", role: "kasir" },
      },
      db: {
        pesananPickup: { findMany: mockFindMany },
        $transaction: async (cb: any) =>
          cb({
            pesananPickup: {
              updateMany: mockTxUpdateMany,
              update: mockTxUpdate,
            },
          }),
      },
    });

    const { POST } = await import("../src/app/api/admin/pickup/orders/setor/route");
    const res = await POST(
      new NextRequest("https://a.o2whero.com/api/admin/pickup/orders/setor", {
        method: "POST",
        body: JSON.stringify({ orderIds: [41], catatan: "Test" }),
      })
    );

    expect(res.status).toBe(409);
    expect(mockTxUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ setoranStatus: "belum_disetor" }),
      })
    );
    expect(mockTxUpdate).not.toHaveBeenCalled();
  });

  it("POST /api/m/pickup/selesai blocks dibatalkan orders and updates setoranStatus on method change", async () => {
    const dbMock = {
      pesananPickup: {
        findUnique: (...args: any[]) => mockPesananFindUnique(...args),
        update: (...args: any[]) => mockPesananUpdate(...args),
      },
      petugas: { findFirst: (...args: any[]) => mockPetugasFindFirst(...args) },
    };

    mockRequireTenantContext.mockResolvedValue({
      success: true,
      context: {
        tenantId: "tenant-pilot-upsheru",
        isCore: false,
        isPilot: true,
        user: { id: 50, nama: "Driver A", role: "petugas" },
      },
      db: dbMock,
    });

    const { POST } = await import("../src/app/api/m/pickup/selesai/route");

    // 1. Cancelled order cannot be completed -> 400
    mockPesananFindUnique.mockResolvedValueOnce({
      id: 31,
      petugasId: 7,
      tenantId: "tenant-pilot-upsheru",
      status: "dibatalkan",
      statusBayar: "belum_bayar",
      metodeBayar: "cod",
    });

    const resCancelled = await POST(
      new NextRequest("https://upsheru.com/api/m/pickup/selesai", {
        method: "POST",
        body: JSON.stringify({ orderId: 31, status: "selesai" }),
      })
    );
    expect(resCancelled.status).toBe(400);

    // 2. Method changed from cod -> qris on lunas order updates setoranStatus -> non_tunai
    mockPesananFindUnique.mockResolvedValueOnce({
      id: 32,
      petugasId: 7,
      tenantId: "tenant-pilot-upsheru",
      status: "otw",
      statusBayar: "lunas",
      metodeBayar: "cod",
      metodeBayarAktual: "cod",
      setoranStatus: "belum_disetor",
      biayaFinal: null,
      selesaiAt: null,
    });
    mockPetugasFindFirst.mockResolvedValueOnce({ id: 7 });
    mockPesananUpdate.mockImplementationOnce(async ({ data }: any) => ({
      id: 32,
      ...data,
    }));

    const resMethodChange = await POST(
      new NextRequest("https://upsheru.com/api/m/pickup/selesai", {
        method: "POST",
        body: JSON.stringify({ orderId: 32, status: "selesai", metodeBayarAktual: "qris" }),
      })
    );
    expect(resMethodChange.status).toBe(200);
    expect(mockPesananUpdate.mock.calls[0][0].data.setoranStatus).toBe("non_tunai");
  });

  it("POST /api/admin/pickup/orders/[id]/teruskan forwards full order detail and updates lastForwardedAt", async () => {
    const dbMock = {
      pesananPickup: {
        findUnique: (...args: any[]) => mockPesananFindUnique(...args),
        update: (...args: any[]) => mockPesananUpdate(...args),
      },
      notifikasi: { create: (...args: any[]) => mockNotifikasiCreate(...args) },
      petugas: { findUnique: vi.fn() },
      kendaraan: { findUnique: vi.fn() },
    };

    mockRequireTenantContext.mockResolvedValue({
      success: true,
      context: {
        tenantId: "tenant-pilot-upsheru",
        isCore: false,
        isPilot: true,
        tenant: {
          id: "tenant-pilot-upsheru",
          namaMitra: "UPS HERU",
          primaryDomain: "upsheru.com",
          branding: { namaMitra: "UPS HERU" },
        },
        user: { id: 1, nama: "Admin", role: "admin" },
      },
      db: dbMock,
    });
    mockGetTenantFromRequest.mockResolvedValue({
      isValid: true,
      isCore: false,
      baseUrl: "https://upsheru.com",
    });
    mockResolveTenantWaDispatch.mockResolvedValue({ autoSend: true, apiKey: "test-key" });
    mockKirimWhatsApp.mockResolvedValue({ ok: true });

    mockPesananFindUnique.mockResolvedValueOnce({
      id: 25,
      noOrder: "PKP/20261203/2500",
      namaPemesan: "Warga Test",
      noTelepon: "081122334455",
      alamat: "Jl. Merdeka No. 1",
      patokan: "Depan Pos",
      kelurahan: "Beji",
      kecamatan: "Beji",
      latitude: -6.38,
      longitude: 106.81,
      estimasiMuatan: "5 karung",
      fotoSampah: "/uploads/tes.jpg",
      tanggalJemput: new Date("2026-12-03T00:00:00Z"),
      waktuJemput: "pagi",
      estimasiBiaya: 100000,
      biayaFinal: null,
      metodeBayar: "cod",
      metodeBayarAktual: null,
      statusBayar: "belum_bayar",
      status: "dikonfirmasi",
      catatanPetugas: null,
      petugasId: 7,
      kendaraanId: null,
      pelangganId: null,
      tenantId: "tenant-pilot-upsheru",
      kategoriPickup: { nama: "Puing" },
      petugas: { id: 7, nama: "Supir Budi", noTelepon: "089988776655" },
      kendaraan: null,
    });
    mockPesananUpdate.mockImplementationOnce(async ({ data }: any) => ({
      id: 25,
      noOrder: "PKP/20261203/2500",
      ...data,
    }));

    const { POST } = await import("../src/app/api/admin/pickup/orders/[id]/teruskan/route");
    const res = await POST(
      new NextRequest("https://upsheru.com/api/admin/pickup/orders/25/teruskan", {
        method: "POST",
        body: JSON.stringify({
          targetPhone: "089988776655",
          targetName: "Supir Budi",
          catatanAdmin: "Prioritas pagi",
          sendViaGateway: true,
          autoAssignStatus: true,
        }),
      }),
      { params: Promise.resolve({ id: "25" }) }
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.statusGateway).toBe("terkirim");
    expect(mockKirimWhatsApp).toHaveBeenCalledTimes(1);
    expect(mockNotifikasiCreate).toHaveBeenCalledTimes(1);
    expect(mockPesananUpdate.mock.calls[0][0].data.status).toBe("ditugaskan");
    expect(mockPesananUpdate.mock.calls[0][0].data.lastForwardedTo).toBe("Supir Budi");
  });

  it("POST /api/m/pickup/selesai blocks another driver from completing unassigned order", async () => {
    mockRequireTenantContext.mockResolvedValue({
      success: true,
      context: {
        tenantId: "tenant-pilot-upsheru",
        isCore: false,
        isPilot: true,
        user: { id: 50, nama: "Driver Lain", role: "petugas" },
      },
      db: {
        pesananPickup: { findUnique: (...args: any[]) => mockPesananFindUnique(...args) },
        petugas: { findFirst: (...args: any[]) => mockPetugasFindFirst(...args) },
      },
    });
    mockPesananFindUnique.mockResolvedValueOnce({
      id: 30,
      petugasId: 7,
      tenantId: "tenant-pilot-upsheru",
      status: "ditugaskan",
      statusBayar: "belum_bayar",
      metodeBayar: "cod",
    });
    mockPetugasFindFirst.mockResolvedValueOnce({ id: 99 }); // Different petugas!

    const { POST } = await import("../src/app/api/m/pickup/selesai/route");
    const res = await POST(
      new NextRequest("https://upsheru.com/api/m/pickup/selesai", {
        method: "POST",
        body: JSON.stringify({ orderId: 30, status: "selesai" }),
      })
    );
    expect(res.status).toBe(403);
  });

  it("escapes CSV cells against formula injection and exports tenant-scoped CSV", async () => {
    expect(csvEscape("=CMD()")).toBe("'=CMD()");
    expect(csvEscape("+1234")).toBe("'+1234");
    expect(csvEscape("Normal, text")).toBe("\"Normal, text\"");

    mockRequireTenantContext.mockResolvedValue({
      success: true,
      context: {
        tenantId: "tenant-a",
        isCore: false,
        isPilot: false,
        tenant: { namaMitra: "Mitra A", branding: { namaMitra: "Mitra A" } },
        user: { id: 99, nama: "Kasir A", role: "kasir" },
      },
      db: {
        pesananPickup: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 1,
              noOrder: "PKP/20261203/9001",
              namaPemesan: "=HYPERLINK()",
              noTelepon: "08123456789",
              alamat: "Jl. Mawar",
              kelurahan: "Beji",
              kecamatan: "Beji",
              estimasiMuatan: "5 karung",
              tanggalJemput: new Date("2026-12-03T00:00:00Z"),
              waktuJemput: "pagi",
              estimasiBiaya: 100000,
              biayaTambahan: 0,
              diskon: 0,
              biayaFinal: 100000,
              metodeBayar: "cod",
              metodeBayarAktual: "cod",
              statusBayar: "lunas",
              setoranStatus: "sudah_disetor",
              jumlahDibayar: 100000,
              kembalian: 0,
              status: "selesai",
              lastForwardedTo: "Driver A",
              kategoriPickup: { nama: "Puing" },
              petugas: { id: 1, nama: "Driver A" },
              kendaraan: { nama: "Pickup", platNomor: "B 123" },
            },
          ]),
        },
      },
    });

    const { GET } = await import("../src/app/api/admin/pickup/orders/export/route");
    const res = await GET(
      new NextRequest("https://a.o2whero.com/api/admin/pickup/orders/export")
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const csv = await res.text();
    expect(csv).toContain("PKP/20261203/9001");
    expect(csv).toContain("'=HYPERLINK()");
    expect(csv).toContain("Tunai Masuk Laci Kasir (Sudah Setor),100000");
  });

  it("allows kasir and blocks petugas on /pickup-cetak/[id], and handles public payment proof upload", async () => {
    const { proxy } = await import("../src/proxy");
    const kasirUser = {
      id: 2,
      nama: "Kasir",
      email: "kasir@upsheru.com",
      role: "kasir",
      tokenVersion: 1,
      aktif: true,
    };
    const petugasUser = {
      id: 3,
      nama: "Driver",
      email: "driver@upsheru.com",
      role: "petugas",
      tokenVersion: 1,
      aktif: true,
    };

    mockFindUniqueUser.mockResolvedValueOnce(kasirUser);
    const kasirPrintRes = await proxy(
      new NextRequest("https://upsheru.com/pickup-cetak/1", {
        headers: { authorization: `Bearer ${await createSession(kasirUser)}` },
      })
    );
    expect(kasirPrintRes.status).not.toBe(307);

    mockFindUniqueUser.mockResolvedValueOnce(petugasUser);
    const petugasPrintRes = await proxy(
      new NextRequest("https://upsheru.com/pickup-cetak/1", {
        headers: { authorization: `Bearer ${await createSession(petugasUser)}` },
      })
    );
    expect(petugasPrintRes.status).toBe(307);

    mockGetTenantFromRequest.mockResolvedValue({
      isValid: true,
      isCore: false,
      isPilot: true,
      tenant: { id: "tenant-pilot-upsheru", slug: "upsheru", dbConfig: { isDedicated: false } },
    });
    mockPesananFindUnique.mockResolvedValueOnce({
      id: 99,
      noOrder: "PKP/20261203/9999",
      tenantId: "tenant-pilot-upsheru",
      status: "dibatalkan",
      statusBayar: "belum_bayar",
    });

    const { POST } = await import("../src/app/api/pickup/order/[noOrder]/bayar/route");
    const resCancelledPay = await POST(
      new NextRequest("https://upsheru.com/api/pickup/order/PKP%2F20261203%2F9999/bayar", {
        method: "POST",
        body: JSON.stringify({ metodeBayar: "qris", buktiBayar: "https://upsheru.com/uploads/test.jpg" }),
      }),
      { params: Promise.resolve({ noOrder: "PKP%2F20261203%2F9999" }) }
    );
    expect(resCancelledPay.status).toBe(400);
  });
});
