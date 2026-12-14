import { NextResponse } from "next/server";
import { readLegacyPrivateImage } from "@/lib/server/legacy-private-media";
import { withTenantRequest } from "@/lib/tenant/authorized-request";
import { detectPrivateImage, readPrivateImage } from "@/lib/server/private-media";

/**
 * Penyaji bukti pembayaran.
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant dan `findUnique({ where: { id } })`
 * polos — bukti transfer (data finansial) tenant lain dapat diambil hanya dengan
 * menebak ID. Kini akses dibatasi ke tenant pemilik baris dan hanya untuk peran
 * >= kasir; respon 404 agar keberadaan baris tenant lain tidak bocor.
 */

function parseImagePayload(foto: string): { buffer: Buffer; mimeType: string } | null {
  if (!foto) return null;
  const trimmed = foto.trim();

  // 1. Data URL (data:image/jpeg;base64,...)
  const dataUriMatch = trimmed.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (dataUriMatch) {
    const rawExt = dataUriMatch[1].toLowerCase();
    const mimeType = rawExt === "jpg" ? "image/jpeg" : `image/${rawExt}`;
    try {
      const buffer = Buffer.from(dataUriMatch[2], "base64");
      return detectPrivateImage(buffer) === mimeType ? { buffer, mimeType } : null;
    } catch {
      return null;
    }
  }

  // 2. Raw Base64 string (termasuk JPEG base64 yang diawali /9j/)
  const isJpegRaw = trimmed.startsWith("/9j/") || trimmed.startsWith("/9j+");
  const isPngRaw = trimmed.startsWith("iVBORw0KGgo");
  const isWebpRaw = trimmed.startsWith("UklGR");
  const isGifRaw = trimmed.startsWith("R0lGOD");

  if (
    isJpegRaw ||
    isPngRaw ||
    isWebpRaw ||
    isGifRaw ||
    (!trimmed.startsWith("/") && !trimmed.startsWith("http") && trimmed.length > 100)
  ) {
    let mimeType = "image/jpeg";
    if (isPngRaw) mimeType = "image/png";
    else if (isWebpRaw) mimeType = "image/webp";
    else if (isGifRaw) mimeType = "image/gif";

    try {
      const buffer = Buffer.from(trimmed, "base64");
      return detectPrivateImage(buffer) === mimeType ? { buffer, mimeType } : null;
    } catch {
      return null;
    }
  }

  return null;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const numId = Number(id);
    if (!Number.isSafeInteger(numId) || numId <= 0) {
      return new NextResponse("Not Found", { status: 404 });
    }

    // D3.3: bukti bayar (data finansial) dibaca di dalam transaksi ber-konteks
    // tenant. Baris tenant lain tetap 404 karena RLS + filter eksplisit.
    const result = await withTenantRequest(request, "kasir", (tx, ctx) => {
      if (ctx.estateScope === "deny" || (ctx.estateScope === "single_estate" && !ctx.estateId)) return Promise.resolve(null);
      return tx.pembayaran.findFirst({
        where: { id: numId, tenantId: ctx.tenantId,
          ...(ctx.estateScope === "single_estate" ? { pelanggan: { is: { tenantId: ctx.tenantId, house: { is: { tenantId: ctx.tenantId, estateId: ctx.estateId! } } } } } : {}),
        },
        select: { id: true, buktiBayar: true, pelangganId: true, tagihan: { select: { pelangganId: true, tenantId: true } } },
      });
    });
    if (!result.ok) return result.response;

    const pembayaran = result.data;
    if (!pembayaran || !pembayaran.buktiBayar || !pembayaran.tagihan ||
        pembayaran.tagihan.tenantId !== result.context.tenantId || pembayaran.tagihan.pelangganId !== pembayaran.pelangganId) {
      return new NextResponse("Not Found", { status: 404 });
    }

    const foto = pembayaran.buktiBayar.trim();
    if (foto.startsWith("private-media:")) {
      try {
        const image = await readPrivateImage(foto, "pembayaran", result.context.tenantId);
        if (!image) return new NextResponse("Not Found", { status: 404 });
        return new NextResponse(new Uint8Array(image.bytes), { headers: {
          "Content-Type": image.contentType, "Content-Length": String(image.bytes.length),
          "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        } });
      } catch { return new NextResponse("Not Found", { status: 404 }); }
    }

    // An external legacy URL is not proof of private resource ownership.
    if (foto.startsWith("http://") || foto.startsWith("https://")) {
      return new NextResponse("Not Found", { status: 404 });
    }

    // 2. Reconciled archive outside the public origin
    if (foto.startsWith("/uploads/") || foto.startsWith("uploads/")) {
      const diskData = await readLegacyPrivateImage(foto);
      if (diskData) {
        return new NextResponse(new Uint8Array(diskData.buffer), {
          headers: {
            "Content-Type": diskData.mimeType,
            "Content-Length": String(diskData.buffer.length),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
      return new NextResponse("Not Found", { status: 404 });
    }

    // 3. Base64 payload (data URI atau raw base64)
    const base64Data = parseImagePayload(foto);
    if (base64Data) {
      return new NextResponse(new Uint8Array(base64Data.buffer), {
        headers: {
          "Content-Type": base64Data.mimeType,
          "Content-Length": String(base64Data.buffer.length),
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    return new NextResponse("Invalid format", { status: 400 });
  } catch (err) {
    console.error("[API Bukti Bayar Error]:", err);
    return new NextResponse("Internal Error", { status: 500 });
  }
}
