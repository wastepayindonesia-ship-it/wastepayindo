export const DEMO_ROLES = ['superadmin', 'admin', 'operasional', 'kasir', 'petugas', 'pelanggan'] as const;
export type DemoRole = typeof DEMO_ROLES[number];
export const WORKSPACES: Record<DemoRole, string> = {
  superadmin: 'platform', admin: 'mitra-dashboard', operasional: 'operasional',
  kasir: 'kasir', petugas: 'driver', pelanggan: 'portal',
};
export const workspaceAllowed = (role: DemoRole, workspace: string) => WORKSPACES[role] === workspace;
export const ROLE_LABELS: Record<DemoRole, string> = {
  superadmin: 'Super Admin', admin: 'Admin Mitra', operasional: 'Operasional',
  kasir: 'Kasir', petugas: 'Petugas', pelanggan: 'Pelanggan',
};
const pages = new Set(['/demo', '/demo/login', ...Object.values(WORKSPACES).map(x => `/demo/${x}`)]);
const writes = new Set(['login', 'logout', 'mutate', 'reset'].map(x => `/api/demo/${x}`));

export function isDemoPath(path: string): boolean {
  return path === '/demo' || path.startsWith('/demo/') || path === '/api/demo' || path.startsWith('/api/demo/');
}

/** Vercel system variables (never user-supplied), exact unique deployment host, no aliases. */
export function demoOrigin(env: NodeJS.ProcessEnv, url: URL): boolean {
  if (env.WASTEPAY_DEMO_ENABLED !== 'true' || env.WASTEPAY_DEPLOYMENT_MODE !== 'audit' || env.NEXT_PUBLIC_APPLICATION_LOCKED !== 'true') return false;
  if (env.VERCEL_ENV === 'preview' && env.VERCEL === '1') {
    const hostname = env.VERCEL_URL?.toLowerCase();
    return Boolean(hostname && /^[a-z0-9-]+\.vercel\.app$/.test(hostname) && url.origin === `https://${hostname}`);
  }
  // Cannot opt a cloud or production-mode process into the local exception.
  return !env.VERCEL && !env.VERCEL_ENV && env.NODE_ENV !== 'production' &&
    env.WASTEPAY_DEMO_LOCAL_ONLY === 'true' && ['127.0.0.1', 'localhost'].includes(url.hostname);
}

export function demoRouteAllowed(url: URL, method: string, env = process.env): boolean {
  if (!demoOrigin(env, url)) return false;
  if (method === 'GET' || method === 'HEAD') return pages.has(url.pathname) || url.pathname === '/api/demo/challenge';
  return method === 'POST' && writes.has(url.pathname);
}
