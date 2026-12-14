import { NextResponse } from "next/server";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { requireMarketplaceAdmin } from "@/lib/marketplace/admin-auth";
import {
  isSupabaseStorageConfigured,
  uploadBufferToSupabaseStorage,
} from "@/lib/server/supabase-storage";

export const dynamic = "force-dynamic";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

function detectImageExtensionByMagic(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return ".png";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return ".webp";
  }
  return null;
}

export async function POST(request: Request) {
  const auth = await requireMarketplaceAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ ok: false, error: "File gambar wajib dipilih" }, { status: 400 });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json({ ok: false, error: "Ukuran gambar maksimal 5MB" }, { status: 400 });
    }

    const mimeExt = ALLOWED_MIME_EXT[file.type.toLowerCase()];
    if (!mimeExt) {
      return NextResponse.json(
        { ok: false, error: "Format gambar harus JPG, PNG, atau WEBP" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const magicExt = detectImageExtensionByMagic(buffer);
    if (!magicExt) {
      return NextResponse.json(
        { ok: false, error: "File bukan gambar JPG/PNG/WEBP yang valid" },
        { status: 400 }
      );
    }

    const safeTenantDir = auth.tenantId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const filename = `mkt_${Date.now()}_${crypto.randomBytes(8).toString("hex")}${magicExt}`;

    if (isSupabaseStorageConfigured()) {
      const publicUrl = await uploadBufferToSupabaseStorage({
        buffer,
        objectPath: `tenants/${safeTenantDir}/marketplace/${filename}`,
        contentType: file.type.toLowerCase(),
      });
      return NextResponse.json({
        ok: true,
        url: publicUrl,
      });
    }

    const uploadDir = path.join(
      process.cwd(),
      "public",
      "marketplace-images",
      "tenants",
      safeTenantDir,
      "marketplace"
    );
    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, filename), buffer);

    return NextResponse.json({
      ok: true,
      url: `/marketplace-images/tenants/${safeTenantDir}/marketplace/${filename}`,
    });
  } catch (err) {
    console.error("[POST /api/admin/marketplace/upload-image] Error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal mengunggah gambar produk" },
      { status: 500 }
    );
  }
}
