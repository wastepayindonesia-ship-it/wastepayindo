import { NextResponse } from "next/server";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import { persistBase64Image } from "@/lib/server/media-storage";
import {
  assertTenantOwnership,
  getTenantDb,
  getTenantFromRequest,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";

export const dynamic = "force-dynamic";

const PUBLIC_BAYAR_METHODS = ["qris", "transfer"] as const;

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

/**
 * POST /api/pickup/order/[noOrder]/bayar
 * Unggah bukti pembayaran QRIS / Transfer Bank dari halaman status publik tanpa login.
 * Status bayar tetap "belum_bayar" sampai diverifikasi oleh kasir/admin di backoffice.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ noOrder: string }> }
) {
  try {
    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json(
        { ok: false, error: "Portal pembayaran pickup hanya tersedia pada domain mitra operasional." },
        { status: 403, headers: buildCorsHeaders(request) }
      );
    }

    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const rateKey = `pickup-bayar:${ip}`;
    if (!(await allowAttempt(rateKey, { max: 10, windowMs: 15 * 60 * 1000 }))) {
      return NextResponse.json(
        { ok: false, error: "Terlalu banyak percobaan unggah bukti. Coba lagi nanti." },
        {
          status: 429,
          headers: {
            ...buildCorsHeaders(request),
            "Retry-After": String(retryAfterSeconds(rateKey)),
          },
        }
      );
    }

    const db = getTenantDb(tenantCtx.tenant);
    const { noOrder } = await params;
    const decodedNoOrder = decodeURIComponent(noOrder);

    const existing = await db.pesananPickup.findUnique({
      where: { noOrder: decodedNoOrder },
    });

    assertTenantOwnership(existing, tenantCtx.tenant.id, "Pesanan Penjemputan", tenantCtx.isPilot);
    if (!tenantCtx.isPilot && !existing.tenantId) {
      throw new TenantIsolationError(403, "Pesanan tidak ditemukan pada mitra ini.");
    }

    if (existing.status === "dibatalkan") {
      return NextResponse.json(
        { ok: false, error: "Pesanan yang sudah dibatalkan tidak dapat dibayar." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    if (existing.statusBayar === "lunas") {
      return NextResponse.json(
        { ok: false, error: "Pesanan ini sudah berstatus LUNAS." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const body = await request.json();
    const { metodeBayar, buktiBayar } = body;

    if (!buktiBayar || typeof buktiBayar !== "string" || !buktiBayar.trim()) {
      return NextResponse.json(
        { ok: false, error: "Foto/screenshot bukti pembayaran wajib diunggah." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const safeMetode = (PUBLIC_BAYAR_METHODS as readonly string[]).includes(metodeBayar)
      ? metodeBayar
      : "qris";

    const savedUrl = await persistBase64Image(
      buktiBayar,
      "pembayaran",
      existing.tenantId || tenantCtx.tenant.id
    );

    if (!savedUrl || (!savedUrl.startsWith("/uploads/") && !savedUrl.startsWith("http"))) {
      return NextResponse.json(
        { ok: false, error: "Format gambar bukti pembayaran tidak valid." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const updated = await db.pesananPickup.update({
      where: { id: existing.id },
      data: {
        buktiBayar: savedUrl,
        metodeBayarAktual: safeMetode,
      },
      include: {
        kategoriPickup: true,
        petugas: {
          select: { id: true, nama: true, noTelepon: true, foto: true },
        },
        kendaraan: {
          select: { id: true, nama: true, jenis: true, platNomor: true },
        },
      },
    });

    return NextResponse.json(
      {
        ok: true,
        message: "Bukti pembayaran berhasil dikirim dan sedang menunggu verifikasi kasir.",
        data: updated,
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error submitting pickup payment proof:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal mengirim bukti pembayaran pickup." },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
