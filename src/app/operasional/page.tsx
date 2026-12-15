import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import AdminShell from '@/components/AdminShell';
import { OperationalWorkspaceClient, type OperationalWorkspaceData } from '@/components/operasional/OperationalWorkspaceClient';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import type { AdminShellInitialContext } from '@/components/admin/AdminShellContext';

export const dynamic = 'force-dynamic';

export default async function OperationalWorkspacePage() {
  const h = await headers();
  const result = await withTenantRequest(
    new Request('https://localhost/operasional', { headers: h }),
    'operasional',
    async (tx, context) => {
      if (context.isCore || context.estateScope !== 'single_estate' || !context.estateId) {
        return null;
      }

      const [estate, tasks, vehicles, drivers, routes, complaints, transits, tpas, houses] =
        await Promise.all([
          tx.estate.findFirst({
            where: { id: context.estateId, tenantId: context.tenantId },
            select: { id: true, kode: true, nama: true, alamat: true, kecamatan: true },
          }),
          tx.pengangkutan.findMany({
            where: {
              tenantId: context.tenantId,
              deletedAt: null,
              pelanggan: {
                is: {
                  tenantId: context.tenantId,
                  deletedAt: null,
                  house: { is: { tenantId: context.tenantId, estateId: context.estateId } },
                },
              },
            },
            select: {
              id: true,
              status: true,
              tanggal: true,
              berat: true,
              volume: true,
              jenisSampah: true,
              catatan: true,
              petugasId: true,
              kendaraanId: true,
              tpaId: true,
              pelanggan: { select: { kodePelanggan: true, nama: true, alamat: true, patokanLokasi: true } },
              petugas: { select: { id: true, nama: true } },
              kendaraan: { select: { id: true, nama: true, platNomor: true } },
              tpa: { select: { id: true, nama: true } },
            },
            orderBy: [{ tanggal: 'desc' }, { id: 'desc' }],
            take: 100,
          }),
          tx.kendaraan.findMany({
            where: { tenantId: context.tenantId, deletedAt: null },
            select: {
              id: true,
              nama: true,
              platNomor: true,
              jenis: true,
              kapasitas: true,
              aktif: true,
              petugas: { select: { nama: true } },
            },
            orderBy: { id: 'asc' },
          }),
          tx.petugas.findMany({
            where: { tenantId: context.tenantId, deletedAt: null },
            select: { id: true, nama: true, jabatan: true, aktif: true },
            orderBy: { id: 'asc' },
          }),
          tx.rute.findMany({
            where: { tenantId: context.tenantId },
            select: {
              id: true,
              nama: true,
              hari: true,
              jam: true,
              aktif: true,
              petugas: { select: { nama: true } },
              kendaraan: { select: { nama: true } },
            },
            orderBy: { id: 'asc' },
          }),
          tx.komplain.findMany({
            where: {
              tenantId: context.tenantId,
              pelanggan: {
                is: {
                  tenantId: context.tenantId,
                  deletedAt: null,
                  house: { is: { tenantId: context.tenantId, estateId: context.estateId } },
                },
              },
            },
            select: {
              id: true,
              jenis: true,
              deskripsi: true,
              status: true,
              tanggapan: true,
              createdAt: true,
              pelanggan: { select: { kodePelanggan: true, alamat: true } },
            },
            orderBy: { createdAt: 'desc' },
          }),
          tx.titikTransit.findMany({
            where: { tenantId: context.tenantId },
            select: { id: true, nama: true, alamat: true, aktif: true, catatan: true },
            orderBy: { id: 'asc' },
          }),
          tx.tpa.findMany({
            where: { tenantId: context.tenantId },
            select: { id: true, nama: true, kota: true, jarak: true, aktif: true },
            orderBy: { id: 'asc' },
          }),
          tx.house.findMany({
            where: { tenantId: context.tenantId, estateId: context.estateId },
            select: {
              id: true,
              kode: true,
              alamat: true,
              status: true,
              area: { select: { nama: true } },
            },
            orderBy: { id: 'asc' },
          }),
        ]);

      const data: OperationalWorkspaceData = {
        estate,
        tasks: tasks.map((t) => ({
          ...t,
          tanggal: new Date(t.tanggal).toISOString(),
        })),
        vehicles: vehicles.map((v) => ({
          id: v.id,
          nama: v.nama,
          platNomor: v.platNomor,
          jenis: v.jenis,
          kapasitas: v.kapasitas,
          aktif: v.aktif,
          petugasNama: v.petugas?.nama ?? null,
        })),
        drivers,
        routes: routes.map((r) => ({
          id: r.id,
          nama: r.nama,
          hari: r.hari,
          jam: r.jam,
          aktif: r.aktif,
          petugasNama: r.petugas?.nama ?? null,
          kendaraanNama: r.kendaraan?.nama ?? null,
        })),
        complaints: complaints.map((c) => ({
          id: c.id,
          jenis: c.jenis,
          deskripsi: c.deskripsi,
          status: c.status,
          tanggapan: c.tanggapan,
          createdAt: new Date(c.createdAt).toISOString(),
          kodePelanggan: c.pelanggan.kodePelanggan,
          alamat: c.pelanggan.alamat,
        })),
        transits,
        tpas,
        houses: houses.map((house) => ({
          id: house.id,
          kode: house.kode,
          alamat: house.alamat,
          status: house.status,
          areaNama: house.area?.nama ?? null,
        })),
      };

      return { context, data };
    }
  );

  if (!result.ok || !result.data) redirect('/login?error=akses');

  const { context, data } = result.data;
  const shellContext: AdminShellInitialContext = {
    initialUser: {
      id: context.user.id,
      email: context.user.email,
      nama: context.user.nama,
      role: context.role,
    },
    isCore: false,
    tenant: context.tenant,
    brandName: context.tenant.branding?.namaMitra || 'WastePay',
    brandTagline: context.tenant.branding?.kota || 'Operasional Estate',
    brandLogo: context.tenant.branding?.logoUrl || '/images/wastepay-indonesia-logo.svg',
  };

  return (
    <AdminShell shellContext={shellContext}>
      <OperationalWorkspaceClient data={data} />
    </AdminShell>
  );
}
