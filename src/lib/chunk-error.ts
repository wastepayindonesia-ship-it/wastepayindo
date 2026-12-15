/**
 * Helpers for distinguishing genuine Next.js/bundler chunk-load failures from
 * ordinary JavaScript runtime or API fetch errors, with bounded one-time reload.
 */

const CHUNK_ERROR_MARKERS = [
  "failed to load chunk",
  "loading chunk",
  "chunkloaderror",
  "loading css chunk",
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "importing a module script failed",
  "unable to preload css",
] as const;

/**
 * Returns true only for genuine bundler chunk / dynamic-import errors.
 * Generic fetch/network failures (such as Safari "Load failed") return false
 * so real runtime errors are never mislabeled as deployment version updates.
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { name?: unknown; message?: unknown };
  const name = typeof err.name === "string" ? err.name : "";
  if (name === "ChunkLoadError") return true;
  const msg = typeof err.message === "string" ? err.message.toLowerCase() : "";
  return CHUNK_ERROR_MARKERS.some((marker) => msg.includes(marker));
}

/**
 * Triggers at most one automatic reload per route path in sessionStorage to
 * recover from a stale HTML-to-chunk mismatch without causing infinite loops.
 */
export function attemptBoundedChunkReload(storageKeyPrefix: string): boolean {
  if (typeof window === "undefined") return false;
  const key = `${storageKeyPrefix}:${window.location.pathname}`;
  try {
    if (window.sessionStorage.getItem(key) === "1") {
      return false;
    }
    window.sessionStorage.setItem(key, "1");
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/** Clears the bounded reload marker when the user explicitly requests a retry. */
export function clearChunkReloadGuard(storageKeyPrefix: string): void {
  if (typeof window === "undefined") return;
  const key = `${storageKeyPrefix}:${window.location.pathname}`;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage denial in restricted browser contexts.
  }
}
