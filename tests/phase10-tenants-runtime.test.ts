import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authLib from "@/lib/auth";
import { createSyntheticSeedData } from "@/lib/demo/synthetic-seed";
import { prisma } from "@/lib/prisma";
import { GET as getTenantsList } from "@/app/api/core/tenants/route";
import { GET as getTenantDetail } from "@/app/api/core/tenants/[id]/route";
import { GET as getTenantSettings } from "@/app/api/core/tenants/[id]/settings/route";
import {
  TenantListItemSchema,
  formatTenantTypeLabel,
  formatUnderscoreLabel,
  getTenantInitials,
  getTenantStatusMeta,
  normalizeTenantItem,
  parseTenantListApiResponse,
  toSafeUserErrorMessage,
} from "@/lib/tenant/contract";

describe("Phase 10 Mitra Runtime & API Contract", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes missing/null/empty tenant properties without throwing", () => {
    const missingTipe = normalizeTenantItem({
      id: "tenant-demo-cinere",
      slug: "mitra-cinere",
      namaMitra: "Mitra Asri Cinere (Demo)",
      primaryDomain: "cinere.wastepay.demo.invalid",
      domains: [null, "cinere.wastepay.demo.invalid", 123],
      status: undefined,
      dbType: "shared_db",
      isBuiltin: false,
    });

    expect(missingTipe).not.toBeNull();
    expect(missingTipe!.tipe).toBe("tps3r");
    expect(missingTipe!.status).toBe("aktif");
    expect(missingTipe!.domains).toEqual(["cinere.wastepay.demo.invalid"]);
    expect(formatTenantTypeLabel(missingTipe!.tipe)).toBe("TPS 3R");

    expect(formatTenantTypeLabel(undefined)).toBe("Pengelola");
    expect(formatTenantTypeLabel(null)).toBe("Pengelola");
    expect(formatTenantTypeLabel("")).toBe("Pengelola");
    expect(formatTenantTypeLabel("bank_sampah")).toBe("Bank Sampah");
    expect(formatTenantTypeLabel("custom_operator")).toBe("custom operator");

    expect(getTenantInitials(undefined)).toBe("MT");
    expect(getTenantInitials("")).toBe("MT");
    expect(getTenantInitials("Mitra Hijau")).toBe("MI");

    expect(formatUnderscoreLabel(undefined)).toBe("-");
    expect(formatUnderscoreLabel(null, "Umum")).toBe("Umum");
    expect(formatUnderscoreLabel("rumah_tangga")).toBe("rumah tangga");

    expect(getTenantStatusMeta("suspend").label).toBe("suspend");
    expect(getTenantStatusMeta("suspend").dotClass).toContain("bg-rose-500");
    expect(getTenantStatusMeta(null).label).toBe("nonaktif");
  });

  it("rejects null, empty, and malformed tenant API payloads without fabricating fake records", () => {
    expect(parseTenantListApiResponse(null)).toEqual({
      ok: false,
      error: "Format respons daftar mitra tidak valid.",
    });
    expect(parseTenantListApiResponse({ success: false, error: "Akses ditolak" })).toEqual({
      ok: false,
      error: "Akses ditolak",
    });
    expect(parseTenantListApiResponse({ success: true, tenants: "invalid" })).toEqual({
      ok: false,
      error: "Data daftar mitra gagal dimuat dari server.",
    });

    const mixed = parseTenantListApiResponse({
      success: true,
      tenants: [
        null,
        { id: "", slug: "" },
        { id: "t-1", slug: "s-1", namaMitra: null, tipe: undefined, primaryDomain: "" },
      ],
    });
    expect(mixed.ok).toBe(true);
    if (mixed.ok) {
      expect(mixed.skippedCount).toBe(2);
      expect(mixed.tenants).toHaveLength(1);
      expect(mixed.tenants[0].namaMitra).toBe("s-1");
      expect(mixed.tenants[0].tipe).toBe("tps3r");
      expect(mixed.tenants[0].primaryDomain).toBe("s-1.wastepay.id");
    }
  });

  it("sanitizes raw TypeError and internal errors for user display", () => {
    expect(
      toSafeUserErrorMessage(
        new TypeError("Cannot read properties of undefined (reading 'replace')"),
        "Daftar mitra belum dapat dimuat."
      )
    ).toBe("Daftar mitra belum dapat dimuat.");
    expect(toSafeUserErrorMessage("Prisma P2021 table missing", "Server error")).toBe("Server error");
    expect(toSafeUserErrorMessage("Kuota kecamatan penuh", "Fallback")).toBe("Kuota kecamatan penuh");
  });

  it("ensures synthetic demo seed Tenant rows align with Prisma schema requirements", () => {
    const seed = createSyntheticSeedData();
    expect(seed.Tenant.length).toBeGreaterThanOrEqual(3);

    for (const row of seed.Tenant) {
      expect(typeof row.id).toBe("string");
      expect(row.id.length).toBeGreaterThan(0);
      expect(typeof row.slug).toBe("string");
      expect(row.slug.length).toBeGreaterThan(0);
      expect(typeof row.namaMitra).toBe("string");
      expect(row.namaMitra.length).toBeGreaterThan(0);
      expect(typeof row.tipePengelola).toBe("string");
      expect(["tps3r", "bank_sampah", "pengepul", "swasta", "dlh"]).toContain(row.tipePengelola);
      expect(typeof row.status).toBe("string");
      expect(typeof row.kota).toBe("string");
      expect(typeof row.kecamatanUtama).toBe("string");
      expect(typeof row.provinsi).toBe("string");
      expect(typeof row.penanggungJawab).toBe("string");
    }
  });

  it("enforces superadmin-only access on GET /api/core/tenants and denies cross-tenant admin reads", async () => {
    vi.spyOn(authLib, "getSession").mockResolvedValueOnce(null);
    const unauthRes = await getTenantsList(new Request("http://localhost:3000/api/core/tenants"));
    expect(unauthRes.status).toBe(401);

    vi.spyOn(authLib, "getSession").mockResolvedValueOnce({
      id: 2,
      role: "admin",
      username: "admin_sawangan",
      tenantId: "tenant-demo-sawangan",
    } as any);
    const adminRes = await getTenantsList(new Request("http://localhost:3000/api/core/tenants"));
    expect(adminRes.status).toBe(403);

    vi.spyOn(authLib, "getSession").mockResolvedValueOnce({
      id: 2,
      role: "admin",
      username: "admin_sawangan",
      tenantId: "tenant-demo-sawangan",
    } as any);
    const crossTenantRes = await getTenantDetail(
      new Request("http://localhost:3000/api/core/tenants/tenant-demo-cinere"),
      { params: Promise.resolve({ id: "tenant-demo-cinere" }) }
    );
    expect(crossTenantRes.status).toBe(403);
  });

  it("returns schema-validated tenant objects with non-undefined tipe on GET /api/core/tenants", async () => {
    vi.spyOn(authLib, "getSession").mockResolvedValue({
      id: 1,
      role: "superadmin",
      username: "superadmin",
      tenantId: "tenant-core-o2w",
    } as any);

    vi.spyOn(prisma.tenant, "findMany").mockResolvedValue([
      {
        id: "tenant-demo-cinere",
        slug: "mitra-cinere",
        namaMitra: "Mitra Asri Cinere (Demo)",
        tipePengelola: undefined as unknown as string,
        customDomain: null,
        subdomain: "cinere.wastepay.demo.invalid",
        domains: [],
        status: "suspend",
        dbConnectionString: null,
        kota: "Kota Depok",
        kecamatanUtama: "Cinere",
        paketLangganan: "starter",
      },
    ] as any);

    const res = await getTenantsList(new Request("http://localhost:3000/api/core/tenants"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.tenants)).toBe(true);

    const cinere = body.tenants.find((t: any) => t.id === "tenant-demo-cinere");
    expect(cinere).toBeDefined();
    expect(cinere.tipe).toBe("tps3r");

    for (const t of body.tenants) {
      const check = TenantListItemSchema.safeParse(t);
      expect(check.success).toBe(true);
      expect(typeof t.tipe).toBe("string");
      expect(() => formatTenantTypeLabel(t.tipe)).not.toThrow();
    }
  });

  it("returns 500 error instead of fabricating fake success when database fails on GET /api/core/tenants", async () => {
    vi.spyOn(authLib, "getSession").mockResolvedValue({
      id: 1,
      role: "superadmin",
      username: "superadmin",
      tenantId: "tenant-core-o2w",
    } as any);
    vi.spyOn(prisma.tenant, "findMany").mockRejectedValue(new Error("DB connection lost"));

    const res = await getTenantsList(new Request("http://localhost:3000/api/core/tenants"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Gagal mengambil daftar tenant.");
    expect(body.error).not.toContain("DB connection lost");
  });

  it("validates Mitra settings/detail contract (alamat, tipePengelola, config) and enforces cross-tenant denial", async () => {
    vi.spyOn(authLib, "getSession").mockResolvedValueOnce({
      id: 2,
      role: "admin",
      username: "admin_sawangan",
      tenantId: "tenant-demo-sawangan",
    } as any);

    vi.spyOn(prisma.tenant, "findFirst").mockResolvedValueOnce({
      id: "tenant-demo-cinere",
      slug: "mitra-cinere",
      namaMitra: "Mitra Asri Cinere (Demo)",
      alamat: "Jl. Simulasi Cinere No. 5",
      kota: "Kota Depok",
      tipePengelola: "tps3r",
      status: "suspend",
      paketLangganan: "starter",
    } as any);

    const forbiddenRes = await getTenantSettings(
      new Request("http://localhost:3000/api/core/tenants/tenant-demo-cinere/settings"),
      { params: Promise.resolve({ id: "tenant-demo-cinere" }) }
    );
    expect(forbiddenRes.status).toBe(403);

    vi.spyOn(authLib, "getSession").mockResolvedValueOnce({
      id: 1,
      role: "superadmin",
      username: "superadmin",
      tenantId: "tenant-core-o2w",
    } as any);

    vi.spyOn(prisma.tenant, "findFirst").mockResolvedValueOnce({
      id: "tenant-demo-cinere",
      slug: "mitra-cinere",
      namaMitra: "Mitra Asri Cinere (Demo)",
      alamat: "Jl. Simulasi Cinere No. 5",
      kota: null,
      tipePengelola: null,
      status: null,
      paketLangganan: null,
      customDomain: null,
      fiturAktif: JSON.stringify({ retribusiSampah: true }),
      waConfig: { id: "wa-1", tenantId: "tenant-demo-cinere" },
      quotaUsage: { id: "q-1", tenantId: "tenant-demo-cinere" },
      paymentConfig: { id: 3, tenantId: "tenant-demo-cinere" },
    } as any);

    const okRes = await getTenantSettings(
      new Request("http://localhost:3000/api/core/tenants/tenant-demo-cinere/settings"),
      { params: Promise.resolve({ id: "tenant-demo-cinere" }) }
    );
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.success).toBe(true);
    expect(body.tenant.alamat).toBe("Jl. Simulasi Cinere No. 5");
    expect(body.tenant.tipePengelola).toBe("tps3r");
    expect(body.tenant.status).toBe("aktif");
    expect(body.tenant.kota).toBe("Kota Depok");
  });
});
