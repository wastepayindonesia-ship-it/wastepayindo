import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { loadOperationalTasks } from '@/lib/server/principal-workspaces';
export const dynamic = 'force-dynamic';

export default async function OperationalWorkspacePage() {
  const h = await headers();
  const result = await loadOperationalTasks(new Request('https://localhost/api/operasional/tugas', { headers: h }));
  if (!result.ok || !result.data.allowed) redirect('/login?error=akses');
  return <main className="mx-auto max-w-4xl space-y-6 p-6">
    <header><h1 className="text-2xl font-bold">Admin Operasional</h1><p>Tugas dalam area penugasan Anda. Tidak tersedia akses ke keuangan, ekspor kontak, atau administrasi akun.</p></header>
    <nav aria-label="Navigasi operasional"><a className="underline" href="/operasional" aria-current="page">Tugas area saya</a></nav>
    <section aria-label="Tugas area saya" className="space-y-3">
      {result.data.rows.length === 0 && <p>Belum ada tugas.</p>}
      {result.data.rows.map((task) => <article key={task.id} className="rounded-lg border p-4">
        <h2 className="font-semibold">{task.pelanggan.kodePelanggan} — {task.pelanggan.nama}</h2>
        <p>{task.pelanggan.alamat}</p><p>Status: {task.status}</p>
      </article>)}
    </section>
  </main>;
}
