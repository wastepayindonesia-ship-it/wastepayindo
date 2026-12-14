import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * D3.1 — batas otorisasi administrasi akun staf.
 *
 * Sebelumnya `users/route.ts` memakai client runtime (yang setelah role dipisah
 * tidak punya akses `User`) dan memeriksa otorisasi hanya di route. Test ini
 * menguji **modul** `user-admin.ts` secara langsung, karena di situlah batas
 * ditegakkan — route hanya memanggilnya.
 *
 * Fokus: eskalasi privilege dan isolasi tenant, bukan bentuk query.
 */

const mockPrisma = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  tenantMembership: { upsert: vi.fn(), updateMany: vi.fn() },
  tenant: { findUnique: vi.fn(), findMany: vi.fn() },
}));

vi.mock("@/lib/db/clients", () => ({
  identityPrisma: mockPrisma,
  identityAdminPrisma: mockPrisma,
  runtimePrisma: mockPrisma,
  corePrisma: mockPrisma,
  workerPrisma: mockPrisma,
  getIdentityPrisma: () => mockPrisma,
  getIdentityAdminPrisma: () => mockPrisma,
  getRuntimePrisma: () => mockPrisma,
  getCorePrisma: () => mockPrisma,
  getWorkerPrisma: () => mockPrisma,
}));

const {
  UserAdminError,
  assertAssignableRole,
  assertCanManageUser,
  createUser,
  updateUser,
  deleteUser,
  listUsers,
} = await import("../src/lib/server/user-admin");

const tenantAdmin = {
  userId: 7,
  role: "admin",
  tenantId: "tenant-a",
  isSuperadmin: false,
};

const superadmin = {
  userId: 1,
  role: "superadmin",
  tenantId: "tenant-core-o2w",
  isSuperadmin: true,
};

beforeEach(() => {
  // `resetAllMocks` (bukan `clearAllMocks`) agar antrean `mockResolvedValueOnce`
  // dari test sebelumnya tidak bocor ke test berikutnya.
  vi.resetAllMocks();
  mockPrisma.tenantMembership.upsert.mockResolvedValue({});
  mockPrisma.tenantMembership.updateMany.mockResolvedValue({ count: 1 });
  mockPrisma.user.update.mockResolvedValue({ id: 1 });
  mockPrisma.user.delete.mockResolvedValue({ id: 1 });
  mockPrisma.tenant.findMany.mockResolvedValue([]);
});

// ---------------------------------------------------------------------------
// Eskalasi role
// ---------------------------------------------------------------------------
describe("D3.1: eskalasi role ditolak", () => {
  it("admin tenant tidak dapat memberikan superadmin", () => {
    expect(() => assertAssignableRole(tenantAdmin, "superadmin")).toThrow(UserAdminError);
  });

  it("admin tenant tidak dapat membuat superadmin walau body meminta", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(
      createUser(tenantAdmin, {
        email: "x-at-staging-synthetic",
        passwordHash: "h",
        nama: "X",
        role: "superadmin",
      })
    ).rejects.toMatchObject({ status: 403 });
    expect(mockPrisma.user.create).not.toHaveBeenCalled();
  });

  it("superadmin boleh membuat superadmin", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(null);
    mockPrisma.user.create.mockResolvedValueOnce({ id: 9, tenantId: "tenant-core-o2w" });
    await createUser(superadmin, {
      email: "s-at-staging-synthetic",
      passwordHash: "h",
      nama: "S",
      role: "superadmin",
    });
    expect(mockPrisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ role: "superadmin", tenantId: "tenant-core-o2w" }),
      })
    );
  });

  it("role tidak dikenal ditolak", () => {
    expect(() => assertAssignableRole(tenantAdmin, "owner")).toThrow(UserAdminError);
  });

  it("admin tenant tidak dapat menaikkan user ke superadmin lewat PUT", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: 44, tenantId: "tenant-a", role: "kasir" });
    await expect(
      updateUser(tenantAdmin, { id: 44, role: "superadmin" })
    ).rejects.toMatchObject({ status: 403 });
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Isolasi tenant
// ---------------------------------------------------------------------------
describe("D3.1: isolasi tenant", () => {
  it("admin tenant tidak dapat mengelola user tenant lain", () => {
    expect(() =>
      assertCanManageUser(tenantAdmin, { id: 5, tenantId: "tenant-b", role: "kasir" })
    ).toThrow(UserAdminError);
  });

  it("admin tenant tidak dapat mengelola akun platform (tenantId NULL)", () => {
    expect(() =>
      assertCanManageUser(tenantAdmin, { id: 5, tenantId: null, role: "kasir" })
    ).toThrow(/akun platform/i);
  });

  it("admin tenant tidak dapat mengelola superadmin", () => {
    expect(() =>
      assertCanManageUser(tenantAdmin, { id: 5, tenantId: "tenant-a", role: "superadmin" })
    ).toThrow(/superadmin/i);
  });

  it("admin tenant dapat mengelola user tenant-nya", () => {
    expect(() =>
      assertCanManageUser(tenantAdmin, { id: 5, tenantId: "tenant-a", role: "kasir" })
    ).not.toThrow();
  });

  it("PUT menolak target tenant lain tanpa memanggil update", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: 44, tenantId: "tenant-b", role: "kasir" });
    await expect(updateUser(tenantAdmin, { id: 44, nama: "X" })).rejects.toMatchObject({
      status: 403,
    });
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it("DELETE menolak target tenant lain tanpa memanggil delete", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: 45, tenantId: "tenant-b", role: "kasir" });
    await expect(deleteUser(tenantAdmin, 45)).rejects.toMatchObject({ status: 403 });
    expect(mockPrisma.user.delete).not.toHaveBeenCalled();
  });

  it("DELETE menolak penghapusan akun sendiri", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: tenantAdmin.userId,
      tenantId: "tenant-a",
      role: "admin",
    });
    await expect(deleteUser(tenantAdmin, tenantAdmin.userId)).rejects.toMatchObject({
      status: 400,
    });
  });
});

// ---------------------------------------------------------------------------
// Penentuan tenant saat create
// ---------------------------------------------------------------------------
describe("D3.1: penentuan tenant akun baru", () => {
  it("admin tenant selalu mengunci ke tenant konteks, body diabaikan", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(null);
    mockPrisma.user.create.mockResolvedValueOnce({ id: 30, tenantId: "tenant-a" });

    await createUser(tenantAdmin, {
      email: "baru-at-staging-synthetic",
      passwordHash: "h",
      nama: "Baru",
      role: "kasir",
      requestedTenantId: "tenant-b",
    });

    expect(mockPrisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tenantId: "tenant-a" }) })
    );
  });

  it("superadmin tanpa tenant target → 400", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(
      createUser(superadmin, {
        email: "baru-at-staging-synthetic",
        passwordHash: "h",
        nama: "Baru",
        role: "kasir",
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(mockPrisma.user.create).not.toHaveBeenCalled();
  });

  it("superadmin dengan tenant target tak dikenal → 400", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(null);
    mockPrisma.tenant.findUnique.mockResolvedValueOnce(null);
    await expect(
      createUser(superadmin, {
        email: "baru-at-staging-synthetic",
        passwordHash: "h",
        nama: "Baru",
        role: "kasir",
        requestedTenantId: "tenant-hantu",
      })
    ).rejects.toMatchObject({ status: 400 });
  });

  it("superadmin dengan tenant target sah → tenantId dari database", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(null);
    mockPrisma.tenant.findUnique.mockResolvedValueOnce({ id: "tenant-b" });
    mockPrisma.user.create.mockResolvedValueOnce({ id: 31, tenantId: "tenant-b" });

    await createUser(superadmin, {
      email: "baru-at-staging-synthetic",
      passwordHash: "h",
      nama: "Baru",
      role: "kasir",
      requestedTenantId: "tenant-b",
    });

    expect(mockPrisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tenantId: "tenant-b" }) })
    );
  });

  it("membership dibuat agar role efektif tidak bergantung kolom legacy", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(null);
    mockPrisma.user.create.mockResolvedValueOnce({ id: 32, tenantId: "tenant-a" });

    await createUser(tenantAdmin, {
      email: "baru-at-staging-synthetic",
      passwordHash: "h",
      nama: "Baru",
      role: "kasir",
    });

    expect(mockPrisma.tenantMembership.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_tenantId: { userId: 32, tenantId: "tenant-a" } },
        create: expect.objectContaining({ role: "kasir", aktif: true }),
      })
    );
  });
});

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------
describe("D3.1: listing user", () => {
  it("admin tenant selalu dibatasi ke tenant-nya", async () => {
    mockPrisma.user.findMany.mockResolvedValueOnce([]);
    await listUsers(tenantAdmin, { tenantIdParam: "tenant-b" });
    const args = mockPrisma.user.findMany.mock.calls.at(-1)?.[0] as {
      where: Record<string, unknown>;
    };
    expect(args.where.tenantId).toBe("tenant-a");
    expect(args.where.role).toEqual({ not: "superadmin" });
  });

  it("superadmin boleh memfilter tenant tertentu", async () => {
    mockPrisma.user.findMany.mockResolvedValueOnce([]);
    await listUsers(superadmin, { tenantIdParam: "tenant-b" });
    const args = mockPrisma.user.findMany.mock.calls.at(-1)?.[0] as {
      where: Record<string, unknown>;
    };
    expect(args.where.tenantId).toBe("tenant-b");
  });

  it("pencarian tidak memperluas cakupan tenant", async () => {
    mockPrisma.user.findMany.mockResolvedValueOnce([]);
    await listUsers(tenantAdmin, { search: "budi" });
    const args = mockPrisma.user.findMany.mock.calls.at(-1)?.[0] as {
      where: Record<string, unknown>;
    };
    expect(args.where.tenantId).toBe("tenant-a");
  });
});
