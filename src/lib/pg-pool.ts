import { Pool, type PoolConfig, type PoolClient } from "pg";
import { isRestrictedAuditDeployment } from './deployment-access';
import { configuredAppMode } from './demo/config';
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
export interface PoolSecurityOptions {
  /** Maximum idle time (ms) before a reused client re-runs DB attestation on checkout. */
  revalidateMs?: number;
  /** Maximum logical checkouts before a reused client re-runs DB attestation on checkout. */
  revalidateCheckouts?: number;
  /** Client-side attestation timeout (ms) protecting against stalled poolers or ignored statement_timeout. */
  attestationTimeoutMs?: number;
}

function resolvePositiveIntEnv(name: string, fallback: number, allowZero = false): number {
  const raw = process.env[name]?.trim();
  if (!raw || !/^\d+$/.test(raw)) return fallback;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed)) return fallback;
  if (!allowZero && parsed <= 0) return fallback;
  return parsed;
}

export function createPgPool(
  rawConnectionString?: string | null,
  defaultMax = 5,
  expectedGroup?: string,
  securityOptions?: PoolSecurityOptions
): Pool {
  if (isRestrictedAuditDeployment()) throw new Error('Database access disabled in restricted audit deployment');
  if ((process.env.WASTEPAY_APP_MODE !== undefined || process.env.NODE_ENV === 'production' || process.env.WASTEPAY_BUILD_PROFILE === 'demo') && configuredAppMode() !== 'live') {
    throw new Error('Database access disabled: live mode is not available');
  }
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
  let quarantineError: Error | null = null;
  let safeEndOnce: (() => Promise<void>) | undefined;
  const freshlyVerified = new WeakSet<PoolClient>();
  let lastAttestedAt = 0;
  let checkoutsSinceAttest = 0;

  const attestationSql = strictManagedPolicy
    ? MANAGED_READONLY_V3_ATTESTATION_SQL
    : managedPolicy
      ? MANAGED_READONLY_ATTESTATION_SQL
      : READONLY_ATTESTATION_SQL;
  const attestationTimeoutMs =
    securityOptions?.attestationTimeoutMs ??
    resolvePositiveIntEnv('WASTEPAY_ATTESTATION_TIMEOUT_MS', 5000);
  const revalidateMs =
    securityOptions?.revalidateMs ??
    resolvePositiveIntEnv('WASTEPAY_ATTESTATION_REVALIDATE_MS', strictManagedPolicy ? 1000 : 10000, true);
  const revalidateCheckouts =
    securityOptions?.revalidateCheckouts ??
    resolvePositiveIntEnv('WASTEPAY_ATTESTATION_REVALIDATE_CHECKOUTS', strictManagedPolicy ? 5 : 25);

  const runAttestationQuery = async (client: PoolClient): Promise<void> => {
    if (!hasExplicitUrl || quarantineError) {
      throw quarantineError ?? new Error('Restricted database attestation failed');
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const qPromise = client.query<{ safe: boolean }>(attestationSql, [expectedGroup]);
      void qPromise.catch(() => {});
      const result = await Promise.race([
        qPromise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Restricted database attestation failed')), attestationTimeoutMs);
          if (typeof timer === 'object' && 'unref' in timer) timer.unref();
        }),
      ]);
      if (!result.rows[0]?.safe) {
        throw new Error('Restricted database attestation failed');
      }
      lastAttestedAt = Date.now();
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  if (enforceRoleAttestation) {
    // Physical establishment verification (`isNew=true`) + bounded socket caps + logical checkout revalidation.
    config.maxUses = strictManagedPolicy ? 25 : 100;
    config.maxLifetimeSeconds = strictManagedPolicy ? 60 : 300;
    config.verify = (client, done) => {
      if (!hasExplicitUrl || quarantineError) {
        done(quarantineError ?? new Error('Restricted database attestation failed'));
        return;
      }
      void runAttestationQuery(client)
        .then(() => {
          freshlyVerified.add(client);
          checkoutsSinceAttest = 0;
          done();
        })
        .catch(() => {
          const err = new Error('Restricted database attestation failed');
          quarantineError = err;
          done(err);
          queueMicrotask(() => void safeEndOnce?.());
        });
    };
  }
  const pool = new Pool(config);

  pool.on("error", (err) => {
    console.error("[pg.Pool] Idle client error:", err.message);
  });

  if (enforceRoleAttestation && typeof (pool as { connect?: unknown }).connect === 'function') {
    const rawConnect = pool.connect.bind(pool) as (
      cb?: (err: Error | undefined, client?: PoolClient, done?: (release?: unknown) => void) => void
    ) => Promise<PoolClient>;
    const rawEnd = typeof (pool as { end?: unknown }).end === 'function' ? pool.end.bind(pool) : undefined;
    let endPromise: Promise<void> | null = null;
    safeEndOnce = (): Promise<void> => {
      if (!rawEnd) return Promise.resolve();
      if (!endPromise) {
        endPromise = Promise.resolve().then(() => rawEnd()).catch(() => {});
      }
      return endPromise;
    };
    pool.end = safeEndOnce as typeof pool.end;

    const quarantinePool = (badClient?: PoolClient): Error => {
      const err = quarantineError ?? new Error('Restricted database attestation failed');
      quarantineError = err;
      if (badClient) {
        try {
          badClient.release(err);
        } catch {
          // ignore release errors on already-broken socket
        }
      }
      void safeEndOnce?.();
      return err;
    };

    const verifyCheckout = async (client: PoolClient): Promise<PoolClient> => {
      if (quarantineError) {
        throw quarantinePool(client);
      }
      if (freshlyVerified.has(client)) {
        freshlyVerified.delete(client);
        return client;
      }
      checkoutsSinceAttest += 1;
      const elapsed = Date.now() - lastAttestedAt;
      const due =
        lastAttestedAt === 0 ||
        elapsed >= revalidateMs ||
        checkoutsSinceAttest >= revalidateCheckouts;
      if (!due) return client;

      try {
        await runAttestationQuery(client);
        checkoutsSinceAttest = 0;
        return client;
      } catch {
        throw quarantinePool(client);
      }
    };

    const guardedConnect = ((cb?: (err: Error | undefined, client?: PoolClient, done?: (release?: unknown) => void) => void) => {
      if (!hasExplicitUrl || quarantineError) {
        const failErr = quarantineError ?? new Error('Restricted database attestation failed');
        if (cb) {
          queueMicrotask(() => cb(failErr));
          return undefined as unknown as Promise<PoolClient>;
        }
        return Promise.reject(failErr);
      }

      if (cb) {
        rawConnect((err, client, release) => {
          if (err || !client) {
            cb(quarantineError ?? err ?? new Error('Restricted database attestation failed'));
            return;
          }
          void verifyCheckout(client)
            .then((verifiedClient) => cb(undefined, verifiedClient, release))
            .catch((qErr: Error) => cb(qErr));
        });
        return undefined as unknown as Promise<PoolClient>;
      }

      return rawConnect().then(
        (client) => verifyCheckout(client),
        (err) => {
          throw quarantineError ?? err;
        }
      );
    }) as typeof pool.connect;

    pool.connect = guardedConnect;
  }

  return pool;
}

/**
 * Isolated PostgreSQL pool exclusively for Demo Mode when WASTEPAY_DEMO_DATABASE_URL
 * is explicitly configured by the operator. Never reads DATABASE_URL / DIRECT_URL.
 */
export function createDemoPgPool(defaultMax = 5): Pool {
  if (configuredAppMode() !== 'demo') {
    throw new Error('Demo database pool is only available in demo mode');
  }
  const demoUrl = process.env.WASTEPAY_DEMO_DATABASE_URL?.trim();
  if (!demoUrl) {
    throw new Error('WASTEPAY_DEMO_DATABASE_URL is not configured');
  }
  const liveCandidates = [
    process.env.DATABASE_URL?.trim(),
    process.env.DIRECT_URL?.trim(),
    process.env.DATABASE_RUNTIME_URL?.trim(),
  ].filter(Boolean);
  if (liveCandidates.includes(demoUrl)) {
    throw new Error('WASTEPAY_DEMO_DATABASE_URL must never match a live database URL');
  }
  const isLocal = demoUrl.includes('localhost') || demoUrl.includes('127.0.0.1');
  const pool = new Pool({
    connectionString: demoUrl,
    max: process.env.VERCEL === '1' ? 1 : defaultMax,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    ssl: isLocal ? undefined : { rejectUnauthorized: true },
  });
  pool.on('error', (err) => {
    console.error('[pg.Pool demo] Idle client error:', err.message);
  });
  return pool;
}
