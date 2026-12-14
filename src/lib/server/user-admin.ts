import "@/lib/server-only-guard";
import { getIdentityAdminPrisma, getIdentityPrisma } from "@/lib/db/clients";
import type { Role } from "@/lib/rbac";
import { ROLE_HIERARCHY } from "@/lib/rbac";

/**
 * Administrasi akun staf (D3.1).
 *
 * ## Mengapa modul terpisah
 *
 * Login dan administrasi user adalah **dua operasi dengan hak berbeda**:
 *
 * | Operasi | Role database | Hak |
 * |---|---|---|
 * | Login / sesi / membership lookup | `wastepay_identity` | SELECT User/Tenant/Membership + UPDATE tokenVersion |
 * | Kelola akun staf | `wastepay_admin` | INSERT/UPDATE/DELETE User + TenantMembership |
 *
 * Sebelumnya `users/route.ts` memakai client runtime. Setelah role dipisah,
 * runtime **tidak** punya akses `User` — jadi route itu akan gagal, bukan
 * menjadi aman. Modul ini menyediakan jalur yang benar.
 *
 * ## Aturan otorisasi (ditegakkan di sini, bukan hanya di route)
 *
 * 1. Pemanggil wajib sudah melewati `requireTenantContext("admin")`.
 * 2. Admin tenant **hanya** boleh menyentuh user di tenant-nya sendiri.
 * 3. Admin tenant **tidak boleh** membuat/menaikkan `superadmin`.
 * 4. Admin tenant **tidak boleh** mengubah `User.tenantId` (tidak ada
 *    pemindahan tenant lintas admin).
 * 5. Superadmin **wajib** menyebut tenant target secara eksplisit; tidak ada
 *    fallback ke tenant pilot.
 * 6. Role yang diberikan tidak boleh melebihi level aktor.
 * 7. `User` tanpa `tenantId` (akun platform) hanya boleh disentuh superadmin.
 *
 * Semua pemeriksaan dilakukan **sebelum** query, dan query memakai `where`
 * yang sudah dibatasi tenant.
 */

export type AdminActor = {
  userId: number;
  /** Role efektif dari membership, bukan klaim JWT. */
  role: string;
  /** Tenant konteks (hasil otorisasi). */
  tenantId: string;
  isSuperadmin: boolean;
};

/** Batas level role yang boleh diberikan aktor. */
function maxGrantableLevel(actor: AdminActor): number {
  // Superadmin boleh memberi superadmin; admin tenant maksimum admin.
  return actor.isSuperadmin ? ROLE_HIERARCHY.superadmin : ROLE_HIERARCHY.admin;
}

export class UserAdminError extends Error {
  public readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "UserAdminError";
    this.status = status;
  }
}

const VALID_ROLES: readonly Role[] = ["superadmin", "admin", "kasir", "petugas"];

export function assertAssignableRole(actor: AdminActor, role: string): asserts role is Role {
  if (!VALID_ROLES.includes(role as Role)) {
    throw new UserAdminError(400, "Role tidak valid");
  }
  const level = ROLE_HIERARCHY[role as Role] ?? 0;
  if (level > maxGrantableLevel(actor)) {
    throw new UserAdminError(
      403,
      "Akses ditolak: Anda tidak dapat memberikan role dengan hak lebih tinggi dari Anda."
    );
  }
  if (role === "superadmin" && !actor.isSuperadmin) {
    throw new UserAdminError(
      403,
      "Akses ditolak: hanya superadmin yang dapat membuat akun superadmin."
    );
  }
}

/**
 * Pastikan aktor boleh menyentuh user target.
 * Melempar `UserAdminError` (bukan mengembalikan boolean) agar pemanggil tidak
 * lupa memeriksa.
 */
export function assertCanManageUser(
  actor: AdminActor,
  target: {
    id: number;
    tenantId: string | null;
    role: string;
  }
): void {
  if (actor.isSuperadmin) return;

  if (target.role === "superadmin") {
    throw new UserAdminError(403, "Akses ditolak: akun superadmin tidak dapat dikelola admin tenant.");
  }

  // Akun tanpa tenant adalah akun platform — bukan milik admin tenant mana pun.
  if (!target.tenantId) {
    throw new UserAdminError(403, "Akses ditolak: akun platform hanya dapat dikelola superadmin.");
  }

  if (target.tenantId !== actor.tenantId) {
    throw new UserAdminError(403, "Akses ditolak: Anda hanya dapat mengelola staf tenant Anda sendiri.");
  }

  // Tidak boleh mengelola aktor dengan level lebih tinggi (mis. admin mengubah admin lain boleh,
  // tetapi kasir tidak boleh mengubah admin — kasus ini tidak muncul karena aktor >= admin).
  const targetLevel = ROLE_HIERARCHY[target.role as Role] ?? 0;
  if (targetLevel > maxGrantableLevel(actor)) {
    throw new UserAdminError(403, "Akses ditolak: target memiliki hak lebih tinggi dari Anda.");
  }
}

export interface ListUsersOptions {
  scope?: string | null;
  tenantIdParam?: string | null;
  roleParam?: string | null;
  search?: string | null;
  includeMeta?: boolean;
}

const USER_SELECT = {
  id: true,
  email: true,
  nama: true,
  role: true,
  noTelepon: true,
  aktif: true,
  createdAt: true,
  tenantId: true,
  tenant: {
    select: { id: true, namaMitra: true, slug: true, tipePengelola: true },
  },
} as const;

/** Daftar user sesuai cakupan aktor. */
export async function listUsers(actor: AdminActor, opts: ListUsersOptions) {
  const where: Record<string, unknown> = {};

  if (!actor.isSuperadmin) {
    where.tenantId = actor.tenantId;
    where.role = { not: "superadmin" };
  } else if (opts.tenantIdParam && opts.tenantIdParam !== "all") {
    where.tenantId = opts.tenantIdParam;
  } else if (opts.scope === "core") {
    where.OR = [{ tenantId: "tenant-core-o2w" }, { role: "superadmin" }];
  } else if (opts.scope === "mitra") {
    where.AND = [
      { tenantId: { not: "tenant-core-o2w" } },
      { role: { in: ["admin", "kasir"] } },
    ];
  } else if (opts.scope === "operasional") {
    where.AND = [
      { tenantId: { not: "tenant-core-o2w" } },
      { role: { in: ["petugas", "seller"] } },
    ];
  }

  if (opts.roleParam && opts.roleParam !== "all") {
    where.role = opts.roleParam;
  }

  if (opts.search?.trim()) {
    const q = opts.search.trim();
    const searchFilter = [
      { nama: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { noTelepon: { contains: q, mode: "insensitive" } },
    ];
    if (Array.isArray(where.AND)) {
      (where.AND as unknown[]).push({ OR: searchFilter });
    } else if (where.OR) {
      where.AND = [{ OR: where.OR }, { OR: searchFilter }];
      delete where.OR;
    } else {
      where.OR = searchFilter;
    }
  }

  return getIdentityAdminPrisma().user.findMany({
    where,
    select: USER_SELECT,
    orderBy: { createdAt: "asc" },
  });
}

/** Metadata tenant untuk dropdown (dibatasi untuk admin tenant). */
export async function listSelectableTenants(actor: AdminActor) {
  const select = { id: true, namaMitra: true, slug: true, status: true } as const;
  return getIdentityAdminPrisma().tenant.findMany({
    where: actor.isSuperadmin ? undefined : { id: actor.tenantId },
    select,
    orderBy: { namaMitra: "asc" },
  });
}

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  nama: string;
  role: string;
  noTelepon?: string | null;
  /** Hanya bermakna untuk superadmin. */
  requestedTenantId?: string | null;
}

/**
 * Buat akun staf.
 *
 * `tenantId` **tidak** diambil begitu saja dari body: admin tenant selalu
 * dikunci ke tenant konteks; superadmin wajib menyebut tenant target yang ada.
 */
export async function createUser(actor: AdminActor, input: CreateUserInput) {
  assertAssignableRole(actor, input.role);

  const email = input.email.trim().toLowerCase();
  const existing = await getIdentityAdminPrisma().user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) throw new UserAdminError(400, "Email sudah digunakan");

  let assignedTenantId: string;

  if (!actor.isSuperadmin) {
    assignedTenantId = actor.tenantId;
  } else if (input.role === "superadmin") {
    assignedTenantId = input.requestedTenantId?.trim() || "tenant-core-o2w";
  } else {
    const requested = input.requestedTenantId?.trim();
    if (!requested) {
      throw new UserAdminError(400, "Tenant tujuan wajib dipilih untuk membuat akun staf.");
    }
    const target = await getIdentityAdminPrisma().tenant.findUnique({
      where: { id: requested },
      select: { id: true },
    });
    if (!target) throw new UserAdminError(400, "Tenant tujuan tidak ditemukan");
    assignedTenantId = target.id;
  }

  const created = await getIdentityAdminPrisma().user.create({
    data: {
      email,
      password: input.passwordHash,
      nama: input.nama.trim(),
      role: input.role,
      noTelepon: input.noTelepon?.trim() || null,
      tenantId: assignedTenantId,
    },
    select: USER_SELECT,
  });

  // Membership wajib ada agar role efektif tidak bergantung pada kolom legacy.
  await getIdentityAdminPrisma().tenantMembership.upsert({
    where: { userId_tenantId: { userId: created.id, tenantId: assignedTenantId } },
    create: {
      userId: created.id,
      tenantId: assignedTenantId,
      role: input.role,
      aktif: true,
    },
    update: { role: input.role, aktif: true },
  });

  return created;
}

export interface UpdateUserInput {
  id: number;
  aktif?: boolean;
  passwordHash?: string;
  nama?: string;
  email?: string;
  role?: string;
  noTelepon?: string | null;
}

/** Ubah akun staf. Tidak pernah memindahkan tenant. */
export async function updateUser(actor: AdminActor, input: UpdateUserInput) {
  const target = await getIdentityAdminPrisma().user.findUnique({
    where: { id: input.id },
    select: { id: true, tenantId: true, role: true },
  });
  if (!target) throw new UserAdminError(404, "User tidak ditemukan");

  assertCanManageUser(actor, target);

  if (input.role !== undefined) {
    assertAssignableRole(actor, input.role);
  }

  const data: Record<string, unknown> = {};

  if (input.aktif !== undefined) {
    data.aktif = Boolean(input.aktif);
    data.tokenVersion = { increment: 1 };
  }
  if (input.passwordHash) {
    data.password = input.passwordHash;
    data.tokenVersion = { increment: 1 };
  }
  if (input.nama !== undefined) {
    if (!input.nama.trim()) throw new UserAdminError(400, "Nama tidak boleh kosong");
    data.nama = input.nama.trim();
  }
  if (input.email !== undefined) {
    const normalized = input.email.trim().toLowerCase();
    if (!normalized) throw new UserAdminError(400, "Email tidak boleh kosong");
    const clash = await getIdentityAdminPrisma().user.findUnique({
      where: { email: normalized },
      select: { id: true },
    });
    if (clash && clash.id !== input.id) throw new UserAdminError(400, "Email sudah digunakan");
    data.email = normalized;
  }
  if (input.role !== undefined) {
    data.role = input.role;
    data.tokenVersion = { increment: 1 };
  }
  if (input.noTelepon !== undefined) {
    data.noTelepon = input.noTelepon?.trim() || null;
  }

  const updated = await getIdentityAdminPrisma().user.update({
    where: { id: input.id },
    data,
    select: USER_SELECT,
  });

  // Sinkronkan membership bila role berubah dan barisnya ada.
  if (input.role !== undefined && target.tenantId) {
    await getIdentityAdminPrisma().tenantMembership.updateMany({
      where: { userId: input.id, tenantId: target.tenantId },
      data: { role: input.role },
    });
  }

  return updated;
}

/** Hapus akun staf. */
export async function deleteUser(actor: AdminActor, id: number) {
  const target = await getIdentityAdminPrisma().user.findUnique({
    where: { id },
    select: { id: true, tenantId: true, role: true },
  });
  if (!target) throw new UserAdminError(404, "User tidak ditemukan");

  assertCanManageUser(actor, target);

  if (target.id === actor.userId) {
    throw new UserAdminError(400, "Tidak dapat menghapus akun sendiri");
  }

  await getIdentityAdminPrisma().user.delete({ where: { id } });
  return true;
}

/** Identitas target untuk kebutuhan audit (tanpa password). */
export async function findUserForAudit(id: number) {
  return getIdentityPrisma().user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true, tenantId: true, aktif: true },
  });
}
