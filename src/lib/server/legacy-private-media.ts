import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { detectPrivateImage } from "@/lib/server/private-media";

/** Read a reconciled legacy path only from a non-public local archive.
 * Authorization and resource ownership MUST be established by the caller first.
 * Copying into this archive is not evidence that a public origin was revoked.
 */
export async function readLegacyPrivateImage(reference: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!/^\/?uploads\//.test(reference)) return null;
  const relative = reference.replace(/^\/?uploads\//, "");
  if (!relative || relative.includes("\\") || relative.includes("\0")) return null;
  const root = path.resolve(process.env.WASTEPAY_LEGACY_MEDIA_ROOT || path.join(process.cwd(), ".private-media", "legacy"));
  const file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep)) return null;
  try {
    const [realRoot, realFile, publicRoot] = await Promise.all([
      realpath(root), realpath(file), realpath(path.resolve(process.cwd(), "public")),
    ]);
    // Also reject a private-root symlink pointing into the public tree.
    if (realRoot === publicRoot || realRoot.startsWith(publicRoot + path.sep) ||
        realFile === publicRoot || realFile.startsWith(publicRoot + path.sep) ||
        !realFile.startsWith(realRoot + path.sep)) return null;
    const info = await stat(realFile);
    if (!info.isFile() || info.size > 5 * 1024 * 1024) return null;
    const ext = path.extname(file).toLowerCase();
    const expected = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : null;
    if (!expected) return null;
    const buffer = await readFile(realFile);
    const mimeType = detectPrivateImage(buffer);
    return mimeType === expected ? { buffer, mimeType } : null;
  } catch {
    return null;
  }
}
