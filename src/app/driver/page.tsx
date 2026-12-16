import { headers } from 'next/headers';
import { isReadOnlyDatabasePolicy } from '@/lib/db/policy';
import { redirect } from 'next/navigation';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { activeDriverTaskWhere, driverServiceDay, driverTaskDto, driverTaskSelect } from '@/lib/server/driver-assignment';
import { handleDriverTaskReport } from '@/lib/server/driver-task-handlers';
import { DriverWorkspaceClient, type DriverWorkspaceData } from '@/components/driver/DriverWorkspaceClient';
import { DemoPreviewBanner } from '@/components/platform/DemoPreviewBanner';

export const dynamic = 'force-dynamic';

async function reportTask(form: FormData) {
  'use server';
  if (isReadOnlyDatabasePolicy()) redirect('/driver?error=readonly');
  const h = new Headers(await headers());
  h.set('content-type', 'application/json');
  const result = await handleDriverTaskReport(
    new Request('https://localhost/api/pengangkutan/lapor', {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ status: form.get('status') }),
    }),
    Number(form.get('taskId'))
  );
  redirect(result.ok ? '/driver' : '/driver?error=assignment');
}

export default async function DriverWorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const h = await headers();
  const readOnly = isReadOnlyDatabasePolicy();

  if (readOnly) {
    const result = await withTenantRequest(
      new Request('https://localhost/driver', { headers: h }),
      'petugas',
      async (tx, context) => {
        const where = activeDriverTaskWhere(context);
        if (!where) return null;
        const tasks = await tx.pengangkutan.findMany({
          where,
          select: driverTaskSelect,
          orderBy: { id: 'asc' },
          take: 100,
        });
        return tasks.map(driverTaskDto).filter((task) => task !== null);
      }
    );
    if (!result.ok || !result.data) redirect('/login?error=akses');
    const { error } = await searchParams;
    return (
      <main className="mx-auto max-w-3xl space-y-6 p-6">
        <header>
          <h1 className="text-2xl font-bold">Tugas Driver</h1>
          <p>Hanya assignment aktif hari ini. Data keuangan dan kontak pelanggan tidak tersedia.</p>
        </header>
        <nav aria-label="Navigasi driver">
          <a className="underline" href="/driver" aria-current="page">
            Tugas aktif
          </a>
        </nav>
        {error && (
          <p role="alert">
            Laporan tidak disimpan. Assignment mungkin sudah berubah; muat ulang sebelum mencoba kembali.
          </p>
        )}
        <section aria-label="Tugas aktif" className="space-y-4">
          {result.data.length === 0 && <p>Tidak ada tugas aktif.</p>}
          {result.data.map((task) => (
            <article key={task.id} className="space-y-2 rounded-lg border p-4">
              <h2 className="font-semibold">{task.pelanggan.kodePelanggan}</h2>
              <p>{task.pelanggan.alamat}</p>
              {task.pelanggan.patokanLokasi && <p>{task.pelanggan.patokanLokasi}</p>}
              <p role="status">Assignment baca saja; laporan belum diaktifkan.</p>
            </article>
          ))}
        </section>
      </main>
    );
  }

  // Full Driver Cockpit (Demo Mode & Writable Mode)
  const fullResult = await withTenantRequest(
    new Request('https://localhost/driver', { headers: h }),
    'petugas',
    async (tx, context) => {
      const where = activeDriverTaskWhere(context);
      if (!where) return null;

      const dayRange = driverServiceDay(new Date());
      const [petugas, tasks, complaints, transit] = await Promise.all([
        tx.petugas.findFirst({
          where: { userId: context.user.id, tenantId: context.tenantId, deletedAt: null },
          select: { id: true, nama: true },
        }),
        tx.pengangkutan.findMany({
          where,
          select: { ...driverTaskSelect, catatan: true, berat: true, volume: true },
          orderBy: { id: 'asc' },
          take: 100,
        }),
        tx.komplain.findMany({
          where: {
            tenantId: context.tenantId,
            status: { in: ['baru', 'diproses'] },
            pelanggan: {
              is: {
                tenantId: context.tenantId,
                deletedAt: null,
                house: { is: { tenantId: context.tenantId, estateId: context.estateId! } },
              },
            },
          },
          select: {
            id: true,
            jenis: true,
            deskripsi: true,
            status: true,
            pelanggan: { select: { kodePelanggan: true, alamat: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        }),
        tx.titikTransit.findFirst({
          where: { tenantId: context.tenantId, aktif: true },
          select: { nama: true },
        }),
      ]);

      const [vehicle, route, attendance] = petugas
        ? await Promise.all([
            tx.kendaraan.findFirst({
              where: { petugasId: petugas.id, tenantId: context.tenantId, deletedAt: null },
              select: { nama: true, platNomor: true, jenis: true, kapasitas: true },
            }),
            tx.rute.findFirst({
              where: { petugasId: petugas.id, tenantId: context.tenantId, aktif: true },
              select: { nama: true, hari: true, jam: true },
            }),
            tx.absensi.findFirst({
              where: { petugasId: petugas.id, tenantId: context.tenantId, waktuMasuk: dayRange },
              select: { status: true, waktuMasuk: true, waktuSelesai: true },
            }),
          ])
        : [null, null, null];

      const completedTasks = tasks.filter((t) => t.status === 'diambil');
      const data: DriverWorkspaceData = {
        driverName: petugas?.nama || context.user.nama,
        vehicle: vehicle ?? null,
        route: route ?? null,
        attendance: attendance
          ? {
              status: attendance.status,
              waktuMasuk: attendance.waktuMasuk ? new Date(attendance.waktuMasuk).toISOString() : null,
              waktuSelesai: attendance.waktuSelesai ? new Date(attendance.waktuSelesai).toISOString() : null,
            }
          : null,
        tasks: tasks
          .map((t) => {
            const dto = driverTaskDto(t);
            return dto
              ? {
                  id: dto.id,
                  status: dto.status,
                  catatan: t.catatan ?? null,
                  pelanggan: {
                    kodePelanggan: dto.pelanggan.kodePelanggan,
                    alamat: dto.pelanggan.alamat,
                    patokanLokasi: dto.pelanggan.patokanLokasi,
                  },
                }
              : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null),
        complaints: complaints.map((c) => ({
          id: c.id,
          jenis: c.jenis,
          deskripsi: c.deskripsi,
          status: c.status,
          kodePelanggan: c.pelanggan.kodePelanggan,
          alamat: c.pelanggan.alamat,
        })),
        processingSummary: {
          completedCount: completedTasks.length,
          totalVolumeM3: Math.round(completedTasks.reduce((s, t) => s + Number(t.volume ?? 0.25), 0) * 10) / 10,
          totalBeratKg: Math.round(completedTasks.reduce((s, t) => s + Number(t.berat ?? 15), 0)),
          destinationName: transit?.nama || 'TPST Kalibaru',
        },
      };

      return data;
    }
  );

  if (!fullResult.ok || !fullResult.data) redirect('/login?error=akses');
  void reportTask;
  return (
    <>
      <DemoPreviewBanner />
      <DriverWorkspaceClient data={fullResult.data} />
    </>
  );
}
