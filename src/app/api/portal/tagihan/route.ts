import { NextResponse } from 'next/server';
import { loadPortalBills } from '@/lib/server/principal-workspaces';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const result = await loadPortalBills(request);
    if (!result.ok) return result.response;
    return NextResponse.json(result.data.allowed ? result.data.rows : { error: 'Akses pelanggan ditolak' }, {
      status: result.data.allowed ? 200 : 403, headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch { return NextResponse.json({ error: 'Tagihan tidak tersedia' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } }); }
}
