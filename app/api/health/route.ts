import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export function GET() {
  return NextResponse.json({ ok: true, status: 'alive', access: 'restricted-audit', database: 'not-checked' }, { headers: { 'Cache-Control': 'private, no-store' } });
}
