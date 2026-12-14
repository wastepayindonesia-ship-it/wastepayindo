import { headers } from 'next/headers';
import { isReadOnlyDatabasePolicy } from '@/lib/db/policy';
import { redirect } from 'next/navigation';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { POST as recordPayment } from '@/app/api/pembayaran/route';
import { formatRupiah } from '@/lib/utils';
import { hitungRincian } from '@/lib/invoice';
export const dynamic = 'force-dynamic';

async function recordCash(form: FormData) {
  'use server';
  if (isReadOnlyDatabasePolicy()) redirect('/kasir?result=denied');
  const h = new Headers(await headers());
  h.set('content-type', 'application/json');
  const result = await recordPayment(new Request('https://localhost/api/pembayaran', { method: 'POST', headers: h,
    body: JSON.stringify({ tagihanId: form.get('tagihanId'), pelangganId: form.get('pelangganId'), jumlah: form.get('jumlah'), metode: 'tunai' }),
  }));
  redirect(result.ok ? '/kasir?result=pending' : '/kasir?result=denied');
}

export default async function CashierWorkspacePage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const h = await headers();
  const result = await withTenantRequest(new Request('https://localhost/kasir', { headers: h }), 'kasir', async (tx, context) => {
    if (context.role !== 'kasir' || context.isCore || context.estateScope !== 'single_estate' || !context.estateId) return null;
    return tx.tagihan.findMany({ where: { tenantId: context.tenantId, deletedAt: null, status: { in: ['belum_bayar', 'tunggakan'] },
      pelanggan: { is: { tenantId: context.tenantId, deletedAt: null, house: { is: { tenantId: context.tenantId, estateId: context.estateId } } } },
    }, select: { id: true, pelangganId: true, jumlah: true, denda: true, bulan: true, tahun: true, noInvoice: true,
      pelanggan: { select: { kodePelanggan: true, nama: true } },
      pembayaran: { where: { tenantId: context.tenantId, status: { in: ['pending', 'terverifikasi'] } }, select: { pelangganId: true }, take: 1 },
    }, orderBy: [{ tahun: 'desc' }, { bulan: 'desc' }, { id: 'asc' }], take: 100 });
  });
  if (!result.ok || !result.data) redirect('/login?error=akses');
  const query = await searchParams;
  const readOnly = isReadOnlyDatabasePolicy();
  return <main className="mx-auto max-w-4xl space-y-6 p-6">
    <header><h1 className="text-2xl font-bold">Kasir</h1><p>Tagihan dalam estate penugasan. Penerimaan tunai menunggu verifikasi Admin Mitra; kasir tidak dapat menyetujui pembayarannya sendiri.</p></header>
    {readOnly && <p role="status">Mode baca saja. Pencatatan dan verifikasi pembayaran belum diaktifkan.</p>}
    <nav aria-label="Navigasi kasir"><a className="underline" href="/kasir" aria-current="page">Penerimaan kas</a></nav>
    {query.result && <p role="status">{query.result === 'pending' ? 'Pembayaran dicatat dan menunggu verifikasi admin.' : 'Pembayaran tidak dicatat. Muat ulang dan periksa status sebelum mencoba kembali.'}</p>}
    <section aria-label="Tagihan estate saya" className="space-y-4">
      {result.data.length === 0 && <p>Tidak ada tagihan yang dapat dicatat.</p>}
      {result.data.map((bill) => <article key={bill.id} className="space-y-2 rounded-lg border p-4">
        <h2 className="font-semibold">{bill.pelanggan.kodePelanggan} — {bill.pelanggan.nama}</h2>
        <p>{bill.noInvoice || `${bill.bulan}/${bill.tahun}`} · {formatRupiah(hitungRincian(bill.jumlah, bill.denda).total)}</p>
        {bill.pembayaran.some((p) => p.pelangganId === bill.pelangganId) ? <p>Pembayaran perlu direkonsiliasi oleh admin.</p> : readOnly ? <p>Penerimaan kas dikunci sampai otorisasi transaksi disetujui.</p> : <form action={recordCash} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tagihanId" value={bill.id} /><input type="hidden" name="pelangganId" value={bill.pelangganId} />
          <label className="flex flex-col" htmlFor={`cash-${bill.id}`}>Jumlah diterima (Rp)<input className="rounded border p-2" id={`cash-${bill.id}`} name="jumlah" type="number" min={hitungRincian(bill.jumlah, bill.denda).total} step="1" required /></label>
          <button className="rounded border px-3 py-2" type="submit">Catat tunai — pending</button>
        </form>}
      </article>)}
    </section>
  </main>;
}
