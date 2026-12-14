import { configuredAppMode, DEMO_PAGE_PATHS, WORKSPACES } from './mode.mjs';
export { configuredAppMode, WORKSPACES } from './mode.mjs';

export const DEMO_ROLES = ['superadmin', 'admin', 'operasional', 'kasir', 'petugas', 'pelanggan'] as const;
export type DemoRole = typeof DEMO_ROLES[number];
export const workspaceAllowed = (role: DemoRole, workspace: string) => WORKSPACES[role] === workspace;
export const ROLE_LABELS: Record<DemoRole, string> = {
  superadmin: 'Super Admin', admin: 'Admin Mitra', operasional: 'Operasional',
  kasir: 'Kasir', petugas: 'Petugas', pelanggan: 'Pelanggan',
};
const pages = new Set(DEMO_PAGE_PATHS);
const writes = new Set(['login', 'logout', 'mutate', 'reset'].map(x => `/api/demo/${x}`));
const staticFile = /^\/_next\/static\/(?:[\w.%-]+\/)*[\w.%-]+$/;

export function isDemoPath(path: string): boolean {
  return path === '/demo' || path.startsWith('/demo/') || path === '/api/demo' || path.startsWith('/api/demo/');
}

export function demoCanonicalOrigin(env: NodeJS.ProcessEnv): string | null {
  if (configuredAppMode(env) !== 'demo' || env.VERCEL !== '1') return null;
  const deployment = env.VERCEL_URL;
  if (!deployment || !/^[a-z0-9-]+\.vercel\.app$/.test(deployment)) return null;
  if (env.VERCEL_ENV !== 'preview' && env.VERCEL_ENV !== 'production') return null;
  const origin = env.WASTEPAY_DEMO_ORIGIN ?? (env.VERCEL_ENV === 'preview' ? `https://${deployment}` : '');
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin || url.port || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(url.hostname)) return null;
    if (env.VERCEL_ENV === 'preview' && origin !== `https://${deployment}`) return null;
    return origin;
  } catch { return null; }
}

export function demoOrigin(env: NodeJS.ProcessEnv, url: URL): boolean {
  if (configuredAppMode(env) !== 'demo') return false;
  if (env.VERCEL || env.VERCEL_ENV) return demoCanonicalOrigin(env) === url.origin;
  return env.NODE_ENV !== 'production' && env.WASTEPAY_DEMO_LOCAL_ONLY === 'true' &&
    env.WASTEPAY_DEMO_ORIGIN === undefined && url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
}

/** Next dev normalizes 127.0.0.1 requests to localhost internally. Keep
 * local redirects and Origin checks on the validated loopback authority. */
export function demoRequestUrl(raw: string, host: string | null, env = process.env): URL {
  const url = new URL(raw);
  if (!env.VERCEL && !env.VERCEL_ENV && env.WASTEPAY_DEMO_LOCAL_ONLY === 'true' && host &&
      /^(localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(host) && demoOrigin(env, url)) {
    const loopback = new URL(`http://${host}`);
    if (loopback.port === url.port) url.hostname = loopback.hostname;
  }
  return url;
}

export function demoRouteAllowed(url: URL, method: string, env = process.env): boolean {
  if (!demoOrigin(env, url)) return false;
  if (method === 'GET' || method === 'HEAD') return pages.has(url.pathname) || url.pathname === '/' ||
    url.pathname === '/api/demo/challenge' || url.pathname === '/api/health' ||
    url.pathname === '/images/wastepay-indonesia-logo.svg' || staticFile.test(url.pathname);
  return method === 'POST' && writes.has(url.pathname);
}
