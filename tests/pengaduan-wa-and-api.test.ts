import { beforeEach, describe, expect, it, vi } from "vitest";

const mockNotifCreates: Array<Record<string, unknown>> = [];
const mockKomplainCreates: Array<Record<string, unknown>> = [];
const mockKomplainUpdates: Array<Record<string, unknown>> = [];
const mockSendWaCalls: Array<{
  phone: string;
  message: string;
  options?: { apiKey?: string };
}> = [];

vi.mock("@/lib/prisma", () => ({
  prisma: {
    pelanggan: {
      findFirst: vi.fn(),
    },
    komplain: {
      findFirst: vi.fn(),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        mockKomplainCreates.push(data);
        return {
          id: 501,
          jenis: data.jenis,
          deskripsi: data.deskripsi,
          status: data.status,
          createdAt: new Date("2026-12-02T10:00:00Z"),
        };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        mockKomplainUpdates.push({ where, data });
        return { id: where.id, ...data };
      }),
    },
    notifikasi: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        mockNotifCreates.push(data);
        return { id: mockNotifCreates.length, ...data };
      }),
    },
    tenantWhatsAppConfig: {
      findUnique: vi.fn(),
    },
    tenantDomain: {
      findUnique: vi.fn(async () => null),
    },
    tenant: {
      findFirst: vi.fn(async () => null),
    },
    tenantMembership: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth", () => ({
  getSession: vi.fn(),
}));

vi.mock("@/lib/audit", () => ({
  logAudit: vi.fn(async () => {}),
}));

vi.mock("@/lib/rate-limit", () => ({
  allowAttempt: vi.fn(async () => true),
  retryAfterSeconds: vi.fn(() => 120),
}));

vi.mock("@/lib/server/media-storage", () => ({
  persistBase64Image: vi.fn(async (val: string | null | undefined) =>
    val && val.startsWith("data:image/") ? "/uploads/tenants/tenant-pilot-upsheru/komplain/test.jpg" : val
  ),
}));

vi.mock("@/lib/tv-token", () => ({
  getDefaultMapToken: vi.fn(() => "maptok123"),
}));

vi.mock("@/lib/komplain-token", () => ({
  generateKomplainToken: vi.fn(() => "kmptok123"),
}));

vi.mock("@/lib/wa", async () => {
  const actual = await vi.importActual<typeof import("@/lib/wa")>("@/lib/wa");
  return {
    ...actual,
    isWaEnabled: vi.fn(() => true),
    kirimWhatsApp: vi.fn(
      async (
        phone: string,
        message: string,
        options?: { apiKey?: string }
      ) => {
        mockSendWaCalls.push({ phone, message, options });
        return { ok: true };
      }
    ),
  };
});

import { encryptCredential } from "@/lib/credential-vault";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { allowAttempt } from "@/lib/rate-limit";
import { persistBase64Image } from "@/lib/server/media-storage";
import { resolveTenantWaApiKey, resolveTenantWaDispatch } from "@/lib/wa";
import { GET, POST } from "@/app/api/publik/pengaduan/route";
import { POST as teruskanPost } from "@/app/api/komplain/teruskan/route";

describe("Pengaduan Publik & WhatsApp End-to-End Security Flow", () => {
  beforeEach(() => {
    mockNotifCreates.length = 0;
    mockKomplainCreates.length = 0;
    mockKomplainUpdates.length = 0;
    mockSendWaCalls.length = 0;
    vi.clearAllMocks();
    vi.mocked(allowAttempt).mockResolvedValue(true);
    delete process.env.PETUGAS_PENGADUAN_PHONE;
  });

  it("rejects spoofed unregistered x-forwarded-host on POST /api/publik/pengaduan", async () => {
    const req = new Request("https://upsheru.com/api/publik/pengaduan", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-host": "evil.attacker.invalid",
        host: "upsheru.com",
      },
      body: JSON.stringify({
        kodePelanggan: "UP-0077",
        jenis: "tidak_diangkut",
        deskripsi: "Sampah belum diangkut dari pagi tadi padahal sudah di depan pagar",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockSendWaCalls).toHaveLength(0);
  });

  it("uses tenant CS WA key (waApiKey2), normalizes altPhone, isolates foto per tenant, and logs tenantId", async () => {
    vi.mocked(prisma.pelanggan.findFirst).mockResolvedValue({
      id: 77,
      nama: "Budi Santoso",
      kodePelanggan: "UP-0077",
      noTelepon: "081211112222",
      alamat: "Jl. Melati No. 5",
      patokanLokasi: "Dekat Pos Ronda",
      latitude: -6.4,
      longitude: 106.8,
      tenantId: "tenant-pilot-upsheru",
      kelurahan: { id: 1, nama: "Cilodong" },
      wilayah: { nama: "RW 03", zonaId: 2, zona: { id: 2, nama: "Zona B", petugas: [] } },
      jadwal: [
        {
          aktif: true,
          rute: {
            nama: "Rute Pagi B",
            kendaraan: { id: 3, nama: "Dump Truck 02", platNomor: "B 9012" },
            petugas: {
              id: 9,
              nama: "Pak Agus",
              noTelepon: "081399990000",
              aktif: true,
            },
          },
        },
      ],
      tagihan: [],
    } as never);

    vi.mocked(prisma.komplain.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.tenantWhatsAppConfig.findUnique).mockResolvedValue({
      tenantId: "tenant-pilot-upsheru",
      autoSendEnabled: true,
      gatewayMode: "dedicated_mitra",
      waApiKey1: encryptCredential("primary-key"),
      waApiKey2: encryptCredential("cs-device-key-2"),
    } as never);

    const samplePng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    const req = new Request("https://upsheru.com/api/publik/pengaduan", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        host: "upsheru.com",
      },
      body: JSON.stringify({
        kodePelanggan: "UP-0077",
        jenis: "tidak_diangkut",
        deskripsi: "Sampah belum diangkut dari pagi tadi padahal sudah di depan pagar",
        noWa: "0857-8888-9999",
        foto: samplePng,
      }),
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.ok).toBe(true);
    expect(body.notifPetugas).toBe(true);
    expect(body.notifWarga).toBe(true);
    expect(persistBase64Image).toHaveBeenCalledWith(samplePng, "komplain", "tenant-pilot-upsheru");

    expect(mockSendWaCalls).toHaveLength(3);
    expect(mockSendWaCalls[0].phone).toBe("081399990000");
    expect(mockSendWaCalls[0].message).toContain("085788889999");
    expect(mockSendWaCalls[0].message).toContain("https://upsheru.com/k/501");
    expect(mockSendWaCalls[0].options?.apiKey).toBe("cs-device-key-2");

    expect(mockSendWaCalls[1].phone).toBe("081211112222");
    expect(mockSendWaCalls[2].phone).toBe("085788889999");

    // Stored tanggapan does not expose raw altPhone on public lookup
    expect(String(mockKomplainCreates[0].tanggapan || "")).not.toContain("085788889999");
    expect(mockNotifCreates).toHaveLength(3);
    expect(mockNotifCreates.every((n) => n.tenantId === "tenant-pilot-upsheru")).toBe(true);
  });

  it("isolates non-pilot tenant branding, URL, and rejects global PETUGAS_PENGADUAN_PHONE leak", async () => {
    process.env.PETUGAS_PENGADUAN_PHONE = "089900001111";

    vi.mocked(prisma.pelanggan.findFirst).mockResolvedValue({
      id: 88,
      nama: "Siti Aminah",
      kodePelanggan: "MT-0088",
      noTelepon: "081299998888",
      alamat: "Jl. Anggrek No. 1",
      patokanLokasi: null,
      latitude: null,
      longitude: null,
      tenantId: "tenant-mitra-test",
      kelurahan: null,
      wilayah: null,
      jadwal: [],
      tagihan: [],
    } as never);
    vi.mocked(prisma.komplain.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.tenantWhatsAppConfig.findUnique).mockResolvedValue({
      tenantId: "tenant-mitra-test",
      autoSendEnabled: true,
      gatewayMode: "dedicated_mitra",
      waApiKey2: encryptCredential("mitra-cs-key"),
    } as never);

    const req = new Request("https://mitra-test.vercel.app/api/publik/pengaduan", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        host: "mitra-test.vercel.app",
      },
      body: JSON.stringify({
        kodePelanggan: "MT-0088",
        jenis: "lainnya",
        deskripsi: "Bak sampah retak butuh penggantian di depan rumah",
        noWa: "120363430666@g.us",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    // Group JID noWa rejected + global PETUGAS_PENGADUAN_PHONE NOT notified -> only citizen receives confirmation
    expect(mockSendWaCalls).toHaveLength(1);
    expect(mockSendWaCalls[0].phone).toBe("081299998888");
    expect(mockSendWaCalls[0].options?.apiKey).toBe("mitra-cs-key");
    expect(mockSendWaCalls[0].message).toContain("https://mitra-test.vercel.app/pengaduan");
    expect(mockSendWaCalls[0].message).not.toContain("upsheru.com");
    expect(mockSendWaCalls[0].message).not.toContain("UPS HERU");
  });

  it("rejects invalid or oversized foto payloads with 400", async () => {
    const baseBody = {
      kodePelanggan: "UP-0077",
      jenis: "tidak_diangkut",
      deskripsi: "Sampah menumpuk dan berbau tidak sedap sejak kemarin",
    };

    const resExternal = await POST(
      new Request("https://upsheru.com/api/publik/pengaduan", {
        method: "POST",
        headers: { "Content-Type": "application/json", host: "upsheru.com" },
        body: JSON.stringify({ ...baseBody, foto: "https://evil.com/payload.png" }),
      })
    );
    expect(resExternal.status).toBe(400);

    const resHuge = await POST(
      new Request("https://upsheru.com/api/publik/pengaduan", {
        method: "POST",
        headers: { "Content-Type": "application/json", host: "upsheru.com" },
        body: JSON.stringify({
          ...baseBody,
          foto: "data:image/jpeg;base64," + "A".repeat(2_800_005),
        }),
      })
    );
    expect(resHuge.status).toBe(400);
  });

  it("never falls back to encrypted ciphertext, fails closed on DB errors for non-pilot, or ignores autoSendEnabled", async () => {
    // 1. Malformed "enc:corrupt" (non-4-part where real decryptCredential returns input verbatim)
    vi.mocked(prisma.tenantWhatsAppConfig.findUnique).mockResolvedValueOnce({
      tenantId: "tenant-mitra-test",
      autoSendEnabled: true,
      gatewayMode: "dedicated_mitra",
      waApiKey1: "enc:corrupt",
      waApiKey2: "enc:corrupt",
    } as never);
    const malformed = await resolveTenantWaDispatch("tenant-mitra-test", "cs");
    expect(malformed.apiKey).toBeUndefined();
    expect(malformed.autoSend).toBe(false);

    // 2. Corrupted 4-part GCM payload
    vi.mocked(prisma.tenantWhatsAppConfig.findUnique).mockResolvedValueOnce({
      tenantId: "tenant-mitra-test",
      autoSendEnabled: true,
      gatewayMode: "dedicated_mitra",
      waApiKey1: "enc:aa:bb:cc",
      waApiKey2: "enc:aa:bb:cc",
    } as never);
    const corrupted4Part = await resolveTenantWaDispatch("tenant-mitra-test", "cs");
    expect(corrupted4Part.apiKey).toBeUndefined();
    expect(corrupted4Part.autoSend).toBe(false);

    // 3. DB query failure on non-pilot fails closed
    vi.mocked(prisma.tenantWhatsAppConfig.findUnique).mockRejectedValueOnce(new Error("DB timeout"));
    const dbErrNonPilot = await resolveTenantWaDispatch("tenant-mitra-test", "cs");
    expect(dbErrNonPilot.autoSend).toBe(false);
    expect(dbErrNonPilot.apiKey).toBeUndefined();

    // 4. Respects autoSendEnabled: false
    vi.mocked(prisma.tenantWhatsAppConfig.findUnique).mockResolvedValueOnce({
      tenantId: "tenant-pilot-upsheru",
      autoSendEnabled: false,
      gatewayMode: "dedicated_mitra",
      waApiKey2: encryptCredential("valid-key"),
    } as never);
    const pausedKey = await resolveTenantWaApiKey("tenant-pilot-upsheru", "cs");
    expect(pausedKey).toBeUndefined();
  });

  it("masks customer name and varied phone formats inside tanggapan, and rate limits GET /api/publik/pengaduan", async () => {
    vi.mocked(prisma.komplain.findFirst).mockResolvedValue({
      id: 501,
      jenis: "tidak_diangkut",
      deskripsi: "Sampah menumpuk",
      status: "proses",
      tanggapan: "Diteruskan ke 081234567890, alt 0812345678 dan 0812-3456-7890",
      createdAt: new Date("2026-12-02T10:00:00Z"),
      pelanggan: {
        id: 77,
        nama: "Budi Santoso",
        kodePelanggan: "UP-0077",
      },
    } as never);

    const resOk = await GET(
      new Request("https://upsheru.com/api/publik/pengaduan?telp=%23KMP-501", {
        headers: { host: "upsheru.com" },
      })
    );
    const jsonOk = await resOk.json();
    expect(resOk.status).toBe(200);
    expect(jsonOk.nama).not.toBe("Budi Santoso");
    expect(jsonOk.nama).toContain("Bu");
    expect(jsonOk.komplain).toHaveLength(1);
    expect(jsonOk.komplain[0].tanggapan).not.toContain("081234567890");
    expect(jsonOk.komplain[0].tanggapan).not.toContain("0812345678");
    expect(jsonOk.komplain[0].tanggapan).not.toContain("0812-3456-7890");
    expect(jsonOk.komplain[0].tanggapan).toContain("0812-xxxx-7890");
    expect(jsonOk.komplain[0].tanggapan).toContain("0812-xxxx-678");

    vi.mocked(allowAttempt).mockResolvedValueOnce(false);
    const resLimited = await GET(
      new Request("https://upsheru.com/api/publik/pengaduan?telp=081211112222", {
        headers: { host: "upsheru.com" },
      })
    );
    expect(resLimited.status).toBe(429);
  });

  it("enforces tenant ownership, integer ID, and safe baseUrl in POST /api/komplain/teruskan", async () => {
    vi.mocked(getSession).mockResolvedValue({
      id: 10,
      email: "admin@upsheru.com",
      nama: "Admin",
      role: "admin",
    } as never);
    vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue({
      id: 1,
      userId: 10,
      tenantId: "tenant-pilot-upsheru",
      role: "admin",
      aktif: true,
    } as never);

    // 1. Spoofed host -> rejected (421)
    const resBadHost = await teruskanPost(
      new Request("https://upsheru.com/api/komplain/teruskan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-host": "evil.attacker.invalid",
        },
        body: JSON.stringify({ komplainId: 501, targetPhone: "081399990000" }),
      })
    );
    expect(resBadHost.status).toBe(421);

    // 2. Invalid komplainId -> 400
    const resBadId = await teruskanPost(
      new Request("https://upsheru.com/api/komplain/teruskan", {
        method: "POST",
        headers: { "Content-Type": "application/json", host: "upsheru.com" },
        body: JSON.stringify({ komplainId: "abc", targetPhone: "081399990000" }),
      })
    );
    expect(resBadId.status).toBe(400);

    // 3. Cross-tenant complaint (not returned by tenant-scoped findFirst) -> 404
    vi.mocked(prisma.komplain.findFirst).mockResolvedValueOnce(null);
    const resCrossTenant = await teruskanPost(
      new Request("https://upsheru.com/api/komplain/teruskan", {
        method: "POST",
        headers: { "Content-Type": "application/json", host: "upsheru.com" },
        body: JSON.stringify({ komplainId: 999, targetPhone: "081399990000" }),
      })
    );
    expect(resCrossTenant.status).toBe(404);

    // 4. Valid same-tenant dispatch -> uses CS device & safe upsheru.com URL
    vi.mocked(prisma.komplain.findFirst).mockResolvedValueOnce({
      id: 501,
      jenis: "tidak_diangkut",
      deskripsi: "Sampah menumpuk",
      foto: null,
      status: "baru",
      tanggapan: null,
      tenantId: "tenant-pilot-upsheru",
      createdAt: new Date("2026-12-02T10:00:00Z"),
      pelanggan: {
        id: 77,
        nama: "Budi",
        alamat: "Jl. Melati",
        noTelepon: "081211112222",
        kodePelanggan: "UP-0077",
        latitude: -6.4,
        longitude: 106.8,
        patokanLokasi: null,
        rtRw: null,
        kelurahan: null,
        wilayah: null,
      },
    } as never);
    vi.mocked(prisma.tenantWhatsAppConfig.findUnique).mockResolvedValueOnce({
      tenantId: "tenant-pilot-upsheru",
      autoSendEnabled: true,
      waApiKey2: encryptCredential("cs-key-teruskan"),
    } as never);

    const resOk = await teruskanPost(
      new Request("https://upsheru.com/api/komplain/teruskan", {
        method: "POST",
        headers: { "Content-Type": "application/json", host: "upsheru.com" },
        body: JSON.stringify({
          komplainId: 501,
          targetPhone: "081399990000",
          targetName: "Pak Agus",
        }),
      })
    );
    const bodyOk = await resOk.json();
    expect(resOk.status).toBe(200);
    expect(bodyOk.statusGateway).toBe("terkirim");
    expect(bodyOk.pesan).toContain("https://upsheru.com/k/501");
    expect(mockSendWaCalls[0].options?.apiKey).toBe("cs-key-teruskan");
    expect(mockNotifCreates[0].tenantId).toBe("tenant-pilot-upsheru");
  });
});
