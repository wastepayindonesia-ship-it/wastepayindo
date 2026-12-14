import { NextResponse } from 'next/server';
import { isRestrictedAuditDeployment } from '@/lib/deployment-access';
export const dynamic = 'force-dynamic';

/** Liveness only. Never query customer data or imply database readiness. */
export async function GET() {
  return NextResponse.json({ ok: true, status: 'alive', access: isRestrictedAuditDeployment() ? 'restricted-audit' : 'normal', database: 'not-checked' },
    { headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
