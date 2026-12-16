import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { hitungRincian } from '@/lib/invoice';
import { CustomerPortalClient, type CustomerPortalData } from '@/components/portal/CustomerPortalClient';
import { DemoPreviewBanner } from '@/components/platform/DemoPreviewBanner';

export const dynamic = 'force-dynamic';

export default async function CustomerPortalPage() {
  const h = await headers();
  const result = await withTenantRequest(
    new Request('https://localhost/api/portal/tagihan', { headers: h }),
    'pelanggan',
    async (tx, context) => {
      const customerId = context.user.customerId;
      if (
        context.isCore ||
        context.role !== 'pelanggan' ||
        !Number.isSafeInteger(customerId) ||
        customerId! <= 0
      ) {
        return null;
      }

      const customer = await tx.pelanggan.findFirst({
        where: { id: customerId!, tenantId: context.tenantId, deletedAt: null },
        select: {
          id: true,
          kodePelanggan: true,
          nama: true,
          alamat: true,
          status: true,
          paket: { select: { nama: true } },
          house: { select: { estate: { select: { nama: true } } } },
        },
      });
      if (!customer) return null;

      const [bills, pickups, schedules, complaints, marketplace, pickupCategories, pickupOrders] =
        await Promise.all([
          tx.tagihan.findMany({
            where: {
              tenantId: context.tenantId,
              pelangganId: customer.id,
              deletedAt: null,
            },
            select: {
              id: true,
              noInvoice: true,
              bulan: true,
              tahun: true,
              jumlah: true,
              denda: true,
              status: true,
              jatuhTempo: true,
            },
            orderBy: [{ tahun: 'desc' }, { bulan: 'desc' }, { id: 'desc' }],
            take: 100,
          }),
          tx.pengangkutan.findMany({
            where: { tenantId: context.tenantId, pelangganId: customer.id, deletedAt: null },
            select: { id: true, tanggal: true, status: true, catatan: true },
            orderBy: { tanggal: 'desc' },
            take: 12,
          }),
          tx.jadwal.findMany({
            where: { tenantId: context.tenantId, pelangganId: customer.id, aktif: true },
            select: { id: true, hari: true, jam: true, rute: { select: { nama: true } } },
          }),
          tx.komplain.findMany({
            where: { tenantId: context.tenantId, pelangganId: customer.id },
            select: { id: true, jenis: true, deskripsi: true, status: true, tanggapan: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
            take: 20,
          }),
          tx.shopeeAffiliateProduct.findMany({
            where: { tenantId: context.tenantId, isActive: true },
            select: { id: true, title: true, category: true, price: true, badge: true },
            orderBy: { sortOrder: 'asc' },
            take: 12,
          }),
          tx.kategoriPickup.findMany({
            where: { tenantId: context.tenantId, aktif: true },
            select: { id: true, nama: true, tarifDasar: true, satuanMuatan: true },
            orderBy: { id: 'asc' },
          }),
          tx.pesananPickup.findMany({
            where: { tenantId: context.tenantId, pelangganId: customer.id },
            select: {
              id: true,
              noOrder: true,
              estimasiMuatan: true,
              estimasiBiaya: true,
              status: true,
              kategoriPickup: { select: { nama: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 10,
          }),
        ]);

      const data: CustomerPortalData = {
        customer: {
          id: customer.id,
          kodePelanggan: customer.kodePelanggan,
          nama: customer.nama,
          alamat: customer.alamat,
          status: customer.status,
          paketNama: customer.paket?.nama || 'Paket Reguler',
          estateNama: customer.house?.estate?.nama || 'Cluster Layanan',
        },
        bills: bills.map((b) => {
          const r = hitungRincian(b.jumlah, b.denda);
          return {
            id: b.id,
            noInvoice: b.noInvoice || `${b.bulan}/${b.tahun}`,
            bulan: b.bulan,
            tahun: b.tahun,
            jumlah: b.jumlah,
            denda: r.denda,
            total: r.total,
            status: b.status,
            jatuhTempo: new Date(b.jatuhTempo).toISOString(),
          };
        }),
        pickups: pickups.map((p) => ({
          id: p.id,
          tanggal: new Date(p.tanggal).toISOString(),
          status: p.status,
          catatan: p.catatan,
        })),
        schedules: schedules.map((s) => ({
          id: s.id,
          hari: s.hari,
          jam: s.jam,
          ruteNama: s.rute?.nama || 'Rute Cluster',
        })),
        complaints: complaints.map((c) => ({
          id: c.id,
          jenis: c.jenis,
          deskripsi: c.deskripsi,
          status: c.status,
          tanggapan: c.tanggapan,
          createdAt: new Date(c.createdAt).toISOString(),
        })),
        marketplace,
        pickupCategories,
        pickupOrders: pickupOrders.map((o) => ({
          id: o.id,
          noOrder: o.noOrder,
          estimasiMuatan: o.estimasiMuatan,
          estimasiBiaya: o.estimasiBiaya,
          status: o.status,
          kategoriNama: o.kategoriPickup?.nama || 'Pickup',
        })),
      };

      return data;
    }
  );

  if (!result.ok || !result.data) redirect('/login?error=akses');
  return (
    <>
      <DemoPreviewBanner />
      <CustomerPortalClient data={result.data} />
    </>
  );
}
