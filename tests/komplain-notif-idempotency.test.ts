import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";

const mockKomplainStore = new Map<
  number,
  {
    id: number;
    pelangganId: number;
    status: string;
    tanggapan: string | null;
    foto: string | null;
    tenantId: string | null;
    pelanggan: { id: number; nama: string; noTelepon: string | null };
  }
>();

const mockNotifikasiStore: Array<{
  id: number;
  tipe: string;
  judul: string;
  pesan: string;
  penerima: string;
  status: string;
  pelangganId: number | null;
  createdAt: Date;
}> = [];

vi.mock("@/lib/prisma", () => ({
  prisma: {
    komplain: {
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => {
        const rec = mockKomplainStore.get(where.id);
        return rec ? { ...rec, pelanggan: { ...rec.pelanggan } } : null;
      }),
      // SEC-14: query di-scope tenant. `where` kini berisi { id, tenantId } atau
      // { id, AND: [{ OR: [...] }] } untuk pilot. Mock hanya perlu mengambil id.
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const id = Number(where.id);
        const rec = mockKomplainStore.get(id);
        return rec ? { ...rec, pelanggan: { ...rec.pelanggan } } : null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        const rec = mockKomplainStore.get(where.id);
        if (!rec) throw new Error("Not found");
        Object.assign(rec, data);
        return { ...rec, pelanggan: { ...rec.pelanggan } };
      }),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: number; status?: { not?: string } };
          data: Record<string, unknown>;
        }) => {
          const rec = mockKomplainStore.get(Number(where.id));
          // DEBUG
          if (!rec) return { count: 0 };
          if (where.status?.not && rec.status === where.status.not) {
            return { count: 0 };
          }
          Object.assign(rec, data);
          return { count: 1 };
        }
      ),
    },
    notifikasi: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return (
          mockNotifikasiStore.find(
            (n) =>
              n.tipe === where.tipe &&
              n.status === where.status &&
              (!Array.isArray(where.OR) ||
                where.OR.some((cond: Record<string, unknown>) => cond.judul === n.judul))
          ) || null
        );
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: mockNotifikasiStore.length + 1,
          tipe: String(data.tipe),
          judul: String(data.judul),
          pesan: String(data.pesan),
          penerima: String(data.penerima),
          status: String(data.status),
          pelangganId: (data.pelangganId as number | null) ?? null,
          createdAt: new Date(),
        };
        mockNotifikasiStore.push(row);
        return row;
      }),
    },
  },
}));

vi.mock("@/lib/wa", async () => {
  const actual = await vi.importActual<typeof import("@/lib/wa")>("@/lib/wa");
  return {
    ...actual,
    isWaEnabled: vi.fn(() => true),
    kirimWhatsApp: vi.fn(async () => ({ ok: true })),
  };
});

vi.mock("@/lib/auth", () => ({
  getSession: vi.fn(async () => ({ id: 1, nama: "Admin", role: "admin", email: "admin-at-test-synthetic" })),
}));

vi.mock("@/lib/audit", () => ({
  logAudit: vi.fn(async () => {}),
}));

vi.mock("@/lib/server/media-storage", () => ({
  persistBase64Image: vi.fn(async () => null),
}));

vi.mock("@/lib/rate-limit", () => ({
  allowAttempt: vi.fn(async () => true),
  retryAfterSeconds: vi.fn(() => 60),
}));

vi.mock("@/lib/komplain-token", () => ({
  verifyKomplainToken: vi.fn(() => true),
}));

// SEC-14: komplain-sync kini wajib sesi + tenant context, bukan PIN statis.
// `@/lib/tenant` adalah barrel; mock harus mempertahankan ekspor lain
// (KNOWN_TENANTS, getAllCachedTenants) yang dipakai komplain-notif.
vi.mock("@/lib/tenant", async () => {
  const isolation = await vi.importActual<typeof import("../src/lib/tenant/isolation")>(
    "../src/lib/tenant/isolation"
  );
  const config = await vi.importActual<typeof import("../src/lib/tenant/config")>(
    "../src/lib/tenant/config"
  );
  return {
    ...isolation,
    KNOWN_TENANTS: config.KNOWN_TENANTS,
    getAllCachedTenants: config.getAllCachedTenants,
    requireTenantContext: vi.fn(async () => ({
      success: true as const,
      context: {
        tenantId: "tenant-pilot-upsheru",
        tenantSlug: "upsheru",
        isCore: false,
        isPilot: true,
        isDedicatedDb: false,
        role: "petugas",
        user: { id: 1, nama: "Petugas", role: "petugas", email: "p-at-test-synthetic", tenantId: "tenant-pilot-upsheru" },
      },
    })),
  };
});

import { POST as komplainSyncPost } from "@/app/api/publik/komplain-sync/route";
import { PUT as komplainPut } from "@/app/api/komplain/[id]/route";
import { POST as pengaduanSelesaiPost } from "@/app/api/publik/pengaduan/selesai/route";
import { kirimNotifUpdateKomplainPelanggan } from "@/lib/server/komplain-notif";
import { kirimWhatsApp } from "@/lib/wa";

describe("Idempotensi Notifikasi WA Pembaruan Status Pengaduan", () => {
  beforeEach(() => {
    mockKomplainStore.clear();
    mockNotifikasiStore.length = 0;
    vi.clearAllMocks();

    vi.spyOn(fs, "existsSync").mockReturnValue(false);
    vi.spyOn(fs, "mkdirSync").mockImplementation(() => undefined);
    vi.spyOn(fs, "writeFileSync").mockImplementation(() => undefined);

    mockKomplainStore.set(237, {
      id: 237,
      pelangganId: 12,
      status: "diproses",
      tanggapan: null,
      foto: null,
      tenantId: null,
      pelanggan: {
        id: 12,
        nama: "Ibu Rida / C12 Tabroni",
        noTelepon: "0000000001",
      },
    });
  });

  it("komplain-sync hanya mengirim WA 1 kali meskipun payload selesai dikirim ulang 4 kali berturut-turut", async () => {
    for (let i = 0; i < 4; i++) {
      const req = new Request("https://upsheru.com/api/publik/komplain-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updates: {
            "237": {
              status: "selesai",
              tanggapan: "Sudah diambil",
              note: "Sudah diambil",
              isDone: true,
            },
          },
        }),
      });
      const res = await komplainSyncPost(req);
      expect(res.status).toBe(200);
    }

    expect(kirimWhatsApp).toHaveBeenCalledTimes(1);
    expect(mockNotifikasiStore).toHaveLength(1);
    expect(mockNotifikasiStore[0].tipe).toBe("komplain_selesai");
    expect(mockKomplainStore.get(237)?.status).toBe("selesai");
  });

  it("komplain-sync tidak menurunkan status selesai kembali ke diproses dari cache offline lama", async () => {
    mockKomplainStore.get(237)!.status = "selesai";

    const req = new Request("https://upsheru.com/api/publik/komplain-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        updates: {
          "237": {
            status: "proses",
            tanggapan: "Sedang OTW",
          },
        },
      }),
    });

    const res = await komplainSyncPost(req);
    expect(res.status).toBe(200);
    expect(mockKomplainStore.get(237)?.status).toBe("selesai");
    expect(kirimWhatsApp).not.toHaveBeenCalled();
  });

  it("PUT /api/komplain/[id] tidak mengirim WA ganda saat double-submit atau edit tanggapan pada tiket selesai", async () => {
    const makeReq = (body: Record<string, unknown>) =>
      new Request("https://upsheru.com/api/komplain/237", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    // 1. Pertama kali ubah ke selesai -> kirim WA 1x
    const res1 = await komplainPut(makeReq({ status: "selesai", tanggapan: "Sudah diambil" }), {
      params: Promise.resolve({ id: "237" }),
    });
    expect(res1.status).toBe(200);

    // 2. Submit kedua (double click / edit catatan) -> TIDAK kirim WA lagi
    const res2 = await komplainPut(makeReq({ status: "selesai", tanggapan: "Sudah diambil bersih" }), {
      params: Promise.resolve({ id: "237" }),
    });
    expect(res2.status).toBe(200);

    expect(kirimWhatsApp).toHaveBeenCalledTimes(1);
    expect(mockKomplainStore.get(237)?.tanggapan).toBe("Sudah diambil bersih");
  });

  it("PUT /api/komplain/[id] tidak mengirim WA jika status 'diproses' disimpan ulang sebagai 'proses'", async () => {
    const req = new Request("https://upsheru.com/api/komplain/237", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "diproses", tanggapan: "Catatan admin" }),
    });
    const res = await komplainPut(req, { params: Promise.resolve({ id: "237" }) });
    expect(res.status).toBe(200);
    expect(kirimWhatsApp).not.toHaveBeenCalled();
  });

  it("POST /api/publik/pengaduan/selesai tahan race condition paralel (hanya 1x kirim WA)", async () => {
    const makeReq = () =>
      new Request("https://upsheru.com/api/publik/pengaduan/selesai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: 237, token: "validtoken123456", catatan: "Sudah diambil" }),
      });

    const [r1, r2] = await Promise.all([pengaduanSelesaiPost(makeReq()), pengaduanSelesaiPost(makeReq())]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(kirimWhatsApp).toHaveBeenCalledTimes(1);
  });

  it("kirimNotifUpdateKomplainPelanggan melewati pengiriman jika log Notifikasi selesai sudah tercatat terkirim", async () => {
    const first = await kirimNotifUpdateKomplainPelanggan({
      tiketId: 237,
      pelangganId: 12,
      namaPelanggan: "Ibu Rida",
      noTelepon: "0000000001",
      status: "selesai",
      tanggapan: "Sudah diambil",
    });
    const second = await kirimNotifUpdateKomplainPelanggan({
      tiketId: 237,
      pelangganId: 12,
      namaPelanggan: "Ibu Rida",
      noTelepon: "0000000001",
      status: "selesai",
      tanggapan: "Sudah diambil",
    });

    expect(first.sent).toBe(true);
    expect(second.sent).toBe(false);
    expect(second.skipped).toBe(true);
    expect(kirimWhatsApp).toHaveBeenCalledTimes(1);
  });
});
