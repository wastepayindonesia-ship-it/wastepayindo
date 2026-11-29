import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || 'upsheru.com';
  const proto = request.headers.get('x-forwarded-proto') || 'https';
  return NextResponse.redirect(`${proto}://${host}/followup.html`);
}
