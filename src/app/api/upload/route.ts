import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import crypto from "crypto";
import { getSession } from "@/lib/auth";
import { resolveTenantWithDbFallback } from "@/lib/tenant";
import {
  isSupabaseStorageConfigured,
  uploadBufferToSupabaseStorage,
} from "@/lib/server/supabase-storage";

export async function POST(request: Request) {
  try {
    const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
    const tenantCtx = await resolveTenantWithDbFallback(rawHost);
    const session = await getSession(request);
    const tenantId = !tenantCtx.isCore ? tenantCtx.tenant?.id : (session?.tenantId || tenantCtx.tenant?.id || "common");

    const contentType = request.headers.get("content-type") || "";
    let buffer: Buffer;
    let ext = ".jpg";
    let fileMime = "image/jpeg";

    if (contentType.includes("application/json")) {
      const body = await request.json();
      if (!body.image || typeof body.image !== "string") {
        return NextResponse.json({ error: "Data gambar tidak valid" }, { status: 400 });
      }
      const match = body.image.match(/^data:image\/([a-zA-Z0-9+]+);base64,/);
      if (match) {
        const sub = match[1].toLowerCase();
        if (sub === "png") {
          ext = ".png";
          fileMime = "image/png";
        } else if (sub === "webp") {
          ext = ".webp";
          fileMime = "image/webp";
        }
      }
      const base64Data = body.image.replace(/^data:image\/[a-zA-Z0-9+]+;base64,/, "");
      buffer = Buffer.from(base64Data, "base64");
    } else {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;
      if (!file) {
        return NextResponse.json({ error: "File tidak ditemukan" }, { status: 400 });
      }
      buffer = Buffer.from(await file.arrayBuffer());
      if (file.size > 5 * 1024 * 1024) {
        return NextResponse.json({ error: "Ukuran file terlalu besar (Maks 5MB)" }, { status: 400 });
      }
      ext = path.extname(file.name) || ".jpg";
      if (file.type) {
        fileMime = file.type;
      }
    }

    const filename = `${crypto.randomBytes(16).toString("hex")}${ext}`;
    const safeTenantSlug = tenantId ? tenantId.replace(/[^a-zA-Z0-9_-]/g, "_") : "";

    if (isSupabaseStorageConfigured()) {
      const objectPath = safeTenantSlug
        ? `tenants/${safeTenantSlug}/${filename}`
        : filename;
      const publicUrl = await uploadBufferToSupabaseStorage({
        buffer,
        objectPath,
        contentType: fileMime,
      });
      return NextResponse.json({
        ok: true,
        url: publicUrl,
      });
    }

    const safeTenantDir = safeTenantSlug ? path.join("tenants", safeTenantSlug) : "";
    const uploadDir = path.join(process.cwd(), "public", "uploads", safeTenantDir);
    
    try {
      await mkdir(uploadDir, { recursive: true });
    } catch {
      // Abaikan jika direktori sudah ada
    }
    
    const filePath = path.join(uploadDir, filename);
    await writeFile(filePath, buffer);

    const publicUrl = safeTenantDir
      ? `/uploads/${safeTenantDir.replace(/\\/g, "/")}/${filename}`
      : `/uploads/${filename}`;

    return NextResponse.json({ 
      ok: true,
      url: publicUrl,
    });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: "Gagal mengunggah file" }, { status: 500 });
  }
}
