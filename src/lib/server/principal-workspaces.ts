import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { requireTenantContext } from '@/lib/tenant/context-service';
import { withAuthorizedTenant } from '@/lib/tenant/rls-client';
import { corePrisma } from '@/lib/db/clients';

export async function loadAdminOverview(request: Request) {
  return withTenantRequest(request, 'admin', async (tx, context) => {
    if (context.isCore || context.role !== 'admin') return null;
    const customers = await tx.pelanggan.count({ where: { tenantId: context.tenantId, deletedAt: null } });
    const openBills = await tx.tagihan.count({ where: { tenantId: context.tenantId, deletedAt: null, status: { in: ['belum_bayar', 'tunggakan'] } } });
    const tasks = await tx.pengangkutan.count({ where: { tenantId: context.tenantId, deletedAt: null, status: 'terjadwal' } });
    return { customers, openBills, tasks };
  });
}

export async function loadPlatformRegistry(request: Request) {
  const result = await requireTenantContext(request, 'superadmin');
  if (!result.success || !result.context.isCore || result.context.role !== 'superadmin') return null;
  const context = result.context;
  return withAuthorizedTenant({ tenantId: context.tenantId, actorId: context.user.id, actorRole: 'superadmin' },
    (tx) => tx.tenant.findMany({ select: { id: true, slug: true, namaMitra: true, status: true }, orderBy: { slug: 'asc' }, take: 100 }), corePrisma);
}

export async function loadPortalBills(request: Request) {
  return withTenantRequest(request, 'pelanggan', async (tx, context) => {
    const customerId = context.user.customerId;
    if (context.isCore || context.role !== 'pelanggan' || !Number.isSafeInteger(customerId) || customerId! <= 0) {
      return { allowed: false as const, rows: [] };
    }
    const customer = await tx.pelanggan.findFirst({ where: { id: customerId!, tenantId: context.tenantId, deletedAt: null }, select: { id: true } });
    if (!customer) return { allowed: false as const, rows: [] };
    const rows = await tx.tagihan.findMany({
      where: { tenantId: context.tenantId, pelangganId: customer.id, deletedAt: null, pelanggan: { is: { id: customer.id, tenantId: context.tenantId, deletedAt: null } } },
      select: { id: true, noInvoice: true, bulan: true, tahun: true, jumlah: true, denda: true, status: true, jatuhTempo: true },
      orderBy: [{ tahun: 'desc' }, { bulan: 'desc' }, { id: 'desc' }], take: 100,
    });
    return { allowed: true as const, rows };
  });
}

export async function loadOperationalTasks(request: Request) {
  return withTenantRequest(request, 'operasional', async (tx, context) => {
    if (context.isCore || context.estateScope !== 'single_estate' || !context.estateId) return { allowed: false as const, rows: [] };
    const rows = await tx.pengangkutan.findMany({
      where: { tenantId: context.tenantId, deletedAt: null, pelanggan: { is: {
        tenantId: context.tenantId, deletedAt: null, house: { is: { tenantId: context.tenantId, estateId: context.estateId } },
      } } },
      select: { id: true, status: true, tanggal: true, pelanggan: { select: { nama: true, alamat: true, kodePelanggan: true } } },
      orderBy: [{ tanggal: 'desc' }, { id: 'desc' }], take: 100,
    });
    return { allowed: true as const, rows };
  });
}
