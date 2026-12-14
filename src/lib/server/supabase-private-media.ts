import "@/lib/server-only-guard";
import type { MediaContentType, PrivateMediaObject, PrivateObjectStoreClient } from "@/lib/server/private-media";

const LIMIT = 5 * 1024 * 1024;
/** Private Supabase Storage REST client. It never generates a public/signed URL
 * or modifies bucket ACLs. Bucket ACL and anonymous policy must also be verified
 * independently before rollout. Errors intentionally do not include provider
 * responses or credentials. */
export function createSupabasePrivateMediaClient(config: { url: string; key: string; bucket: string }, transport: typeof fetch = fetch): PrivateObjectStoreClient {
  const base = new URL(config.url);
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash || base.pathname !== "/") throw new Error("Invalid private storage endpoint");
  if (!config.key.trim() || !/^[a-z0-9][a-z0-9._-]{0,99}$/.test(config.bucket)) throw new Error("Invalid private storage configuration");
  const root = base.origin + "/storage/v1";
  const bucket = encodeURIComponent(config.bucket);
  const headers = () => ({ apikey: config.key, Authorization: `Bearer ${config.key}` });
  const objectUrl = (key: string, authenticated: boolean) => `${root}/object/${authenticated ? "authenticated/" : ""}${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return {
    async bucketIsPrivate() {
      const response = await transport(`${root}/bucket/${bucket}`, { headers: headers(), redirect: "error", cache: "no-store" });
      if (!response.ok) return false;
      const metadata: unknown = await response.json();
      return !!metadata && typeof metadata === "object" && (metadata as { public?: unknown }).public === false;
    },
    async putIfAbsent(key, object) {
      const response = await transport(objectUrl(key, false), {
        method: "POST", headers: { ...headers(), "content-type": object.contentType, "x-upsert": "false" },
        body: new Uint8Array(object.bytes), redirect: "error", cache: "no-store",
      });
      if (!response.ok) throw new Error("Private storage write failed");
    },
    async get(key) {
      const response = await transport(objectUrl(key, true), { headers: headers(), redirect: "error", cache: "no-store" });
      if (response.status === 404) return null;
      if (!response.ok || !response.body) throw new Error("Private storage read failed");
      const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
      if (contentType !== "image/jpeg" && contentType !== "image/png" && contentType !== "image/webp") throw new Error("Invalid private media type");
      const declared = response.headers.get("content-length");
      if (declared && (!/^\d+$/.test(declared) || Number(declared) > LIMIT)) throw new Error("Private media too large");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let length = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > LIMIT) { await reader.cancel(); throw new Error("Private media too large"); }
        chunks.push(value);
      }
      return { bytes: Buffer.concat(chunks), contentType: contentType as MediaContentType } satisfies PrivateMediaObject;
    },
  };
}
