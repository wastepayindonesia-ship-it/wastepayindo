import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regresi SEC-06 / SEC-12 / SEC-13.
 *
 *  - SEC-13: `assertTenantOwnership` dulu meloloskan record ber-`tenantId` NULL
 *    untuk tenant mana pun (`record.tenantId && ...`). Sekarang default menolak,
 *    dan hanya pilot yang boleh memakai `allowLegacyNull`.
 *  - SEC-06: `estateScope` kini diturunkan dari role efektif + estateId
 *    membership. `estateId` NULL tidak otomatis berarti "semua estate".
 *  - SEC-12: `withAuthorizedTenant` menolak tenantId kosong dan mengikat
 *    konteks pada transaksi (transaksi-lokal, tidak bocor ke request lain).
 */

const mockPrisma = vi.hoisted(() => ({
  tenantMembership: { findUnique: vi.fn() },
  user: { findUnique: vi.fn() },
}));

vi.mock("../src/lib/prisma", () => ({ prisma: mockPrisma }));

// D1: akses identitas kini melalui `@/lib/server/identity-store`, yang memakai
// client database khusus per-role. Test mengarahkan seluruh client ke mock yang
// sama agar asersi lama (yang menguji query) tetap valid.
vi.mock("@/lib/db/clients", () => {
  const client = mockPrisma;
  return {
    identityPrisma: client,
    runtimePrisma: client,
    corePrisma: client,
    workerPrisma: client,
    getIdentityPrisma: () => client,
    getRuntimePrisma: () => client,
    getCorePrisma: () => client,
    getWorkerPrisma: () => client,
  };
});

const mockGetSession = vi.fn();
vi.mock("../src/lib/auth", () => ({ getSession: (...a: unknown[]) => mockGetSession(...a) }));

vi.mock("../src/lib/tenant/server-resolver", () => ({
  resolveTenantWithDbFallback: vi.fn().mockResolvedValue({
    isValid: true,
    isCore: false,
    isPilot: false,
    currentHost: "mitra-b.test",
    tenant: {
      id: "tenant-b",
      slug: "mitra-b",
      namaMitra: "Mitra B",
      tipe: "mitra_mandiri",
      domains: ["mitra-b.test"],
      primaryDomain: "mitra-b.test",
      branding: { namaMitra: "Mitra B", tagline: "" },
      dbConfig: { isDedicated: false },
      status: "aktif",
      fitur: {
        retribusiSampah: true,
        tabunganSampah: true,
        jemputSampah: true,
        jualOfftaker: true,
        qrisDuitku: true,
        whatsappNotif: true,
      },
    },
  }),
  resolveTenantByIdWithDbFallback: vi.fn(),
  dbTenantToConfig: vi.fn(),
}));

vi.mock("../src/lib/tenant/db-manager", () => ({
  getTenantDb: vi.fn().mockReturnValue({}),
}));

const isolationModule = await import("../src/lib/tenant/isolation");
const assertTenantOwnership: typeof isolationModule.assertTenantOwnership =
  isolationModule.assertTenantOwnership;
const requireTenantId = isolationModule.requireTenantId;
const TenantIsolationError = isolationModule.TenantIsolationError;
const { requireTenantContext } = await import("../src/lib/tenant/context-service");
const { withAuthorizedTenant } = await import("../src/lib/tenant/rls-client");

describe("SEC-13: assertTenantOwnership menolak record tanpa tenantId", () => {
  it("record tenantId NULL ditolak (bukan dianggap milik semua tenant)", () => {
    expect(() =>
      assertTenantOwnership({ id: 1, tenantId: null }, "tenant-a", "Pelanggan")
    ).toThrow(TenantIsolationError);
  });

  it("record tenantId NULL tetap boleh untuk pilot dengan allowLegacyNull", () => {
    expect(() =>
      assertTenantOwnership({ id: 1, tenantId: null }, "tenant-pilot", "Pelanggan", true)
    ).not.toThrow();
  });

  it("record milik tenant lain ditolak 403", () => {
    try {
      assertTenantOwnership({ id: 1, tenantId: "tenant-b" }, "tenant-a", "Pelanggan");
      throw new Error("seharusnya melempar");
    } catch (err) {
      expect(err).toBeInstanceOf(TenantIsolationError);
      expect((err as InstanceType<typeof TenantIsolationError>).status).toBe(403);
    }
  });

  it("record milik tenant sendiri lolos", () => {
    expect(() =>
      assertTenantOwnership({ id: 1, tenantId: "tenant-a" }, "tenant-a", "Pelanggan")
    ).not.toThrow();
  });

  it("requireTenantId menolak string kosong", () => {
    expect(() => requireTenantId("")).toThrow(TenantIsolationError);
    expect(() => requireTenantId("   ")).toThrow(TenantIsolationError);
    expect(() => requireTenantId(null)).toThrow(TenantIsolationError);
    expect(requireTenantId("tenant-a")).toBe("tenant-a");
  });
});

describe("SEC-06: estateScope diturunkan dari role efektif + membership", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const session = (role = "admin") => ({
    id: 7,
    email: "u-at-test-synthetic",
    nama: "User",
    role,
    tenantId: "tenant-b",
  });

  const membership = (role: string, estateId: number | null = null) => ({
    id: 1,
    userId: 7,
    tenantId: "tenant-b",
    role,
    aktif: true,
    estateId,
  });

  async function ctxFor(role: string, estateId: number | null) {
    mockGetSession.mockResolvedValue(session(role));
    mockPrisma.tenantMembership.findUnique.mockResolvedValue(membership(role, estateId));
    const res = await requireTenantContext(new Request("https://mitra-b.test/api/x"), "petugas");
    if (!res.success) throw new Error(`expected success, got ${res.status}`);
    return res.context;
  }

  it("admin → tenant_all", async () => {
    const ctx = await ctxFor("admin", null);
    expect(ctx.estateScope).toBe("tenant_all");
    expect(ctx.estateId).toBeNull();
  });

  it("kasir dengan estateId → single_estate", async () => {
    const ctx = await ctxFor("kasir", 12);
    expect(ctx.estateScope).toBe("single_estate");
    expect(ctx.estateId).toBe(12);
  });

  it("petugas dengan estateId → single_estate", async () => {
    const ctx = await ctxFor("petugas", 5);
    expect(ctx.estateScope).toBe("single_estate");
    expect(ctx.estateId).toBe(5);
  });

  it("petugas TANPA estateId → deny, bukan tenant_all", async () => {
    const ctx = await ctxFor("petugas", null);
    expect(ctx.estateScope).toBe("deny");
    expect(ctx.estateId).toBeNull();
  });

  it("kasir TANPA estateId → deny", async () => {
    const ctx = await ctxFor("kasir", null);
    expect(ctx.estateScope).toBe("deny");
  });
});

describe("SEC-12: withAuthorizedTenant", () => {
  function fakeClient() {
    const executed: string[] = [];
    const client = {
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
            executed.push(`${strings.join("?")} :: ${values.join(",")}`);
            return 1;
          }),
        };
        return cb(tx);
      }),
    };
    return { client, executed };
  }

  it("menolak tenantId kosong (fail-closed)", async () => {
    const { client } = fakeClient();
    await expect(
      withAuthorizedTenant({ tenantId: "" }, async () => "ok", client as never)
    ).rejects.toThrow(TenantIsolationError);
  });

  it("mengikat tenant_id secara transaksi-lokal", async () => {
    const { client, executed } = fakeClient();
    const result = await withAuthorizedTenant(
      { tenantId: "tenant-a" },
      async () => "selesai",
      client as never
    );

    expect(result).toBe("selesai");
    expect(executed.join("\n")).toContain("app.current_tenant_id");
    expect(executed.join("\n")).toContain("tenant-a");
  });

  it("mengikat estate_id bila diberikan", async () => {
    const { client, executed } = fakeClient();
    await withAuthorizedTenant(
      { tenantId: "tenant-a", estateId: 9 },
      async () => null,
      client as never
    );

    expect(executed.join("\n")).toContain("app.current_estate_id");
    expect(executed.join("\n")).toContain("9");
  });

  it("tidak mengikat estate_id bila null", async () => {
    const { client, executed } = fakeClient();
    await withAuthorizedTenant(
      { tenantId: "tenant-a", estateId: null },
      async () => null,
      client as never
    );

    expect(executed.join("\n")).not.toContain("app.current_estate_id");
  });
});
