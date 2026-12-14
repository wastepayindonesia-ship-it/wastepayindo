import { NextResponse } from "next/server";
import crypto from "crypto";
import { createPayment, duitkuCallbackUrl, getAppBaseUrl } from "@/lib/duitku";
import { resolveTenantPaymentSettings } from "@/lib/duitku-tenant";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";
import {
  assertTenantOwnership,
  getTenantDb,
  getTenantFromRequest,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

/**
 * POST /api/pickup/order/[noOrder]/duitku
 * Buat transaksi QRIS / Pembayaran Instan Duitku untuk pesanan pickup insidental/komersial.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ noOrder: string }> }
) {
  try {
    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json(
        { ok: false, error: "Pembayaran online hanya tersedia pada domain mitra operasional." },
        { status: 403, headers: buildCorsHeaders(request) }
      );
    }

    const paymentSettings = await resolveTenantPaymentSettings(tenantCtx.tenant);
    if (!paymentSettings.duitkuAktif) {
      return NextResponse.json(
        { ok: false, error: "Gateway pembayaran otomatis belum diaktifkan pada mitra ini." },
        { status: 503, headers: buildCorsHeaders(request) }
      );
    }

    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const limitKey = `pickup-duitku:${ip}`;
    if (!(await allowAttempt(limitKey, { max: 12, windowMs: 15 * 60 * 1000 }))) {
      const retry = retryAfterSeconds(limitKey);
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak permintaan pembayaran. Coba lagi dalam ${Math.ceil(retry / 60)} menit.` },
        { status: 429, headers: { ...buildCorsHeaders(request), "Retry-After": String(retry) } }
      );
    }

    const db = getTenantDb(tenantCtx.tenant);
    const { noOrder } = await params;
    const decodedNoOrder = decodeURIComponent(noOrder);

    const order = await db.pesananPickup.findUnique({
      where: { noOrder: decodedNoOrder },
      include: { kategoriPickup: true },
    });

    assertTenantOwnership(order, tenantCtx.tenant.id, "Pesanan Penjemputan", tenantCtx.isPilot);
    if (!tenantCtx.isPilot && !order.tenantId) {
      throw new TenantIsolationError(403, "Pesanan tidak ditemukan pada mitra ini.");
    }

    if (order.status === "dibatalkan") {
      return NextResponse.json(
        { ok: false, error: "Pesanan yang sudah dibatalkan tidak dapat dibayar." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }
    if (order.statusBayar === "lunas") {
      return NextResponse.json(
        { ok: false, error: "Pesanan ini sudah lunas." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const body = await request.json().catch(() => ({}));
    const paymentMethod = String(body?.paymentMethod || "SQ").toUpperCase();
    if (!["SQ", "SP", "NQ", "BC", "M2", "BR", "I1"].includes(paymentMethod)) {
      return NextResponse.json(
        { ok: false, error: "Metode pembayaran online tidak didukung." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const tagihanPokok = Math.max(1000, Math.round(order.biayaFinal ?? order.estimasiBiaya));
    const isQris = ["SQ", "SP", "NQ"].includes(paymentMethod);
    const biayaAdmin = isQris ? paymentSettings.qrisAdminFee : paymentSettings.vaAdminFee;
    const totalAmount = tagihanPokok + biayaAdmin;

    const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const merchantOrderId = `PK-${order.id}-${suffix}`;
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || undefined;
    const baseUrl = getAppBaseUrl(host);

    const dt = await createPayment({
      orderId: merchantOrderId,
      amount: totalAmount,
      paymentMethod,
      productDetails: `Jemput Sampah ${order.noOrder} (${order.kategoriPickup?.nama || "On-Demand"})`,
      customerVaName: order.namaPemesan,
      phoneNumber: order.noTelepon || undefined,
      callbackUrl: duitkuCallbackUrl(host),
      returnUrl: `${baseUrl}/pickup/order/${encodeURIComponent(order.noOrder)}?duitkuOrderId=${encodeURIComponent(merchantOrderId)}`,
      merchantCodeOverride: paymentSettings.gatewayCreds?.merchantCode,
      apiKeyOverride: paymentSettings.gatewayCreds?.apiKey,
    });

    return NextResponse.json(
      {
        ok: true,
        orderId: merchantOrderId,
        reference: dt.reference,
        paymentUrl: dt.paymentUrl,
        qrString: dt.qrString || null,
        tagihanPokok,
        biayaAdmin,
        totalBayar: totalAmount,
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    const msg = error instanceof Error ? error.message : "Gagal membuat pembayaran QRIS.";
    console.error("Error creating pickup Duitku payment:", error);
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
