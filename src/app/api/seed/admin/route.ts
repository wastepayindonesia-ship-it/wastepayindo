import { NextResponse } from 'next/server';

/** Retired bootstrap endpoint. Account provisioning is an approved operational
 * action, never a hosted seed or hard-coded fallback identity. */
export async function POST() {
  return NextResponse.json({ error: 'Account bootstrap is retired. Use approved identity provisioning.' }, {
    status: 410, headers: { 'Cache-Control': 'private, no-store' },
  });
}
