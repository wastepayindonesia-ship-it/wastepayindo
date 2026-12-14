import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regresi isolasi tenant: baris yang dibuat POST wajib membawa `tenantId`
 * sehingga GET dengan filter ketat (non-pilot) tetap melihat data miliknya.
 */
const store = { rows: [] as Array<Record<string, unknown>>, nextId: 1 };

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    komplain: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: store.nextId++, ...data, pelanggan: { id: data.pelangganId, nama: "Warga" } };
        store.rows.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where }: { where: Record<string, any> }) => {
        return store.rows.filter((row) => {
          const scope = where.tenantId;
          if (scope && typeof scope === "object" && "in" in scope) {
            return scope.in.includes(row.tenantId);
          }
          if (typeof scope === "string") return row.tenantId === scope;
          const or = where.OR as Array<Record<string, unknown>> | undefined;
          if (or) {
            return or.some((cond) => {
              if ("tenantId" in cond) return row.tenantId === cond.tenantId;
              const nested = cond.pelanggan as Record<string, any> | undefined;
              return nested ? nested.tenantId === row.tenantId : false;
            });
          }
          return true;
        });
      }),
    },
    pelanggan: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, any> }) => {
        if (where.id === 1) return { id: 1, kelurahanId: 3, tenantId: "tenant-mitra-b" };
        return null;
      }),
    },
  },
}));

vi.mock("../src/lib/scope", () => ({
  PETUGAS_SCOPE_ALL: true,
  getPetugasKelurahan: vi.fn(async () => 3),
}));

vi.mock("../src/lib/server/media-storage", () => ({
  persistBase64Image: vi.fn(async () => null),
}));

const mockRequireTenantContext = vi.fn();

vi.mock("@/lib/tenant", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/tenant/isolation")>(
    "../src/lib/tenant/isolation"
  );
  return {
    ...actual,
    requireTenantContext: (...args: unknown[]) => mockRequireTenantContext(...args),
  };
});

const { POST, GET } = await import("../src/app/api/komplain/route");

const ctxFor = (tenantId: string, isPilot: boolean) => ({
  success: true as const,
  context: {
    tenantId,
    tenantSlug: "mitra",
    isCore: false,
    isPilot,
    isDedicatedDb: false,
    role: "admin" as const,
    user: { id: 7, nama: "Admin Mitra", role: "admin", email: "a-at-test-synthetic", tenantId },
  },
});

const postRequest = () =>
  new Request("https://mitra-b.test/api/komplain", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jenis: "tidak_diangkut", deskripsi: "Sampah tidak diangkut", pelangganId: 1 }),
  });

const getRequest = () => new Request("https://mitra-b.test/api/komplain", { method: "GET" });

describe("POST/GET komplain tidak boleh membuat baris yatim tenant", () => {
  beforeEach(() => {
    store.rows = [];
    store.nextId = 1;
    vi.clearAllMocks();
  });

  it("menyimpan tenantId dan baris itu tetap terlihat oleh GET tenant non-pilot", async () => {
    mockRequireTenantContext.mockResolvedValue(ctxFor("tenant-mitra-b", false));

    const created = await POST(postRequest());
    expect(created.status).toBe(201);
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0].tenantId).toBe("tenant-mitra-b");

    mockRequireTenantContext.mockResolvedValue(ctxFor("tenant-mitra-b", false));
    const listed = await GET(getRequest());
    const json = (await listed.json()) as Array<{ id: number }>;
    expect(json).toHaveLength(1);
    expect(json[0].id).toBe(store.rows[0].id);
  });

  it("GET tenant lain tidak melihat baris tersebut", async () => {
    mockRequireTenantContext.mockResolvedValue(ctxFor("tenant-mitra-b", false));
    await POST(postRequest());

    mockRequireTenantContext.mockResolvedValue(ctxFor("tenant-mitra-c", false));
    const listed = await GET(getRequest());
    expect(await listed.json()).toEqual([]);
  });
});
