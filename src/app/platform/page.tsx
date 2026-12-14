import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { loadPlatformRegistry } from '@/lib/server/principal-workspaces';
export const dynamic = 'force-dynamic';

export default async function PlatformWorkspace() {
  const h = await headers();
  const rows = await loadPlatformRegistry(new Request('https://localhost/platform', { headers: h }));
  if (!rows) redirect('/login?error=akses');
  return <main className="mx-auto max-w-5xl space-y-6 p-6">
    <header><h1 className="text-2xl font-bold">Platform WastePay</h1><p>Registry mitra untuk identitas Superadmin terverifikasi. Bukan akses implisit ke data pelanggan lintas tenant.</p></header>
    <section aria-label="Registry mitra" className="space-y-3">
      {rows.length === 0 && <p>Tidak ada registry yang dapat dibaca.</p>}
      {rows.map(row => <article className="rounded-lg border p-4" key={row.id}><h2 className="font-semibold">{row.namaMitra}</h2><p>{row.slug} · {row.status}</p></article>)}
    </section>
    <p role="status">Provisioning, konfigurasi kredensial dan mutasi lintas tenant tidak diaktifkan.</p>
  </main>;
}
