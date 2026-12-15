// Shared with next.config.ts, whose loader must be able to import native JS.
export const WORKSPACES = Object.freeze({
  superadmin: 'platform',
  admin: 'mitra-dashboard',
  operasional: 'operasional',
  kasir: 'kasir',
  petugas: 'driver',
  pelanggan: 'portal',
});

export const DEMO_SESSION_HOURS = 2;

export const DEMO_PAGE_PATHS = Object.freeze([
  '/login',
  ...Object.values(WORKSPACES).map((page) => `/${page}`),
]);

// This is defense in depth, not a substitute for a separate project's allowlist.
// Anchored storage patterns avoid colliding with Android/Termux host variables such as ANDROID_STORAGE.
const integrationKey = /SUPABASE|POSTGRES|DATABASE|REDIS|WHATSAPP|DUITKU|MIDTRANS|PAYMENT|WEBHOOK|(?:^|_)(?:S3|BLOB|SMTP|FONNTE|OBJECT_STORAGE|BLOB_STORAGE|S3_STORAGE|SUPABASE_STORAGE)_?|^PG(?:HOST|PORT|USER|PASSWORD|DATABASE|SERVICE|PASSFILE|SSLMODE|_)|^WA_|^GOOGLE_|^CRON_|^DIRECT_URL$|^WASTEPAY_DB_|^(JWT_SECRET|NEXTAUTH_SECRET|AUTH_SECRET|ENCRYPTION_KEY|FOLLOWUP_PINS|TV_VIEW_TOKEN|WASTEPAY_CUTOVER_RECEIPT)$/i;

// Explicit isolated demo Postgres URL (optional) is never treated as a live integration key.
const allowedDemoDbKey = 'WASTEPAY_DEMO_DATABASE_URL';

// Vercel build-control switches, not integration credentials. Exact names
// only: Vercel-prefixed Redis/S3 credentials still fail the guard.
const platformBuildFlags = new Set([
  'VERCEL_DEPLOYMENT_USE_REDIS_PUB_SUB_FOR_ALIAS_EVENT',
  'VERCEL_FUNCTION_VSM_ENV_S3_ONLY',
  'VERCEL_FUNCTION_VSM_S3_WRITE',
]);

/** @param {Record<string, string | undefined>} [env] @returns {'demo' | 'live' | null} */
export function configuredAppMode(env = process.env) {
  if (env.WASTEPAY_DEMO_ENABLED !== undefined) return null;
  const build = process.env.WASTEPAY_BUILD_PROFILE;
  if (
    (build === 'demo' && env.WASTEPAY_APP_MODE !== 'demo') ||
    (build === 'non-demo' && env.WASTEPAY_APP_MODE === 'demo')
  ) {
    return null;
  }
  if (env.WASTEPAY_APP_MODE === 'live') {
    if (
      env.VERCEL === '1' ||
      env.VERCEL_ENV ||
      Object.keys(env).some((k) => k.startsWith('WASTEPAY_DEMO_'))
    ) {
      return null;
    }
    const deployment = env.WASTEPAY_DEPLOYMENT_MODE;
    if (
      (deployment !== undefined || env.NODE_ENV === 'production') &&
      !['audit', 'application-shell', 'application-readonly', 'normal'].includes(deployment ?? '')
    ) {
      return null;
    }
    return 'live';
  }
  if (
    env.WASTEPAY_APP_MODE !== 'demo' ||
    env.WASTEPAY_DEPLOYMENT_MODE !== 'audit' ||
    env.NEXT_PUBLIC_APPLICATION_LOCKED !== 'true' ||
    Object.keys(env).some(
      (k) =>
        k !== allowedDemoDbKey &&
        integrationKey.test(k) &&
        !(env.VERCEL === '1' && platformBuildFlags.has(k))
    )
  ) {
    return null;
  }
  if (env.VERCEL === '1' && env.WASTEPAY_DEMO_LOCAL_ONLY !== undefined) return null;
  return 'demo';
}
