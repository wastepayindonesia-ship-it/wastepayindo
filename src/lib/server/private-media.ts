import "@/lib/server-only-guard";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { createSupabasePrivateMediaClient } from "@/lib/server/supabase-private-media";

export type PrivateMediaKind = "pelanggan" | "pembayaran" | "komplain";
export type MediaContentType = "image/jpeg" | "image/png" | "image/webp";
export interface PrivateMediaObject { bytes: Buffer; contentType: MediaContentType }
export interface PrivateMediaAdapter {
  put(key: string, object: PrivateMediaObject): Promise<void>;
  get(key: string): Promise<PrivateMediaObject | null>;
}
// Provider SDK must be configured separately with narrowly scoped credentials.
// No public URLs, signed URLs, ACL mutation or implicit bucket creation here.
export interface PrivateObjectStoreClient {
  bucketIsPrivate(): Promise<boolean>;
  putIfAbsent(key: string, object: PrivateMediaObject): Promise<void>;
  get(key: string): Promise<PrivateMediaObject | null>;
}
export function privateObjectStoreAdapter(client: PrivateObjectStoreClient): PrivateMediaAdapter {
  const verify = async (key: string) => {
    if (!/^(pelanggan|pembayaran|komplain)\/[a-f0-9]{64}\/[a-f0-9]{32}\.(jpeg|png|webp)$/.test(key)) throw new Error("Invalid private media key");
    if (!(await client.bucketIsPrivate())) throw new Error("Private bucket required");
  };
  return {
    async put(key, object) { await verify(key); await client.putIfAbsent(key, object); },
    async get(key) { await verify(key); return client.get(key); },
  };
}
const MAX_BYTES = 5 * 1024 * 1024;
const REFERENCE = /^private-media:v1:(pelanggan|pembayaran|komplain):([a-f0-9]{64}):([a-f0-9]{32}):(jpeg|png|webp)$/;
function tenantKey(tenantId: string): string {
  if (!tenantId || tenantId.trim() !== tenantId) throw new Error("Invalid media tenant");
  return createHash("sha256").update(tenantId).digest("hex");
}

export function detectPrivateImage(bytes: Buffer): MediaContentType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}
function parseReference(reference: string, kind: PrivateMediaKind, tenantId: string) {
  const match = REFERENCE.exec(reference);
  if (!match || match[1] !== kind || match[2] !== tenantKey(tenantId)) throw new Error("Invalid private media reference");
  return { key: `${match[1]}/${match[2]}/${match[3]}.${match[4]}`, contentType: `image/${match[4]}` as MediaContentType };
}
export function localPrivateMediaAdapter(root = path.join(process.cwd(), ".private-media")): PrivateMediaAdapter {
  // Local disk is not an acceptable implicit production/serverless backend.
  if (process.env.NODE_ENV === "production") throw new Error("Private media backend not configured for production");
  const absolute = path.resolve(root);
  const publicRoot = path.resolve(process.cwd(), "public");
  if (absolute === publicRoot || absolute.startsWith(publicRoot + path.sep)) throw new Error("Private media root cannot be public");
  const file = (key: string) => {
    if (!/^(pelanggan|pembayaran|komplain)\/[a-f0-9]{64}\/[a-f0-9]{32}\.(jpeg|png|webp)$/.test(key)) throw new Error("Invalid private media key");
    const result = path.resolve(absolute, key);
    if (!result.startsWith(absolute + path.sep)) throw new Error("Invalid private media path");
    return result;
  };
  return {
    async put(key, object) {
      const destination = file(key);
      await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
      await writeFile(destination, object.bytes, { mode: 0o600, flag: "wx" });
    },
    async get(key) {
      const destination = file(key);
      try {
        const bytes = await readFile(destination);
        const contentType = detectPrivateImage(bytes);
        if (!contentType || bytes.length > MAX_BYTES || !key.endsWith(`.${contentType.slice(6)}`)) throw new Error("Invalid stored media");
        return { bytes, contentType };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
  };
}

function configuredPrivateMediaAdapter(): PrivateMediaAdapter {
  const backend = process.env.WASTEPAY_PRIVATE_STORAGE_BACKEND;
  if (!backend || backend === "local") return localPrivateMediaAdapter();
  if (backend !== "supabase") throw new Error("Unknown private media backend");
  return privateObjectStoreAdapter(createSupabasePrivateMediaClient({
    url: process.env.WASTEPAY_PRIVATE_STORAGE_URL || "",
    key: process.env.WASTEPAY_PRIVATE_STORAGE_KEY || "",
    bucket: process.env.WASTEPAY_PRIVATE_STORAGE_BUCKET || "",
  }));
}

// The reference is opaque and never grants access. Callers must first authorize
// the owning database resource under a tenant/estate-scoped transaction.
export async function storePrivateImage(kind: PrivateMediaKind, tenantId: string, bytes: Buffer, declaredType: string, adapter = configuredPrivateMediaAdapter()): Promise<string> {
  const detected = detectPrivateImage(bytes);
  if (!bytes.length || bytes.length > MAX_BYTES || !detected || detected !== declaredType) throw new Error("Invalid private image");
  const ext = detected.slice(6);
  const reference = `private-media:v1:${kind}:${tenantKey(tenantId)}:${randomBytes(16).toString("hex")}:${ext}`;
  const { key } = parseReference(reference, kind, tenantId);
  await adapter.put(key, { bytes, contentType: detected });
  return reference;
}
export async function readPrivateImage(reference: string, kind: PrivateMediaKind, tenantId: string, adapter = configuredPrivateMediaAdapter()): Promise<PrivateMediaObject | null> {
  const { key, contentType } = parseReference(reference, kind, tenantId);
  const object = await adapter.get(key);
  if (object && (object.bytes.length > MAX_BYTES || object.contentType !== contentType || detectPrivateImage(object.bytes) !== contentType)) throw new Error("Invalid private media object");
  return object;
}
