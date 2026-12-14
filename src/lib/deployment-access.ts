import { expectedReadOnlyReceipt, isReadOnlyDatabasePolicy } from './db/policy.mjs';

/** Early audit deployments never inherit access to a sensitive shared database.
 * This is an availability fence, NOT a replacement for membership/RLS checks.
 * Vercel Preview cannot opt out using a weaker environment flag. VPS operators
 * can use the same fence with WASTEPAY_DEPLOYMENT_MODE=audit.
 */
export function isApprovedReadOnlyDeployment(): boolean {
  return process.env.WASTEPAY_DEPLOYMENT_MODE === 'application-readonly' &&
    isReadOnlyDatabasePolicy() &&
    process.env.WASTEPAY_CUTOVER_RECEIPT === expectedReadOnlyReceipt();
}

export function isRestrictedAuditDeployment(): boolean {
  return process.env.WASTEPAY_APP_MODE === 'demo' ||
    ((process.env.WASTEPAY_DEPLOYMENT_MODE === 'application-readonly' ||
      (process.env.NODE_ENV === 'production' && isReadOnlyDatabasePolicy())) && !isApprovedReadOnlyDeployment()) ||
    (process.env.VERCEL_ENV === 'preview' && !isApprovedReadOnlyDeployment()) ||
    process.env.WASTEPAY_DEPLOYMENT_MODE === 'audit' || process.env.WASTEPAY_DEPLOYMENT_MODE === 'application-shell';
}

/** Post-cutover allowlist; GET does not imply absence of integration side effects. */
export function readOnlyRequestAllowed(pathname: string, method: string): boolean {
  if (method === 'POST') return ['/api/auth/login', '/api/auth/logout'].includes(pathname);
  if (method !== 'GET' && method !== 'HEAD') return false;
  return ['/login', '/api/health', '/api/auth/me', '/api/portal/tagihan', '/api/operasional/tugas', '/api/pengangkutan/lapor', '/driver', '/operasional', '/portal', '/kasir', '/mitra-dashboard', '/platform', '/favicon.ico'].includes(pathname) ||
    pathname.startsWith('/_next/static/') || (pathname.startsWith('/images/') && pathname.endsWith('.svg'));
}

export function auditRequestDisposition(pathname: string, method: string): 'allow' | 'deny' | 'redirect' {
  if (method !== 'GET' && method !== 'HEAD') return 'deny';
  if (['/preview-audit', '/login', '/api/health', '/favicon.ico'].includes(pathname) || pathname.startsWith('/_next/static/')) return 'allow';
  // Actual application source may be published before the data cutover. These
  // workspaces still enforce their own live identity checks; no mock identities.
  if (process.env.WASTEPAY_DEPLOYMENT_MODE === 'application-shell' &&
      (['/driver', '/operasional', '/portal', '/kasir', '/mitra-dashboard', '/platform'].includes(pathname) ||
       (pathname.startsWith('/images/') && pathname.endsWith('.svg')))) return 'allow';
  return pathname.startsWith('/api/') || pathname.startsWith('/_next/') ? 'deny' : 'redirect';
}
