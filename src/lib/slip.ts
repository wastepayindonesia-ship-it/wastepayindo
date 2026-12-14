import { prisma } from "./prisma";
import { matchesTenantScope, type TenantScope } from "./tenant";

/**
 * Modul slip (klaim petugas & pengeluaran) — server-only (import prisma).
 * Dipakai halaman /klaim-cetak/[id] dan /pengeluaran-cetak/[id].
 */

/** Format nomor slip: SLIP-KLM-000123 / SLIP-PNG-000123 */
export function formatNoSlip(kind: "klaim" | "pengeluaran", id: number): string {
  const prefix = kind === "klaim" ? "KLM" : "PNG";
  return `SLIP-${prefix}-${String(id).padStart(6, "0")}`;
}

/** Ambil klaim petugas lengkap untuk slip (opsional terikat tenant). */
export async function getKlaimById(id: number, tenantScope?: TenantScope) {
  const row = await prisma.klaimPetugas.findUnique({
    where: { id },
    include: {
      petugas: { select: { id: true, userId: true, tenantId: true, nama: true, jabatan: true } },
      diperiksaBy: { select: { nama: true } },
    },
  });
  if (!row) return null;
  const recordTenantId = row.tenantId ?? row.petugas?.tenantId ?? null;
  return matchesTenantScope(recordTenantId, tenantScope) ? row : null;
}

/** Ambil pengeluaran lengkap untuk slip (opsional terikat tenant). */
export async function getPengeluaranById(id: number, tenantScope?: TenantScope) {
  const row = await prisma.pengeluaran.findUnique({
    where: { id },
    include: {
      dicatatBy: { select: { id: true, tenantId: true, nama: true } },
    },
  });
  if (!row) return null;
  const recordTenantId = row.tenantId ?? row.dicatatBy?.tenantId ?? null;
  return matchesTenantScope(recordTenantId, tenantScope) ? row : null;
}
