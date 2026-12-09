import { writeFile, mkdir } from "fs/promises";
import path from "path";
import crypto from "crypto";
import {
  isSupabaseStorageConfigured,
  uploadBufferToSupabaseStorage,
} from "@/lib/server/supabase-storage";

/**
 * Mendeteksi apakah string adalah Base64 image payload.
 * Jika Supabase Storage terkonfigurasi, unggah ke Supabase Storage bucket per tenant.
 * Jika tidak (mode dev lokal / pengujian), simpan ke filesystem terisolasi (/public/uploads/tenants/[tenantId]/[subfolder]/...).
 * Jika bukan Base64 (misal sudah berupa URL "/uploads/..." atau "https://..."), kembalikan apa adanya.
 */
export async function persistBase64Image(
  dataStr: string | null | undefined,
  subfolder: "pelanggan" | "pembayaran" | "komplain" | "marketplace" = "pelanggan",
  tenantId?: string | null
): Promise<string | null | undefined> {
  if (!dataStr || typeof dataStr !== "string") return dataStr;

  const trimmed = dataStr.trim();
  const isDataUri = trimmed.startsWith("data:image/");
  const isJpegRaw = trimmed.startsWith("/9j/") || trimmed.startsWith("/9j+");
  const isPngRaw = trimmed.startsWith("iVBORw0KGgo");
  const isWebpRaw = trimmed.startsWith("UklGR");
  const isRawBase64 =
    isJpegRaw ||
    isPngRaw ||
    isWebpRaw ||
    (!trimmed.startsWith("/") && !trimmed.startsWith("http") && trimmed.length > 500);

  if (!isDataUri && !isRawBase64) {
    return dataStr; // Sudah berupa URL atau path biasa
  }

  try {
    let ext = ".jpg";
    let contentType = "image/jpeg";
    let base64Data = trimmed;

    if (isDataUri) {
      const match = trimmed.match(/^data:image\/([a-zA-Z0-9+]+);base64,/);
      if (match) {
        const mimeSub = match[1].toLowerCase();
        if (mimeSub === "png") {
          ext = ".png";
          contentType = "image/png";
        } else if (mimeSub === "webp") {
          ext = ".webp";
          contentType = "image/webp";
        }
        base64Data = trimmed.replace(/^data:image\/[a-zA-Z0-9+]+;base64,/, "");
      }
    } else if (isPngRaw) {
      ext = ".png";
      contentType = "image/png";
    } else if (isWebpRaw) {
      ext = ".webp";
      contentType = "image/webp";
    }

    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.length < 20) return dataStr; // Bukan buffer gambar valid

    const hash = crypto.randomBytes(8).toString("hex");
    const filename = `${subfolder}_${Date.now()}_${hash}${ext}`;

    // Segmentasi folder per tenant untuk isolasi berkas media
    const safeTenantSlug = tenantId ? tenantId.replace(/[^a-zA-Z0-9_-]/g, "_") : "";

    if (isSupabaseStorageConfigured()) {
      const objectPath = safeTenantSlug
        ? `tenants/${safeTenantSlug}/${subfolder}/${filename}`
        : `${subfolder}/${filename}`;
      return await uploadBufferToSupabaseStorage({
        buffer,
        objectPath,
        contentType,
      });
    }

    const safeTenantDir = safeTenantSlug ? path.join("tenants", safeTenantSlug) : "";
    const uploadDir = path.join(process.cwd(), "public", "uploads", safeTenantDir, subfolder);

    await mkdir(uploadDir, { recursive: true });
    const fullPath = path.join(uploadDir, filename);
    await writeFile(fullPath, buffer);

    return safeTenantDir
      ? `/uploads/${safeTenantDir.replace(/\\/g, "/")}/${subfolder}/${filename}`
      : `/uploads/${subfolder}/${filename}`;
  } catch (err) {
    console.error("[persistBase64Image Error]", err);
    return dataStr;
  }
}
