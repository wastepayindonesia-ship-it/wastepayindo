import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { withTenantRequest } from "@/lib/tenant/authorized-request";
import {
  generateGoogleContactsCsv,
  generateVCard,
  type PelangganForContact,
} from "@/lib/google-contacts";

/**
 * GET /api/pelanggan/export-google-contacts?format=csv|vcf&status=&kategori=&kelurahanId=
 * Ekspor data pelanggan dalam format standar Google Contacts (CSV atau vCard .vcf).
 *
 * ## Model keamanan (SEC-19)
 *
 * Sebelumnya handler ini hanya memakai `requireRole(request, "petugas")`:
 *
 *  1. **Tidak ada scope tenant.** `prisma.pelanggan.findMany` memakai
 *     `where: { deletedAt: null }` tanpa `tenantId`, sehingga siapa pun dengan
 *     level `petugas` di tenant A dapat mengunduh **seluruh** data pelanggan
 *     semua tenant dalam satu file — nama, nomor telepon, alamat. Itu ekspor PII
 *     massal lintas tenant, bukan sekadar IDOR per-ID.
 *  2. **Petugas angkut boleh mengekspor.** Peran terendah (10) cukup, padahal
 *     ekspor kontak massal bukan tugas lapangan.
 *  3. **Tanpa jejak audit.** Tidak ada catatan siapa mengekspor apa.
 *
 * Perbaikan:
 *  - `requireTenantContext(request, "admin")` — otorisasi dari role membership,
 *    bukan role global; ekspor PII massal dibatasi ke `admin` ke atas.
 *  - Seluruh query di-scope `tenantId` lewat `withTenantWhere`.
 *  - `kelurahanId`/`status`/`kategori` hanya menyaring, tidak pernah memperluas.
 *  - Setiap ekspor dicatat ke `AuditLog` (jumlah baris, filter, format) —
 *    tanpa menuliskan isi PII ke log.
 *  - Nama file menyertakan slug tenant agar ekspor tidak tertukar antar mitra.
 *
 * Catatan: endpoint ini **tidak** menyinkronkan ke akun Google mana pun. Ia
 * hanya menghasilkan berkas CSV/vCard yang diunduh pengguna. Tidak ada
 * kredensial OAuth Google yang dipakai di sini.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const format = (searchParams.get("format") || "csv").toLowerCase();
  const status = searchParams.get("status");
  const kategori = searchParams.get("kategori");
  const kelurahanId = searchParams.get("kelurahanId");

  const filters: Record<string, unknown> = { deletedAt: null };
  if (status) filters.status = status;
  if (kategori) filters.kategori = kategori;
  if (kelurahanId && !isNaN(parseInt(kelurahanId, 10))) {
    filters.kelurahanId = parseInt(kelurahanId, 10);
  }

  // D3.2: ekspor PII massal berjalan di dalam transaksi ber-konteks tenant,
  // sehingga RLS fail-closed ikut membatasi hasil (defense in depth, bukan hanya
  // filter aplikasi).
  const result = await withTenantRequest(request, "admin", async (tx, context) => {
    if (context.estateScope !== "tenant_all") return null;
    const pelangganList = await tx.pelanggan.findMany({
      where: { ...filters, tenantId: context.tenantId },
      include: {
        kelurahan: true,
        wilayah: { include: { zona: true } },
        paket: true,
      },
      orderBy: [{ kelurahanId: "asc" }, { nama: "asc" }],
    });
    await logAudit(
      "create", "PelangganExport", context.user.id, undefined,
      { format: format === "vcf" || format === "vcard" ? "vcf" : "csv", jumlah: pelangganList.length,
        filter: { status, kategori, kelurahanId }, oleh: context.user.id },
      { tx, tenantId: context.tenantId }
    );
    return pelangganList;
  });

  if (!result.ok) return result.response;
  if (!result.data) return NextResponse.json({ error: "Akses ekspor ditolak" }, { status: 403 });
  const { data: pelangganList, context } = result;

  const today = new Date().toISOString().split("T")[0];
  const slug = (context.tenantSlug || "tenant").replace(/[^a-z0-9-]/gi, "-");
  const baseName = `google_contacts_${slug}_${today}`;

  if (format === "vcf" || format === "vcard") {
    const vcfContent = generateVCard(
      pelangganList as unknown as PelangganForContact[],
      `Pelanggan ${context.tenant.branding?.namaMitra ?? "WastePay"}`
    );

    return new NextResponse(vcfContent, {
      headers: {
        "Content-Type": "text/vcard; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseName}.vcf"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // Default: Google Contacts CSV
  const csvContent = generateGoogleContactsCsv(
    pelangganList as unknown as PelangganForContact[],
    `Pelanggan ${context.tenant.branding?.namaMitra ?? "WastePay"}`
  );

  return new NextResponse("\uFEFF" + csvContent, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${baseName}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
