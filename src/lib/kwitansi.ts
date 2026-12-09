import { prisma } from "./prisma";
import { matchesTenantScope, type TenantScope } from "./tenant";

/**
 * Modul kwitansi (bukti pembayaran) — pola server-only (import prisma).
 * Helper format murni tetap ada di invoice-format.ts agar aman dari komponen client.
 */

/** Format nomor kwitansi dari id pembayaran: KW-000123 */
export function formatNoKwitansi(id: number): string {
  return `KW-${String(id).padStart(6, "0")}`;
}

/** Ambil pembayaran lengkap untuk halaman kwitansi (/kwitansi/[id]), opsional terikat tenant. */
export async function getPembayaranById(id: number, tenantScope?: TenantScope) {
  const row = await prisma.pembayaran.findUnique({
    where: { id },
    include: {
      pelanggan: {
        select: {
          id: true,
          tenantId: true,
          nama: true,
          noTelepon: true,
          kodePelanggan: true,
          alamat: true,
          kategori: true,
          kelurahanId: true,
          kelurahan: { select: { nama: true } },
        },
      },
      tagihan: {
        select: {
          id: true,
          tenantId: true,
          noInvoice: true,
          bulan: true,
          tahun: true,
          jumlah: true,
          denda: true,
          keterangan: true,
          jatuhTempo: true,
        },
      },
      verifiedBy: { select: { id: true, nama: true, role: true } },
      duitkuTransaction: { select: { orderId: true, statusCode: true } },
    },
  });
  if (!row) return null;
  const recordTenantId =
    row.tenantId ?? row.pelanggan?.tenantId ?? row.tagihan?.tenantId ?? null;
  return matchesTenantScope(recordTenantId, tenantScope) ? row : null;
}
