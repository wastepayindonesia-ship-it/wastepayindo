import fs from "fs";
import os from "os";
import path from "path";

function tryReadJson(filePath: string): Record<string, any> | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return null;
  }
}

function writeAtomic(targetPath: string, payload: string): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpFile = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpFile, payload, "utf8");
  if (fs.existsSync(tmpFile)) {
    fs.renameSync(tmpFile, targetPath);
  }
}

/**
 * Membaca cache JSON lokal dengan dukungan fallback `/tmp` pada environment read-only (Vercel).
 */
export function readJsonCache(primaryPath: string, tmpFilename: string): Record<string, any> {
  const tmpPath = path.join(os.tmpdir(), tmpFilename);
  return tryReadJson(primaryPath) ?? tryReadJson(tmpPath) ?? {};
}

/**
 * Menulis cache JSON secara atomik; jika filesystem proyek read-only (EROFS/EACCES di Vercel),
 * fallback ke `os.tmpdir()` agar sinkronisasi DB tidak gagal dengan HTTP 500.
 */
export function writeJsonCacheAtomic(
  primaryPath: string,
  tmpFilename: string,
  data: Record<string, any>
): void {
  const payload = JSON.stringify(data, null, 2);
  try {
    writeAtomic(primaryPath, payload);
  } catch (err: any) {
    const code = err?.code;
    if (code === "EROFS" || code === "EACCES" || code === "EPERM") {
      try {
        writeAtomic(path.join(os.tmpdir(), tmpFilename), payload);
      } catch (tmpErr) {
        console.warn(`[JsonCache] Gagal menulis cache fallback (${tmpFilename}):`, tmpErr);
      }
      return;
    }
    throw err;
  }
}
