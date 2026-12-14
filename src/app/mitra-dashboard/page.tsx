import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { loadAdminOverview } from '@/lib/server/principal-workspaces';
export const dynamic = 'force-dynamic';

export default async function MitraDashboard() {
  const h = await headers();
  const result = await loadAdminOverview(new Request('https://localhost/mitra-dashboard', { headers: h }));
  if (!result.ok || !result.data) redirect('/login?error=akses');
  return <main className="mx-auto max-w-5xl space-y-6 p-6">
    <header><h1 className="text-2xl font-bold">Admin Mitra</h1><p>Ringkasan tenant terverifikasi. Tidak ada akses platform atau perubahan finansial dari workspace baca saja ini.</p></header>
    <dl className="grid gap-4 sm:grid-cols-3">
      <div className="rounded-lg border p-4"><dt>Pelanggan aktif dalam cakupan</dt><dd className="text-2xl font-semibold">{result.data.customers}</dd></div>
      <div className="rounded-lg border p-4"><dt>Tagihan terbuka</dt><dd className="text-2xl font-semibold">{result.data.openBills}</dd></div>
      <div className="rounded-lg border p-4"><dt>Tugas terjadwal</dt><dd className="text-2xl font-semibold">{result.data.tasks}</dd></div>
    </dl>
    <p role="status">Perubahan data dan integrasi tetap dikunci sampai kapabilitasnya diotorisasi.</p>
  </main>;
}
