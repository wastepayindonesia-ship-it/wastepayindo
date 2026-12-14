import { headers } from 'next/headers';
import { isReadOnlyDatabasePolicy } from '@/lib/db/policy';
import { redirect } from 'next/navigation';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { activeDriverTaskWhere, driverTaskDto, driverTaskSelect } from '@/lib/server/driver-assignment';
import { handleDriverTaskReport } from '@/lib/server/driver-task-handlers';
export const dynamic = 'force-dynamic';

async function reportTask(form: FormData) {
  'use server';
  if (isReadOnlyDatabasePolicy()) redirect('/driver?error=readonly');
  const h = new Headers(await headers());
  h.set('content-type', 'application/json');
  const result = await handleDriverTaskReport(new Request('https://localhost/api/pengangkutan/lapor', {
    method: 'POST', headers: h, body: JSON.stringify({ status: form.get('status') }),
  }), Number(form.get('taskId')));
  redirect(result.ok ? '/driver' : '/driver?error=assignment');
}

export default async function DriverWorkspacePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const h = await headers();
  const result = await withTenantRequest(new Request('https://localhost/driver', { headers: h }), 'petugas', async (tx, context) => {
    const where = activeDriverTaskWhere(context);
    if (!where) return null;
    const tasks = await tx.pengangkutan.findMany({ where, select: driverTaskSelect, orderBy: { id: 'asc' }, take: 100 });
    return tasks.map(driverTaskDto).filter((task) => task !== null);
  });
  if (!result.ok || !result.data) redirect('/login?error=akses');
  const { error } = await searchParams;
  const readOnly = isReadOnlyDatabasePolicy();
  return <main className="mx-auto max-w-3xl space-y-6 p-6">
    <header><h1 className="text-2xl font-bold">Tugas Driver</h1><p>Hanya assignment aktif hari ini. Data keuangan dan kontak pelanggan tidak tersedia.</p></header>
    <nav aria-label="Navigasi driver"><a className="underline" href="/driver" aria-current="page">Tugas aktif</a></nav>
    {error && <p role="alert">Laporan tidak disimpan. Assignment mungkin sudah berubah; muat ulang sebelum mencoba kembali.</p>}
    <section aria-label="Tugas aktif" className="space-y-4">
      {result.data.length === 0 && <p>Tidak ada tugas aktif.</p>}
      {result.data.map((task) => <article key={task.id} className="space-y-2 rounded-lg border p-4">
        <h2 className="font-semibold">{task.pelanggan.kodePelanggan}</h2><p>{task.pelanggan.alamat}</p>
        {task.pelanggan.patokanLokasi && <p>{task.pelanggan.patokanLokasi}</p>}
        {readOnly ? <p role="status">Assignment baca saja; laporan belum diaktifkan.</p> : <form action={reportTask} className="flex flex-wrap gap-2">
          <input type="hidden" name="taskId" value={task.id} />
          <button className="rounded border px-3 py-2" type="submit" name="status" value="diambil">Selesai diangkut</button>
          <button className="rounded border px-3 py-2" type="submit" name="status" value="kosong">Sampah kosong</button>
          <button className="rounded border px-3 py-2" type="submit" name="status" value="tidak_diangkut">Tidak dapat diangkut</button>
        </form>}
      </article>)}
    </section>
  </main>;
}
