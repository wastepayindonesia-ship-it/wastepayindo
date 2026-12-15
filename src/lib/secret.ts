/**
 * JWT signing key.
 *
 * Live production must supply JWT_SECRET before using live auth. Importing
 * cookie names or auth helpers must not require a live key in demo mode.
 * Demo mode strictly uses WASTEPAY_DEMO_SESSION_SECRET via getDemoJwtSecret().
 */
import { randomBytes } from "crypto";
import { configuredAppMode } from "./demo/mode.mjs";

function loadJwtSecret(): string {
  if (process.env.WASTEPAY_APP_MODE === "demo") {
    throw new Error("Live JWT signing is disabled in demo mode.");
  }
  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv) return fromEnv;

  // Saat next build (analisis halaman statis & prerendering), gunakan secret acak sementara
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return `build-${randomBytes(48).toString("base64url")}`;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "JWT_SECRET belum diatur. Set JWT_SECRET di environment variables sebelum production."
    );
  }

  // Dev-only: ephemeral random secret. Tambahkan JWT_SECRET di .env jika
  // ingin sesi tetap valid antar restart.
  return `dev-${randomBytes(48).toString("base64url")}`;
}

let ephemeralSecret: string | undefined;

/** Resolve only when a live-only caller actually requires it. */
export function getJwtSecretString(): string {
  if (process.env.WASTEPAY_APP_MODE === "demo") return loadJwtSecret();
  if (
    process.env.JWT_SECRET?.trim() ||
    (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build")
  ) {
    return loadJwtSecret();
  }
  return (ephemeralSecret ??= loadJwtSecret());
}

export function getJwtSecret(): Uint8Array {
  return new TextEncoder().encode(getJwtSecretString());
}

/**
 * Demo-only signing key derived exclusively from WASTEPAY_DEMO_SESSION_SECRET.
 * Never reads JWT_SECRET and throws outside validated Demo Mode.
 */
export function getDemoJwtSecret(): Uint8Array {
  if (configuredAppMode() !== "demo") {
    throw new Error("Demo JWT signing key is only available in demo mode.");
  }
  const secret = process.env.WASTEPAY_DEMO_SESSION_SECRET?.trim() ?? "";
  if (!/^[a-f0-9]{64}$/.test(secret)) {
    throw new Error("WASTEPAY_DEMO_SESSION_SECRET is missing or invalid.");
  }
  return Buffer.from(secret, "hex");
}

/**
 * Nama cookie sesi standar (konsisten di dev & production, mencegah browser drop cookie __Host).
 */
export const COOKIE_NAME = "session";
