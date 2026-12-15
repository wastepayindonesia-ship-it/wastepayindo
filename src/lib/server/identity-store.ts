import "@/lib/server-only-guard";
import { isTenantMemberRole } from '@/lib/rbac';
import { getIdentityPrisma } from "@/lib/db/clients";
import { isDemoMode } from "@/lib/demo/config";
import { findDemoIdentityById } from "@/lib/demo/security";

/**
 * Identity store — akses identitas SEBELUM tenant context tersedia (B8/D1).
 *
 * ## Mengapa modul terpisah
 *
 * Autentikasi berjalan sebelum tenant diketahui. Kalau login memakai client
 * runtime yang tunduk RLS, ia tidak dapat membaca `User` tanpa
 * `app.current_tenant_id` — dan mengisinya sebelum identitas diverifikasi
 * adalah lingkaran. Jalan keluar yang **salah** adalah mengaktifkan kembali
 * policy fail-open. Jalan keluar yang benar: role terpisah dengan grant
 * minimum, khusus operasi identitas.
 *
 * ## Batas modul (ditegakkan oleh review, bukan runtime)
 *
 * Modul ini HANYA boleh menyentuh:
 *   `User`, `TenantMembership`, `Tenant`, `TenantDomain`.
 *
 * Tidak boleh menyentuh `Pelanggan`, `Tagihan`, `Pembayaran`, `Pengangkutan`,
 * `TenantLedger`, `TenantPayout`, atau tabel bisnis lain. Role
 * `wastepay_identity` pada `02_runtime_roles.DRAFT.sql` tidak memiliki grant ke
 * tabel-tabel itu, sehingga pelanggaran kontrak ini akan gagal pada database
 * begitu role diterapkan — bukan hanya pada review.
 *
 * ## Yang TIDAK dilakukan
 *
 * - Tidak mengembalikan `password` (hash) ke pemanggil kecuali lewat
 *   `findLoginCredential()` yang dipakai **hanya** oleh verifikasi password.
 * - Tidak memakai GUC `app.is_superadmin` atau bypass apa pun.
 * - Tidak memutuskan otorisasi tenant; itu tugas `requireTenantContext`.
 */

export interface LoginIdentity {
  id: number;
  email: string;
  nama: string;
  role: string;
  tenantId: string | null;
  aktif: boolean;
  tokenVersion: number;
  customerId?: number | null;
}

export interface LoginCredential extends LoginIdentity {
  /** Hash bcrypt. Hanya untuk `verifyPassword()`. Jangan pernah masuk response. */
  passwordHash: string;
}

export interface SessionIdentity extends LoginIdentity {
  /** Nama tenant bila `tenantId` menunjuk tenant yang ada. */
  tenantName?: string | null;
  tenantSlug?: string | null;
  tenantStatus?: string | null;
}

export interface TenantMembershipIdentity {
  id: number;
  userId: number;
  tenantId: string;
  role: string;
  aktif: boolean;
  estateId: number | null;
}

export interface TenantStatusInfo {
  id: string;
  slug: string;
  namaMitra: string;
  status: string;
}

/** Field yang boleh keluar dari modul ini untuk konteks sesi. */
const IDENTITY_SELECT = {
  id: true,
  email: true,
  nama: true,
  role: true,
  tenantId: true,
  aktif: true,
  tokenVersion: true,
  customerId: true,
} as const;

/**
 * Lookup identifier login (email atau nomor telepon) dengan exact match.
 *
 * Ambigu (lebih dari satu akun cocok) **tidak** diselesaikan dengan memilih yang
 * pertama — pemanggil wajib menolak. `take: 2` cukup untuk mendeteksi ambiguitas
 * tanpa menarik seluruh tabel.
 */
export async function findLoginIdentities(
  identifier: string,
  phoneCandidates: readonly string[]
): Promise<LoginCredential[]> {
  const cleanId = identifier.trim();
  if (!cleanId) return [];

  const rows = await getIdentityPrisma().user.findMany({
    where: {
      OR: [
        { email: { equals: cleanId, mode: "insensitive" } },
        ...(phoneCandidates.length > 0
          ? [
              { noTelepon: { in: [...phoneCandidates] } },
              { petugasProfiles: { some: { noTelepon: { in: [...phoneCandidates] } } } },
            ]
          : []),
      ],
    },
    select: { ...IDENTITY_SELECT, password: true },
    take: 2,
  });

  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    nama: row.nama,
    role: row.role,
    tenantId: row.tenantId,
    aktif: row.aktif,
    tokenVersion: row.tokenVersion,
    customerId: row.customerId,
    passwordHash: row.password,
  }));
}

/**
 * Identitas sesi berdasarkan `userId` dari klaim token.
 *
 * Mengembalikan `null` bila user tidak ada atau nonaktif. Pemeriksaan
 * `tokenVersion` dilakukan pemanggil (`verifySessionToken`) agar perbandingan
 * terjadi di satu tempat.
 */
export async function findSessionIdentity(userId: number): Promise<SessionIdentity | null> {
  if (!Number.isInteger(userId) || userId <= 0) return null;

  if (isDemoMode()) {
    const demoUser = findDemoIdentityById(userId);
    if (!demoUser || !demoUser.aktif) return null;
    return {
      id: demoUser.id,
      email: demoUser.email,
      nama: demoUser.nama,
      role: demoUser.role,
      tenantId: demoUser.tenantId,
      aktif: demoUser.aktif,
      tokenVersion: demoUser.tokenVersion,
      customerId: demoUser.customerId,
    };
  }

  const user = await getIdentityPrisma().user.findUnique({
    where: { id: userId },
    select: IDENTITY_SELECT,
  });
  if (!user || !user.aktif) return null;

  return {
    id: user.id,
    email: user.email,
    nama: user.nama,
    role: user.role,
    tenantId: user.tenantId,
    aktif: user.aktif,
    tokenVersion: user.tokenVersion,
    customerId: user.customerId,
  };
}

/** Only active staff membership for this exact pair may convey tenant authority. */
export async function findMembership(
  userId: number,
  tenantId: string
): Promise<TenantMembershipIdentity | null> {
  if (!Number.isInteger(userId) || userId <= 0) return null;
  if (!tenantId || !tenantId.trim()) return null;

  if (isDemoMode()) {
    const demoUser = findDemoIdentityById(userId);
    if (!demoUser || !demoUser.aktif || demoUser.tenantId !== tenantId || !isTenantMemberRole(demoUser.role)) {
      return null;
    }
    return {
      id: demoUser.id,
      userId: demoUser.id,
      tenantId: demoUser.tenantId,
      role: demoUser.role,
      aktif: true,
      estateId: demoUser.estateId ?? null,
    };
  }

  const row = await getIdentityPrisma().tenantMembership.findUnique({
    where: { userId_tenantId: { userId, tenantId } },
    select: {
      id: true,
      userId: true,
      tenantId: true,
      role: true,
      aktif: true,
      estateId: true,
    },
  });
  if (!row?.aktif || row.userId !== userId || row.tenantId !== tenantId ||
      !isTenantMemberRole(row.role)) return null;

  return {
    id: row.id,
    userId: row.userId,
    tenantId: row.tenantId,
    role: row.role,
    aktif: row.aktif,
    estateId: row.estateId ?? null,
  };
}

/**
 * Status tenant. Dipakai untuk menolak tenant suspend sebelum data bisnis dibaca.
 *
 * Tabel `Tenant` bukan data bisnis dan tidak berisi PII pelanggan; kolomnya
 * dibatasi ke empat field.
 */
export async function findTenantStatus(tenantId: string): Promise<TenantStatusInfo | null> {
  if (!tenantId || !tenantId.trim()) return null;

  const tenant = await getIdentityPrisma().tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, slug: true, namaMitra: true, status: true },
  });
  if (!tenant) return null;

  return {
    id: tenant.id,
    slug: tenant.slug,
    namaMitra: tenant.namaMitra,
    status: tenant.status,
  };
}

/** Tenant berdasarkan host yang terdaftar (validasi domain kustom). */
export async function findTenantByDomain(host: string): Promise<TenantStatusInfo | null> {
  const cleanHost = host.trim().toLowerCase();
  if (!cleanHost) return null;

  const domain = await getIdentityPrisma().tenantDomain.findFirst({
    where: { domain: cleanHost },
    select: {
      tenant: { select: { id: true, slug: true, namaMitra: true, status: true } },
    },
  });
  if (!domain?.tenant) return null;

  return {
    id: domain.tenant.id,
    slug: domain.tenant.slug,
    namaMitra: domain.tenant.namaMitra,
    status: domain.tenant.status,
  };
}

/** Naikkan `tokenVersion` untuk mencabut seluruh sesi user (logout paksa). */
export async function revokeUserSessions(userId: number): Promise<boolean> {
  if (!Number.isInteger(userId) || userId <= 0) return false;

  await getIdentityPrisma().user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
    select: { id: true },
  });
  return true;
}
