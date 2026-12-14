import { prisma } from "./prisma";
import { matchesTenantScope, type TenantScope } from "./tenant";

/**
 * Modul berita acara rekonsiliasi — server-only (import prisma).
 * Dipakai halaman /rekonsiliasi-cetak/[id] untuk mencetak berita acara kas harian.
 */

/** Format nomor berita acara: BA-RKL-000123 */
export function formatNoBeritaAcara(id: number): string {
  return `BA-RKL-${String(id).padStart(6, "0")}`;
}

/** Ambil rekonsiliasi lengkap + nama pembuat untuk berita acara (opsional terikat tenant). */
export async function getRekonsiliasiById(id: number, tenantScope?: TenantScope) {
  const row = await prisma.rekonsiliasi.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, tenantId: true, nama: true } },
    },
  });
  if (!row) return null;
  const recordTenantId = row.tenantId ?? row.user?.tenantId ?? null;
  return matchesTenantScope(recordTenantId, tenantScope) ? row : null;
}
