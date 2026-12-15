import { configuredAppMode } from "@/lib/demo/config";

export interface SupabaseUploadInput {
  buffer: Buffer | Uint8Array;
  objectPath: string;
  contentType: string;
}

/**
 * Memeriksa apakah kredensial Supabase Storage tersedia di environment.
 */
export function isSupabaseStorageConfigured(): boolean {
  if (configuredAppMode() === "demo") return false;
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return Boolean(url && key && /^https?:\/\//i.test(url));
}

/**
 * Mengunggah buffer media ke Supabase Storage bucket publik menggunakan REST API
 * dan mengembalikan URL publik HTTPS-nya.
 */
export async function uploadBufferToSupabaseStorage(
  input: SupabaseUploadInput
): Promise<string> {
  if (configuredAppMode() === "demo") {
    throw new Error("Supabase Storage dinonaktifkan pada mode demo.");
  }
  const baseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "wastepay-uploads";

  if (!baseUrl || !serviceKey) {
    throw new Error("SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi.");
  }

  const normalizedPath = input.objectPath
    .replace(/^\/+/, "")
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  const uploadUrl = `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${normalizedPath}`;

  const body = new Uint8Array(
    input.buffer.buffer,
    input.buffer.byteOffset,
    input.buffer.byteLength
  );

  const response = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": input.contentType,
      "x-upsert": "true",
    },
    body: body as unknown as BodyInit,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Supabase Storage upload gagal (${response.status}): ${errText || response.statusText}`
    );
  }

  return `${baseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${normalizedPath}`;
}
