import { NextResponse } from 'next/server';
import { generateSinglePelangganMapPdfBuffer } from '@/lib/peta-single-pdf';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';
const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = Number((await params).id);
    if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: 'Pelanggan tidak ditemukan' }, { status: 404, headers: PRIVATE });
    const result = await withTenantRequest(request, 'admin', async (tx, context) => {
      if (context.isCore || context.role !== 'admin' || context.estateScope !== 'tenant_all') return null;
      const customer = await tx.pelanggan.findFirst({ where: { id, tenantId: context.tenantId, deletedAt: null }, select: { id: true, latitude: true, longitude: true } });
      if (!customer) return null;
      if (customer.latitude === null || customer.longitude === null || !Number.isFinite(customer.latitude) || !Number.isFinite(customer.longitude) || Math.abs(customer.latitude) >= 85 || Math.abs(customer.longitude) > 180) return null;
      const pdf = await generateSinglePelangganMapPdfBuffer(id, { tx, tenantId: context.tenantId, tenant: context.tenant });
      await logAudit('create', 'CustomerMapExport', id, null, { format: 'pdf' }, { tx, tenantId: context.tenantId, actorId: context.user.id });
      return pdf;
    });
    if (!result.ok) return result.response;
    if (!result.data) return NextResponse.json({ error: 'Peta pelanggan tidak tersedia' }, { status: 404, headers: PRIVATE });
    return new NextResponse(new Uint8Array(result.data.buffer), { headers: {
      ...PRIVATE, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="Peta_Pelanggan_${id}.pdf"`,
    } });
  } catch { return NextResponse.json({ error: 'Peta pelanggan tidak tersedia' }, { status: 503, headers: PRIVATE }); }
}
