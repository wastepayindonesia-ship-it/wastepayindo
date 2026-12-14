import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { loadPortalBills } from '@/lib/server/principal-workspaces';
import { formatRupiah } from '@/lib/utils';
export const dynamic = 'force-dynamic';

export default async function CustomerPortalPage() {
  const h = await headers();
  const result = await loadPortalBills(new Request('https://localhost/api/portal/tagihan', { headers: h }));
  if (!result.ok || !result.data.allowed) redirect('/login?error=akses');
  return <main className="mx-auto max-w-4xl space-y-6 p-6">
    <header><h1 className="text-2xl font-bold">Portal Pelanggan</h1><p>Tagihan milik akun Anda. Akses staf dan data pelanggan lain tidak tersedia.</p></header>
    <nav aria-label="Navigasi pelanggan"><a className="underline" href="/portal" aria-current="page">Tagihan saya</a></nav>
    <section aria-label="Tagihan saya" className="space-y-3">
      {result.data.rows.length === 0 && <p>Belum ada tagihan.</p>}
      {result.data.rows.map((bill) => <article key={bill.id} className="rounded-lg border p-4">
        <h2 className="font-semibold">{bill.noInvoice || `${bill.bulan}/${bill.tahun}`}</h2>
        <dl><dt>Periode</dt><dd>{bill.bulan}/{bill.tahun}</dd><dt>Tagihan pokok</dt><dd>{formatRupiah(bill.jumlah)}</dd><dt>Denda</dt><dd>{formatRupiah(bill.denda ?? 0)}</dd><dt>Status</dt><dd>{bill.status}</dd></dl>
      </article>)}
    </section>
  </main>;
}
