import { Pool, type PoolConfig, type PoolClient } from "pg";
import { isRestrictedAuditDeployment } from './deployment-access';
import {
  READONLY_ATTESTATION_SQL,
  MANAGED_READONLY_ATTESTATION_SQL,
  MANAGED_READONLY_V3_ATTESTATION_SQL,
} from './db/read-only-attestation.mjs';
import {
  isManagedReadOnlyDatabasePolicy,
  isReadOnlyDatabasePolicy,
  isStrictManagedReadOnlyDatabasePolicy,
} from './db/policy';

/**
 * Buat pg.Pool yang kompatibel dengan Supabase Pooler (6543), Direct (5432), dan Vercel Serverless.
 * - Membersihkan query param `sslmode` agar tidak menimpa opsi `ssl` eksplisit Pool.
 * - Membatasi koneksi per instance saat berjalan di lingkungan serverless (`VERCEL=1`).
 * - Memasang error listener pada pool agar koneksi idle yang diputus pooler tidak menjatuhkan proses.
 *
 * KEAMANAN (SEC-08): verifikasi sertifikat TLS WAJIB aktif secara default.
 * Sebelumnya `rejectUnauthorized: false` membuat koneksi rentan MITM: siapa pun
 * yang bisa mencegat trafik bisa menyamar sebagai database dan membaca kredensial
 * maupun data tenant.
 *
 * Nonaktifkan hanya lewat `DATABASE_SSL_REJECT_UNAUTHORIZED=false` untuk
 * lingkungan lokal yang sudah disetujui, dan selalu log peringatan.
 */
export function createPgPool(
  rawConnectionString?: string | null,
  defaultMax = 5,
  expectedGroup?: string
): Pool {
  if (isRestrictedAuditDeployment()) throw new Error('Database access disabled in restricted audit deployment');
  const trimmed = rawConnectionString?.trim();
  let connectionString = trimmed;
  if (trimmed) {
    // Keep pg's percent-encoded Unix-socket URI support; WHATWG URL rejects
    // those hosts. Only normalize the query, never the credential/host prefix.
    const index = trimmed.indexOf('?');
    const base = index < 0 ? trimmed : trimmed.slice(0, index);
    const query = new URLSearchParams(index < 0 ? '' : trimmed.slice(index + 1));
    for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'options']) query.delete(key);
    connectionString = base + (query.size ? `?${query.toString()}` : '');
  }
  const readOnlyPolicy = isReadOnlyDatabasePolicy();
  const managedPolicy = isManagedReadOnlyDatabasePolicy();
  const strictManagedPolicy = isStrictManagedReadOnlyDatabasePolicy();
  const enforceRoleAttestation = readOnlyPolicy || process.env.NODE_ENV === 'production';
  if (enforceRoleAttestation && (!expectedGroup || !['wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker'].includes(expectedGroup))) {
    throw new Error('Restricted database purpose must be explicit');
  }

  const isProd = process.env.NODE_ENV === "production";
  const needsSsl =
    isProd ||
    process.env.DATABASE_SSL === "true" ||
    Boolean(trimmed?.includes("supabase.com")) ||
    Boolean(trimmed?.includes("supabase.co")) ||
    Boolean(trimmed?.includes("sumobase.my.id"));

  // Default: verifikasi aktif. Hanya dimatikan bila operator menyatakannya eksplisit
  // DAN bukan production (production tidak boleh mematikan verifikasi).
  const explicitlyDisabled = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === "false";
  const rejectUnauthorized = explicitlyDisabled && !isProd ? false : true;

  if (explicitlyDisabled && isProd) {
    console.error(
      "[pg.Pool] DATABASE_SSL_REJECT_UNAUTHORIZED=false diabaikan pada production; verifikasi sertifikat TLS tetap aktif."
    );
  } else if (explicitlyDisabled) {
    console.warn(
      "[pg.Pool] Verifikasi sertifikat TLS dimatikan (DATABASE_SSL_REJECT_UNAUTHORIZED=false). Hanya untuk lingkungan lokal."
    );
  }

  const envMax = Number(process.env.PG_POOL_MAX);
  const resolvedMax =
    Number.isFinite(envMax) && envMax > 0
      ? envMax
      : process.env.VERCEL === "1"
        ? 1
        : defaultMax;

  // CA kustom (mis. self-signed Supabase/VPS) dapat diberikan lewat env PEM.
  const caPem = process.env.DATABASE_SSL_CA?.replace(/\\n/g, "\n").trim();

  const hasExplicitUrl = Boolean(trimmed);
  const config: PoolConfig & { verify?: (client: PoolClient, done: (error?: Error) => void) => void } = {
    // Prevent node-postgres from falling back to ambient PGHOST/PGUSER/PGDATABASE env vars when credential lookup fails
    ...(hasExplicitUrl
      ? { connectionString }
      : { host: 'unconfigured.invalid', port: 1, database: 'unconfigured', user: 'unconfigured' }),
    max: resolvedMax,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    ssl: needsSsl
      ? {
          rejectUnauthorized,
          ...(caPem ? { ca: caPem } : {}),
        }
      : undefined,
    ...(readOnlyPolicy ? { options: '-c default_transaction_read_only=on -c statement_timeout=10000' +
      (managedPolicy ? ' -c search_path=pg_catalog,wastepay_data,pg_temp' : '') } : {}),
  };
  if (enforceRoleAttestation) {
    // pg-pool's verify() runs on physical connection creation (isNew=true); cap lifetime/reuse to bound drift TOCTOU
    config.maxUses = strictManagedPolicy ? 25 : 100;
    config.maxLifetimeSeconds = strictManagedPolicy ? 60 : 300;
    const attestationSql = strictManagedPolicy
      ? MANAGED_READONLY_V3_ATTESTATION_SQL
      : managedPolicy
        ? MANAGED_READONLY_ATTESTATION_SQL
        : READONLY_ATTESTATION_SQL;
    config.verify = (client, done) => {
      if (!hasExplicitUrl) {
        done(new Error('Restricted database attestation failed'));
        return;
      }
      void client.query<{ safe: boolean }>(attestationSql, [expectedGroup])
        .then(result => done(result.rows[0]?.safe ? undefined : new Error('Restricted database attestation failed')))
        .catch(() => done(new Error('Restricted database attestation failed')));
    };
  }
  const pool = new Pool(config);

  pool.on("error", (err) => {
    console.error("[pg.Pool] Idle client error:", err.message);
  });

  return pool;
}
