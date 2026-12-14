import { NextResponse } from 'next/server';
import { requireTenantContext } from '@/lib/tenant';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const result = await requireTenantContext(request, 'admin');
  if (!result.success) return result.response;
  // Legacy files have no trustworthy tenant/resource manifest. A role or TV
  // token cannot authorize a shared, pre-generated document from local disk.
  // Quarantine the download, never open, delete, or republish those artifacts.
  return NextResponse.json({ error: 'Dokumen lama dikarantina; gunakan ekspor pelanggan terotorisasi.' }, {
    status: 410, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
