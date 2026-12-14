import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDuitkuTransactionStatus } from "@/lib/duitku";
import { resolveTenantPaymentSettings } from "@/lib/duitku-tenant";
import { syncDuitkuPayment } from "@/lib/duitku-sync";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import { getTenantFromRequest } from "@/lib/tenant";

/**
 * GET /api/publik/duitku/status?orderId=DW-... | ?invoice=INV/...
 *
 * Live-check status transaksi ke Duitku (fallback saat webhook tidak terjangkau),
 * lalu sinkronkan status pembayaran & tagihan.
 *
 * ## Model keamanan (SEC-19)
 *
 * Endpoint ini memang publik — pelanggan menekan "cek status" dari halaman
 * pembayaran tanpa login. Karena itu yang dijaga adalah **ruang lingkup data**,
 * bukan sekadar autentikasi:
 *
 *  1. Status pembayaran **tidak** pernah ditentukan klien. `statusCode`,
 *     `reference`, dan `amount` diambil dari respons gateway
 *     (`getDuitkuTransactionStatus`), bukan dari query/body. `syncDuitkuPayment`
 *     hanya menaikkan status menjadi `terverifikasi` bila gateway menyatakan
 *     sukses (`isSuccessStatusCode`).
 *  2. Kepemilikan tenant diverifikasi terhadap domain request. Transaksi tenant
 *     lain → 404 (bukan 403) agar keberadaannya tidak dapat dipastikan.
 *  3. Bila `TenantPaymentConfig` tenant memakai kredensial **dedicated**,
 *     endpoint ini menolak (`403`) karena Duitku menandatangani respons dengan
 *     kredensial merchant. Memakai kredensial platform untuk memeriksa transaksi
 *     merchant lain akan gagal verifikasi — dan bila tetap "berhasil", itu
 *     berarti status tenant lain yang tersinkron. Fail-closed.
 *  4. Respons diminimalkan: `reference` (nomor referensi internal gateway) dan
 *     `amount` tidak dikembalikan. UI hanya memakai `statusCode`,
 *     `statusMessage`, status pembayaran, dan status tagihan.
 *  5. Rate limit per IP dinaikkan bobotnya karena setiap request memicu panggilan
 *     API gateway berbayar.
 */
export async function GET(request: Request) {
  // Rate limit per IP — tiap request memicu panggilan API Duitku; polling normal ~6-10/menit.
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await allowAttempt(`duitku-status:${ip}`, { max: 60, windowMs: 15 * 60 * 1000 }))) {
    return NextResponse.json(
      { error: "Terlalu banyak percobaan. Coba lagi nanti." },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds(`duitku-status:${ip}`)) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const orderIdParam = searchParams.get("orderId")?.trim();
  const invoice = searchParams.get("invoice")?.trim();

  if (!orderIdParam && !invoice) {
    return NextResponse.json({ error: "orderId atau invoice wajib diisi" }, { status: 400 });
  }

  const tenantCtx = await getTenantFromRequest(request);

  const dt = orderIdParam
    ? await prisma.duitkuTransaction.findUnique({
        where: { orderId: orderIdParam },
        include: { pembayaran: { include: { tagihan: true } } },
      })
    : invoice
    ? await prisma.duitkuTransaction.findFirst({
        where: {
          OR: [
            { orderId: invoice },
            { pembayaran: { tagihan: { noInvoice: invoice } } },
          ],
        },
        include: { pembayaran: { include: { tagihan: true } } },
        orderBy: { id: "desc" },
      })
    : null;

  if (!dt) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }

  // Cross-tenant protection: jika request berasal dari domain tenant, pastikan transaksi milik tenant tersebut.
  // Tenant tak dikenal / core tidak boleh memeriksa transaksi mitra mana pun.
  if (!tenantCtx.isValid || tenantCtx.isCore) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }

  const belongsToTenant =
    dt.tenantId === tenantCtx.tenant.id || (tenantCtx.isPilot && !dt.tenantId);
  if (!belongsToTenant) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }

  const orderId = dt.orderId;
  const paymentSettings = await resolveTenantPaymentSettings(tenantCtx.tenant);

  // Kredensial dedicated: verifikasi status hanya sah dengan kredensial merchant
  // pemilik transaksi. Memakai kredensial platform akan memeriksa merchant lain.
  if (paymentSettings?.gatewayCreds) {
    return NextResponse.json(
      {
        error: "Cek status otomatis tidak tersedia untuk gateway khusus mitra.",
        code: "DEDICATED_GATEWAY_STATUS_UNSUPPORTED",
      },
      { status: 403 }
    );
  }

  const st = await getDuitkuTransactionStatus(orderId, paymentSettings?.gatewayCreds);
  if (!st) {
    return NextResponse.json(
      { error: "Tidak dapat menghubungi Duitku. Coba lagi." },
      { status: 502 }
    );
  }

  try {
    await syncDuitkuPayment(
      dt.id,
      {
        statusCode: st.statusCode || null,
        statusMessage: st.statusMessage || null,
        reference: st.reference || dt.reference,
        amount: st.amount ? Number(st.amount) : undefined,
        rawResponse: JSON.stringify(st),
      },
      "status"
    );
  } catch {
    return NextResponse.json({ error: "Gagal sinkronisasi status" }, { status: 500 });
  }

  const pembayaran = await prisma.pembayaran.findUnique({
    where: { id: dt.pembayaranId },
    select: { status: true, metode: true },
  });
  const tagihan = await prisma.tagihan.findUnique({
    where: { id: dt.pembayaran.tagihanId },
    select: { status: true, tanggalLunas: true },
  });

  // Data minimization: `reference` dan `amount` dari gateway tidak dikembalikan.
  // `reference` adalah identitas transaksi internal gateway; `amount` sudah
  // tercermin pada status tagihan. UI tidak memakai keduanya.
  return NextResponse.json({
    orderId,
    duitkuStatus: {
      statusCode: st.statusCode,
      statusMessage: st.statusMessage,
    },
    pembayaranStatus: pembayaran?.status,
    tagihanStatus: tagihan?.status,
    tanggalLunas: tagihan?.tanggalLunas,
  });
}
