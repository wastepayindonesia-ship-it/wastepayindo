import { prisma } from "./prisma";
import { withTenantWhere, type TenantScope } from "./tenant";

/**
 * Modul invoice — meniru pola tagihan ISP (contoh: skylite.id).
 *
 * Nomor invoice: INV/{kodePelanggan}/{YYYYMM}
 * Contoh:       INV/2602163562/202606
 *
 * Struktur halaman:
 *  - /bayar-tagihan?invoice=...  → kartu status tagihan + aksi bayar
 *  - /invoice-tagihan?invoice=... → invoice printable (PDF via window.print)
 *
 * CATATAN: helper format murni (tanpa database) dipindah ke
 * src/lib/invoice-format.ts agar aman dipakai dari komponen client.
 * Modul ini hanya untuk fungsi yang butuh Prisma (server-only).
 */
export * from "./invoice-format";

/** Ambil tagihan berdasarkan nomor invoice (untuk halaman publik), opsional terikat tenant */
export async function getTagihanByNoInvoice(
  noInvoice: string,
  tenantScope?: { tenantId: string; isPilot?: boolean }
) {
  const invoice = decodeURIComponent(noInvoice).trim();

  const tagihan = await prisma.tagihan.findUnique({
    where: { noInvoice: invoice },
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
          rtRw: true,
          patokanLokasi: true,
          skemaBayar: true,
          namaGrupKolektif: true,
          indukKolektif: {
            select: {
              id: true,
              nama: true,
              noTelepon: true,
              kodePelanggan: true,
              namaGrupKolektif: true,
            },
          },
          kelurahan: { select: { nama: true } },
        },
      },
      pembayaran: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          metode: true,
          status: true,
          jumlah: true,
          tanggal: true,
          createdAt: true,
          catatan: true,
          verifiedBy: { select: { nama: true } },
          duitkuTransaction: { select: { orderId: true, reference: true } },
        },
      },
    },
  });

  if (!tagihan || tagihan.deletedAt) return null;
  if (tenantScope) {
    const recordTenantId = tagihan.tenantId ?? tagihan.pelanggan?.tenantId ?? null;
    if (recordTenantId) {
      if (recordTenantId !== tenantScope.tenantId) return null;
    } else if (!tenantScope.isPilot) {
      return null;
    }
  }
  return tagihan;
}

/**
 * Ambil semua tagihan aktif untuk satu periode (bulan/tahun) — untuk cetak
 * massal (/tagihan-cetak). Diurutkan per wilayah lalu kode pelanggan agar
 * petugas mudah mendistribusikan tagihan per blok.
 */
export async function getTagihanMassal(
  bulan: number,
  tahun: number,
  tenantScope?: TenantScope
) {
  return prisma.tagihan.findMany({
    where: withTenantWhere(
      {
        bulan,
        tahun,
        deletedAt: null,
      },
      tenantScope
    ),
    include: {
      pelanggan: {
        select: {
          id: true,
          nama: true,
          noTelepon: true,
          kodePelanggan: true,
          alamat: true,
          kategori: true,
          patokanLokasi: true,
          rtRw: true,
          kelurahanId: true,
          kelurahan: { select: { nama: true } },
        },
      },
      pembayaran: {
        where: { status: "terverifikasi" },
        orderBy: { createdAt: "desc" },
        select: { id: true, metode: true, createdAt: true },
        take: 1,
      },
    },
    orderBy: [
      { pelanggan: { kelurahan: { nama: "asc" } } },
      { pelanggan: { kodePelanggan: "asc" } },
    ],
  });
}
