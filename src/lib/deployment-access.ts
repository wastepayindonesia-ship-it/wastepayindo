/** Early audit deployments never inherit access to a sensitive shared database.
 * This is an availability fence, NOT a replacement for membership/RLS checks.
 * Vercel Preview cannot opt out using a weaker environment flag. VPS operators
 * can use the same fence with WASTEPAY_DEPLOYMENT_MODE=audit.
 */
export function isRestrictedAuditDeployment(): boolean {
  return process.env.VERCEL_ENV === 'preview' || process.env.WASTEPAY_DEPLOYMENT_MODE === 'audit';
}

export function auditRequestDisposition(pathname: string, method: string): 'allow' | 'deny' | 'redirect' {
  if (method !== 'GET' && method !== 'HEAD') return 'deny';
  if (['/preview-audit', '/login', '/api/health', '/favicon.ico'].includes(pathname) || pathname.startsWith('/_next/static/')) return 'allow';
  return pathname.startsWith('/api/') || pathname.startsWith('/_next/') ? 'deny' : 'redirect';
}
