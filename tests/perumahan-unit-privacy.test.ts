import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Recovered P0-6 & P0-11 regression for housing estate unit route (Phase 7B P0/P1 priority recovery).
 * Preserves customer phone PII filtering for petugas and AuditLog entitasId integrity using synthetic fixtures.
 */

const mockPrisma = vi.hoisted(() => ({
  estate: { findUnique: vi.fn() },
  estateArea: { findFirst: vi.fn() },
  house: { findMany: vi.fn(), create: vi.fn() },
}));

vi.mock("../src/lib/prisma", () => ({ prisma: mockPrisma }));

const mockLogAudit = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("../src/lib/audit", () => ({ logAudit: mockLogAudit }));

const mockRequireTenantContext = vi.fn();

vi.mock("@/lib/tenant/authorized-request", () => ({
  withTenantRequestContext: async (
    _request: Request,
    context: unknown,
    work: (tx: unknown, ctx: unknown) => Promise<unknown>
  ) => ({
    ok: true,
    context,
    data: await work(mockPrisma, context),
  }),
}));

vi.mock("@/lib/tenant", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/tenant/isolation")>(
    "../src/lib/tenant/isolation"
  );
  return {
    ...actual,
    requireTenantContext: (...args: unknown[]) => mockRequireTenantContext(...args),
  };
});

const { GET: listUnits, POST: createUnit } = await import(
  "../src/app/api/perumahan/[id]/unit/route"
);

const ctx = (role: "petugas" | "kasir" | "admin", tenantId = "tenant-b") => ({
  success: true as const,
  context: {
    tenantId,
    tenantSlug: "mitra",
    isCore: false,
    isPilot: false,
    isDedicatedDb: false,
    role,
    user: { id: 7, nama: "User", role, email: "u-synthetic", tenantId },
  },
});

const req = (init?: RequestInit) =>
  new Request("https://mitra-b.invalid/api/perumahan/5/unit", { method: "GET", ...init });

const params = { params: Promise.resolve({ id: "5" }) };

function occupancySelectFromLastCall() {
  const args = mockPrisma.house.findMany.mock.calls.at(-1)?.[0] as
    | { include?: { occupancies?: { select?: Record<string, unknown> } } }
    | undefined;
  return args?.include?.occupancies?.select;
}

describe("GET /api/perumahan/[id]/unit — customer phone PII minimization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.estate.findUnique.mockResolvedValue({ id: 5, tenantId: "tenant-b" });
    mockPrisma.house.findMany.mockResolvedValue([]);
  });

  it("excludes pelanggan.noTelepon for petugas while preserving nama and id", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("petugas"));

    const res = await listUnits(req(), params);
    expect(res.status).toBe(200);

    const select = occupancySelectFromLastCall();
    const pelangganSelect = (select?.pelanggan as { select?: Record<string, unknown> } | undefined)
      ?.select;
    expect(pelangganSelect).toBeDefined();
    expect(pelangganSelect).not.toHaveProperty("noTelepon");
    expect(pelangganSelect).toHaveProperty("nama");
    expect(pelangganSelect).toHaveProperty("id");
  });

  it("allows kasir and admin to read pelanggan.noTelepon for billing", async () => {
    for (const role of ["kasir", "admin"] as const) {
      mockRequireTenantContext.mockResolvedValue(ctx(role));
      const res = await listUnits(req(), params);
      expect(res.status).toBe(200);
      const pelangganSelect = (
        occupancySelectFromLastCall()?.pelanggan as { select?: Record<string, unknown> } | undefined
      )?.select;
      expect(pelangganSelect).toHaveProperty("noTelepon");
    }
  });

  it("rejects non-numeric areaId and invalid house inputs with 400", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("admin"));

    const badQuery = await listUnits(
      new Request("https://mitra-b.invalid/api/perumahan/5/unit?areaId=abc", { method: "GET" }),
      params
    );
    expect(badQuery.status).toBe(400);
    expect(mockPrisma.house.findMany).not.toHaveBeenCalled();

    const badStatus = await createUnit(
      req({ method: "POST", body: JSON.stringify({ kode: "A-01", status: "hapus-semua" }) }),
      params
    );
    expect(badStatus.status).toBe(400);

    const badCode = await createUnit(
      req({ method: "POST", body: JSON.stringify({ kode: "A 01/../etc" }) }),
      params
    );
    expect(badCode.status).toBe(400);
    expect(mockPrisma.house.create).not.toHaveBeenCalled();
  });
});

describe("logAudit on house creation — entitasId integrity (P0-11)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.estate.findUnique.mockResolvedValue({ id: 5, tenantId: "tenant-b" });
    mockPrisma.house.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ id: 77, ...data })
    );
  });

  it("records house id (77) rather than actor user id (7) in logAudit", async () => {
    mockRequireTenantContext.mockResolvedValue(ctx("admin"));

    const res = await createUnit(
      req({ method: "POST", body: JSON.stringify({ kode: "B-01" }) }),
      params
    );
    expect(res.status).toBe(201);

    expect(mockLogAudit).toHaveBeenCalledTimes(1);
    const [aksi, entitas, entitasId, dataLama, dataBaru] = mockLogAudit.mock.calls[0];
    expect(aksi).toBe("create");
    expect(entitas).toBe("House");
    expect(entitasId).toBe(77);
    expect(entitasId).not.toBe(7);
    expect(dataLama).toBeNull();
    expect(dataBaru).toMatchObject({ kode: "B-01", estateId: 5 });
  });
});
