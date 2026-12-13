import { NextRequest, NextResponse } from 'next/server';
import { auditRequestDisposition } from './src/lib/deployment-access';
/** This publication checkpoint is audit-only on every host. No data-plane code
 * is included; the full engineering application remains in its private tree.
 */
export function proxy(request: NextRequest) {
  const disposition = auditRequestDisposition(request.nextUrl.pathname, request.method);
  const response = disposition === 'allow' ? NextResponse.next()
    : disposition === 'redirect' ? NextResponse.redirect(new URL('/preview-audit', request.url))
    : NextResponse.json({ error: 'Restricted audit deployment: data access and mutations are disabled' }, { status: 503 });
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return response;
}
export const config = { matcher: ['/:path*'] };
