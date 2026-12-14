import { NextResponse } from 'next/server';
import { requireTenantContext } from '@/lib/tenant';
import { getKontrolContacts } from '@/lib/data-kontrol-service';

/**
 * GET /api/data-kontrol
 * Rekap kontak HP Admin & HP Petugas, dicocokkan LIVE terhadap database Pelanggan
 * milik tenant aktif. Portal pusat tidak memiliki daftar kontak operasional.
 */
export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, 'admin');
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  if (context.isCore) {
    return NextResponse.json(
      { error: 'Portal pusat tidak memiliki daftar kontak operasional mitra.' },
      { status: 403 }
    );
  }

  try {
    const data = await getKontrolContacts({
      tenantId: context.tenantId,
      isPilot: context.isPilot,
    });
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error fetching data-kontrol contacts:', error);
    return NextResponse.json(
      { error: 'Gagal memuat data kontrol kontak', details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
