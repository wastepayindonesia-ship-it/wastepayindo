import { Pool } from "pg";

/**
 * Buat pg.Pool yang kompatibel dengan Supabase Pooler (6543), Direct (5432), dan Vercel Serverless.
 * - Membersihkan query param `sslmode` agar tidak menimpa opsi `ssl` eksplisit Pool.
 * - Membatasi koneksi per instance saat berjalan di lingkungan serverless (`VERCEL=1`).
 * - Memasang error listener pada pool agar koneksi idle yang diputus pooler tidak menjatuhkan proses.
 */
export function createPgPool(
  rawConnectionString?: string | null,
  defaultMax = 5
): Pool {
  const trimmed = rawConnectionString?.trim();
  const connectionString = trimmed
    ?.replace(/([?&])sslmode=[^&]*&?/g, "$1")
    .replace(/[?&]$/, "");

  const isProd = process.env.NODE_ENV === "production";
  const needsSsl =
    isProd ||
    process.env.DATABASE_SSL === "true" ||
    Boolean(trimmed?.includes("supabase.com")) ||
    Boolean(trimmed?.includes("supabase.co")) ||
    Boolean(trimmed?.includes("sumobase.my.id"));

  const envMax = Number(process.env.PG_POOL_MAX);
  const resolvedMax =
    Number.isFinite(envMax) && envMax > 0
      ? envMax
      : process.env.VERCEL === "1"
        ? 1
        : defaultMax;

  const pool = new Pool({
    connectionString,
    max: resolvedMax,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  });

  pool.on("error", (err) => {
    console.error("[pg.Pool] Idle client error:", err.message);
  });

  return pool;
}
