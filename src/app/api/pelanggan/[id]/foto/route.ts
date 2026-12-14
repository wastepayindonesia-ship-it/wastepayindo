import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readLegacyPrivateImage } from "@/lib/server/legacy-private-media";
import { withTenantRequest } from "@/lib/tenant/authorized-request";
import { detectPrivateImage, readPrivateImage } from "@/lib/server/private-media";
import { persistBase64Image } from "@/lib/server/media-storage";
import { logAudit } from "@/lib/audit";
import { findActiveDriverTask } from '@/lib/server/driver-assignment';

/**
 * Penyaji foto rumah pelanggan.
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant dan `findUnique({ where: { id } })`
 * polos — siapa pun yang mengetahui ID pelanggan dapat mengambil foto rumahnya
 * lintas tenant. Kini akses dibatasi ke tenant pemilik baris; respon tetap 404
 * (bukan 403) agar keberadaan pelanggan tenant lain tidak dapat dipastikan.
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

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return new NextResponse("Not Found", { status: 404 });
  const result = await withTenantRequest(request, "admin", async (tx, context) => {
    if (context.estateScope !== "tenant_all") return { status: 403 as const };
    const customer = await tx.pelanggan.findFirst({ where: { id, tenantId: context.tenantId, deletedAt: null }, select: { id: true } });
    if (!customer) return { status: 404 as const };
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return { status: 415 as const };
    const reader = request.body?.getReader();
    if (!reader) return { status: 400 as const };
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 7_000_100) { await reader.cancel(); return { status: 413 as const }; }
      chunks.push(value);
    }
    let payload: unknown;
    try { payload = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return { status: 400 as const }; }
    const image = (payload as { image?: unknown } | null)?.image;
    if (typeof image !== "string") return { status: 400 as const };
    let reference: string | null | undefined;
    try { reference = await persistBase64Image(image, "pelanggan", context.tenantId); }
    catch { return { status: 400 as const }; }
    if (!reference?.startsWith("private-media:v1:pelanggan:")) return { status: 400 as const };
    await tx.pelanggan.update({ where: { id }, data: { fotoRumah: reference } });
    await logAudit("update", "Pelanggan", id, null, { fotoRumah: "updated" }, { tx, tenantId: context.tenantId, actorId: context.user.id });
    return { status: 200 as const };
  });
  if (!result.ok) return result.response;
  return NextResponse.json(result.data.status === 200 ? { ok: true, url: `/api/pelanggan/${id}/foto` } : { error: "Upload tidak tersedia" }, { status: result.data.status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = Number((await params).id);
    if (!Number.isSafeInteger(id) || id <= 0) return new NextResponse("Not Found", { status: 404 });

    // D3.2: baca PII di dalam transaksi ber-`app.current_tenant_id` sehingga
    // RLS fail-closed ikut menegakkan isolasi, bukan hanya filter aplikasi.
    const result = await withTenantRequest(request, "petugas", async (tx, context) => {
      if (context.estateScope === "deny" || (context.estateScope === "single_estate" && !context.estateId)) {
        return null;
      }
      if (context.role === 'petugas' && !await findActiveDriverTask(tx, context, { customerId: id })) return null;
      return tx.pelanggan.findFirst({
        where: {
          id, tenantId: context.tenantId, deletedAt: null,
          ...(context.estateScope === "single_estate" ? { house: { is: { tenantId: context.tenantId, estateId: context.estateId! } } } : {}),
        },
        select: { fotoRumah: true },
      });
    });
    if (!result.ok) return result.response;
    const pelanggan = result.data;

    if (!pelanggan || !pelanggan.fotoRumah) {
      return new NextResponse("Not Found", { status: 404 });
    }

    const foto = pelanggan.fotoRumah.trim();

    if (foto.startsWith("private-media:")) {
      try {
        const image = await readPrivateImage(foto, "pelanggan", result.context.tenantId);
        if (!image) return new NextResponse("Not Found", { status: 404 });
        return new NextResponse(new Uint8Array(image.bytes), { headers: {
          "Content-Type": image.contentType,
          "Content-Length": String(image.bytes.length),
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        } });
      } catch { return new NextResponse("Not Found", { status: 404 }); }
    }

    // A legacy external URL may be public and cannot prove object ownership.
    // Do not expose or proxy it until it has been reconciled and migrated.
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
      // Never redirect clients to an unauthenticated legacy origin.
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
    console.error("Error serving foto:", err);
    return new NextResponse("Internal Error", { status: 500 });
  }
}
