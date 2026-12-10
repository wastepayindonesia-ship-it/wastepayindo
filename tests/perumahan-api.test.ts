import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  estate: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  estateArea: { findFirst: vi.fn() },
  house: { findMany: vi.fn(), create: vi.fn() },
}));

vi.mock("../src/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("../src/lib/audit", () => ({ logAudit: vi.fn().mockResolvedValue(true) }));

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

const { GET: listEstates, POST: createEstate } = await import("../src/app/api/perumahan/route");
const { GET: getEstate } = await import("../src/app/api/perumahan/[id]/route");
const { POST: createUnit } = await import("../src/app/api/perumahan/[id]/unit/route");

const ctx = (tenantId: string, isPilot = false, isCore = false) => ({
  success: true as const,
  context: {
    tenantId,
    tenantSlug: "mitra",
    isCore,
    isPilot,
    isDedicatedDb: false,
    role: "admin" as const,
    user: { id: 7, nama: "Admin", role: "admin", email: "a@test.invalid", tenantId },
  },
});

const req = (init?: RequestInit) =>
  new Request("https://mitra-b.test/api/perumahan", {
    method: "GET",
    ...init,
  });

describe("API perumahan tenant isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.estate.findMany.mockResolvedValue([]);
    mockPrisma.house.findMany.mockResolvedValue([]);
  });

  it("POST membuat perumahan dengan tenantId dari context, bukan dari body", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("tenant-b"));
    mockPrisma.estate.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 1,
      ...data,
    }));

    const res = await createEstate(
      req({
        method: "POST",
        body: JSON.stringify({ kode: "griya-indah", nama: "Griya Indah", tenantId: "tenant-lain" }),
      })
    );

    expect(res.status).toBe(201);
    const data = mockPrisma.estate.create.mock.calls[0][0].data;
    expect(data.tenantId).toBe("tenant-b");
    expect(data.kode).toBe("GRIYA-INDAH");
  });

  it("POST menolak kode duplikat dalam tenant (P2002) dengan 409", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("tenant-b"));
    mockPrisma.estate.create.mockRejectedValue({ code: "P2002" });

    const res = await createEstate(
      req({ method: "POST", body: JSON.stringify({ kode: "GRIYA", nama: "Griya" }) })
    );

    expect(res.status).toBe(409);
  });

  it("GET daftar memakai scope tenant; pilot menyertakan baris legacy NULL", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("tenant-pilot-upsheru", true));
    await listEstates(req());

    // Pilot: filter dipasang lewat AND agar tidak menimpa OR lain pada where.
    const where = mockPrisma.estate.findMany.mock.calls[0][0].where;
    expect(where.AND).toEqual([
      { OR: [{ tenantId: "tenant-pilot-upsheru" }, { tenantId: null }] },
    ]);

    mockRequireTenantContext.mockResolvedValue(ctx("tenant-b", false));
    await listEstates(req());
    expect(mockPrisma.estate.findMany.mock.calls[1][0].where).toEqual({ tenantId: "tenant-b" });
  });

  it("GET detail perumahan tenant lain ditolak 403", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("tenant-b"));
    mockPrisma.estate.findUnique.mockResolvedValue({ id: 5, tenantId: "tenant-c", nama: "Punya C" });

    const res = await getEstate(req(), { params: Promise.resolve({ id: "5" }) });

    expect(res.status).toBe(403);
  });

  it("POST unit menolak area milik perumahan/tenant lain", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("tenant-b"));
    mockPrisma.estate.findUnique.mockResolvedValue({ id: 5, tenantId: "tenant-b" });
    mockPrisma.estateArea.findFirst.mockResolvedValue(null);

    const res = await createUnit(
      req({ method: "POST", body: JSON.stringify({ kode: "B-01", areaId: 99 }) }),
      { params: Promise.resolve({ id: "5" }) }
    );

    expect(res.status).toBe(404);
    expect(mockPrisma.house.create).not.toHaveBeenCalled();
  });

  it("POST unit menyimpan tenantId dan estateId dari server", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("tenant-b"));
    mockPrisma.estate.findUnique.mockResolvedValue({ id: 5, tenantId: "tenant-b" });
    mockPrisma.house.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 11,
      ...data,
    }));

    const res = await createUnit(
      req({ method: "POST", body: JSON.stringify({ kode: "b-01", tenantId: "tenant-c", estateId: 77 }) }),
      { params: Promise.resolve({ id: "5" }) }
    );

    expect(res.status).toBe(201);
    const data = mockPrisma.house.create.mock.calls[0][0].data;
    expect(data.tenantId).toBe("tenant-b");
    expect(data.estateId).toBe(5);
    expect(data.kode).toBe("B-01");
  });

  it("portal pusat (isCore) tidak boleh mengelola perumahan mitra", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("tenant-core-o2w", false, true));

    const list = await listEstates(req());
    const create = await createEstate(
      req({ method: "POST", body: JSON.stringify({ kode: "X", nama: "X" }) })
    );

    expect(list.status).toBe(403);
    expect(create.status).toBe(403);
    expect(mockPrisma.estate.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.estate.create).not.toHaveBeenCalled();
  });
});
