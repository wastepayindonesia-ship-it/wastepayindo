import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { configuredAppMode } from '@/lib/demo/config';
import { resetSyntheticDemoDb } from '@/lib/demo/synthetic-prisma';

export const dynamic = 'force-dynamic';

/**
 * Reset the in-memory synthetic demo dataset back to initial seed state.
 * Strictly disabled outside Demo Mode and requires an authenticated demo session.
 */
export async function POST(request: Request) {
  if (configuredAppMode() !== 'demo') {
    return NextResponse.json({ error: 'Not Found' }, { status: 404 });
  }
  const session = await getSession(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (process.env.WASTEPAY_DEMO_DATABASE_URL?.trim()) {
    return NextResponse.json(
      { ok: false, error: 'Reset otomatis tidak aktif saat terhubung ke Demo PostgreSQL eksternal.' },
      { status: 400, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }
  if (process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Reset global tidak tersedia pada deployment serverless multi-instance dengan memori lokal.',
      },
      { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }
  resetSyntheticDemoDb();
  return NextResponse.json(
    { ok: true, message: 'Data simulasi demo berhasil dikembalikan ke kondisi awal.' },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
