import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Resolve scope kelurahan petugas yang sedang login.
 *
 * Hirarki scope petugas lapangan:
 *  1. `Petugas.kelurahanId` eksplisit → scope approval SELURUH kelurahan
 *     (semua RT/wilayah di bawah kelurahan itu).
 *  2. Fallback: kelurahan dari `Petugas.wilayahId` (RT yang ditugaskan).
 *
 * Admin/superadmin/kasir TIDAK memakai fungsi ini — mereka bypass (scope semua).
 * Return `null` bila akun tidak ter-link ke profil petugas atau tanpa kelurahan.
 */
export async function getPetugasKelurahan(
  userId: number,
  tx?: Prisma.TransactionClient
): Promise<number | null> {
  // D3: pemanggil di dalam transaksi terotorisasi WAJIB meneruskan `tx`,
  // karena client global tidak memiliki `app.current_tenant_id` dan akan
  // membaca 0 baris di bawah RLS fail-closed.
  const client = tx ?? prisma;
  const profil = await client.petugas.findUnique({
    where: { userId },
    select: {
      kelurahanId: true,
      wilayah: { select: { kelurahanId: true } },
    },
  });
  if (!profil) return null;
  return profil.kelurahanId ?? profil.wilayah?.kelurahanId ?? null;
}
