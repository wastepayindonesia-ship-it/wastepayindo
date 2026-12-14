"use client";
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { Action, Row, Section } from '@/lib/demo/simulation';

type Prompt = { heading: string; endpoint?: 'mutate' | 'reset' | 'logout'; event?: { a: Action; id: string }; receipt?: Row };
const PER_PAGE = 8;
export function DemoWorkspace({ title, token, sections, stateInvalid }: { title: string; token: string; sections: Section[]; stateInvalid: boolean }) {
  const [selected, setSelected] = useState(sections[0]?.key ?? '');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [index, setIndex] = useState(0);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const current = sections.find(x => x.key === selected) ?? sections[0];
  const rows = (current?.rows ?? []).filter(r => (filter !== 'action' || r.actions?.length) && [r.id, ...r.cells].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE)), page = Math.min(index, pages - 1);
  const choose = (key: string) => { setSelected(key); setIndex(0); setQuery(''); setFilter('all'); };
  const ask = (data: Prompt) => { setPrompt(data); dialog.current?.showModal(); };
  async function execute() {
    if (!prompt?.endpoint || busy) return;
    setBusy(true); setMessage('');
    try {
      const res = await fetch(`/api/demo/${prompt.endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Demo-CSRF': token }, body: JSON.stringify(prompt.event ?? {}) });
      if (res.status === 401) { window.location.replace('/demo/login'); return; }
      if (!res.ok) throw new Error();
      if (prompt.endpoint === 'logout') { window.location.replace('/demo/login'); return; }
      dialog.current?.close(); setFailure(false); setMessage('Perubahan simulasi tersimpan di sesi ini.'); router.refresh();
    } catch { dialog.current?.close(); setFailure(true); setMessage('Aksi ditolak atau belum tersimpan. Muat ulang jika diperlukan.'); }
    finally { setBusy(false); }
  }
  return <div className="min-w-0 space-y-5">
    <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold">{title}</h1><p className="text-sm">Ruang kerja demo • Sesi terbatas • Data kembali ke awal saat sesi berakhir</p></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" onClick={() => ask({ heading: 'Atur ulang data sesi ini?', endpoint: 'reset' })}>Setel ulang</Button>
        <Button variant="outline" className="min-h-11" onClick={() => ask({ heading: 'Keluar dari demo?', endpoint: 'logout' })}>Keluar</Button>
      </div>
    </header>
    {message && <p role={failure ? 'alert' : 'status'} className="rounded-lg border px-3 py-2 text-sm">{message}</p>}
    {stateInvalid && <p role="alert">Data sesi tidak dapat dibaca. Setel ulang untuk melanjutkan.</p>}
    {current && <div className="grid min-w-0 gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <nav aria-label="Bagian ruang kerja" className="min-w-0">
        <label className="block text-sm font-semibold lg:hidden">Bagian
          <select className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3 dark:bg-zinc-900" value={current.key} onChange={e => choose(e.target.value)}>
            {sections.map(s => <option key={s.key} value={s.key}>{s.title}</option>)}
          </select>
        </label>
        <ul className="hidden space-y-1 lg:block">{sections.map(s => <li key={s.key}>
          <Button className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" variant={current.key === s.key ? 'default' : 'ghost'}
            aria-current={current.key === s.key ? 'page' : undefined} onClick={() => choose(s.key)}>{s.title}</Button>
        </li>)}</ul>
      </nav>
      <section className="min-w-0 space-y-4" aria-labelledby="demo-section">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="demo-section" className="text-xl font-bold">{current.title}</h2><span className="text-sm" aria-live="polite">{rows.length} data fiksi</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="min-w-0 text-sm font-semibold">Cari data
            <input type="search" value={query} maxLength={64} onChange={e => { setQuery(e.target.value); setIndex(0); }} className="mt-1 block min-h-11 w-full rounded-lg border bg-transparent px-3" />
          </label>
          <label className="min-w-0 text-sm font-semibold">Penyaring
            <select value={filter} onChange={e => { setFilter(e.target.value); setIndex(0); }} className="mt-1 block min-h-11 w-full rounded-lg border bg-white px-3 dark:bg-zinc-900">
              <option value="all">Semua data</option><option value="action">Dengan aksi simulasi</option>
            </select>
          </label>
        </div>
        {rows.length === 0 && <p role="status" className="rounded-lg border p-4">Tidak ada data yang cocok.</p>}
        <ul className="grid min-w-0 gap-3 xl:grid-cols-2">
          {rows.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(r => <li key={r.id} className="min-w-0">
            <Card className="h-full min-w-0 p-4">
              <h3 className="mb-2 font-bold">{r.id}</h3>
              <dl className="space-y-2 text-sm">{r.cells.map((c, i) => <div key={current.columns[i]} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <dt className="break-words text-slate-600 dark:text-zinc-300">{current.columns[i]}</dt><dd className="break-words font-medium">{c}</dd>
              </div>)}</dl>
              <div className="mt-3 flex flex-wrap gap-2">{r.actions?.map(a => <Button key={a.a} className="h-auto min-h-11 whitespace-normal" onClick={() => ask({ heading: `${a.label} — ${r.id}?`, endpoint: 'mutate', event: { a: a.a, id: r.id } })}>{a.label}</Button>)}
                {current.key === 'tagihan' && <Button variant="outline" className="min-h-11" onClick={() => ask({ heading: 'Kuitansi SIMULASI / DEMO', receipt: r })}>Lihat kuitansi</Button>}
              </div>
            </Card>
          </li>)}
        </ul>
        {pages > 1 && <nav aria-label="Halaman data" className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="min-h-11" disabled={page === 0} onClick={() => setIndex(page - 1)}>Sebelumnya</Button>
          <span className="text-sm" aria-live="polite">{page + 1} / {pages}</span>
          <Button variant="outline" className="min-h-11" disabled={page >= pages - 1} onClick={() => setIndex(page + 1)}>Selanjutnya</Button>
        </nav>}
      </section>
    </div>}
    <dialog ref={dialog} aria-labelledby="demo-dialog-title" onCancel={e => { if (busy) e.preventDefault(); }} className="m-auto max-h-[85vh] w-11/12 max-w-lg rounded-xl bg-white p-5 text-slate-900 backdrop:bg-black/50 dark:bg-zinc-900 dark:text-white">
      <h2 id="demo-dialog-title" className="mb-4 text-lg font-bold">{prompt?.heading}</h2>
      {prompt?.receipt ? <div className="space-y-2 pb-4 text-sm"><p>Dokumen fiksi, bukan bukti pembayaran.</p><p>{prompt.receipt.id} · {prompt.receipt.cells[0]} · {prompt.receipt.cells[1]}</p>
        <p>Tagihan: {prompt.receipt.cells[2]} · {prompt.receipt.cells[3]}</p><p>Dibayar: {prompt.receipt.cells[4]}</p></div> : <p className="pb-4 text-sm">Hanya sesi demo ini yang berubah. Tidak ada efek di luar demo.</p>}
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => dialog.current?.close()}>{prompt?.receipt ? 'Tutup' : 'Batal'}</Button>
        {prompt?.endpoint && <Button disabled={busy} onClick={execute}>{busy ? 'Memproses…' : 'Konfirmasi'}</Button>}</div>
    </dialog>
  </div>;
}
