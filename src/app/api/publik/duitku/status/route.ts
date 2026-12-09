import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDuitkuTransactionStatus } from "@/lib/duitku";
import { resolveTenantPaymentSettings } from "@/lib/duitku-tenant";
import { syncDuitkuPayment } from "@/lib/duitku-sync";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import { getTenantFromRequest } from "@/lib/tenant";

/**
 * GET /api/publik/duitku/status?orderId=DW-...
 * Live-check status transaksi langsung ke Duitku (fallback saat webhook tidak terjangkau),
 * lalu sinkronkan status pembayaran & tagihan.
 */
export async function GET(request: Request) {
  // Rate limit per IP — tiap request memicu panggilan API Duitku; polling normal ~6-10/menit.
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await allowAttempt(`duitku-status:${ip}`, { max: 180, windowMs: 15 * 60 * 1000 }))) {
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

  // Cross-tenant protection: jika request berasal dari domain tenant, pastikan transaksi milik tenant tersebut
  if (tenantCtx.isValid && !tenantCtx.isCore) {
    const belongsToTenant = dt.tenantId === tenantCtx.tenant.id || (tenantCtx.isPilot && !dt.tenantId);
    if (!belongsToTenant) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan pada instansi ini" }, { status: 404 });
    }
  }

  const orderId = dt.orderId;
  const paymentSettings =
    tenantCtx.isValid && !tenantCtx.isCore
      ? await resolveTenantPaymentSettings(tenantCtx.tenant)
      : null;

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

  return NextResponse.json({
    orderId,
    duitkuStatus: {
      statusCode: st.statusCode,
      statusMessage: st.statusMessage,
      reference: st.reference,
      amount: st.amount,
    },
    pembayaranStatus: pembayaran?.status,
    tagihanStatus: tagihan?.status,
    tanggalLunas: tagihan?.tanggalLunas,
  });
}
