import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { demoOrigin } from '@/lib/demo/config';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'WastePay Demo', robots: { index: false, follow: false } };
export default async function DemoLayout({ children }: { children: ReactNode }) {
  const h = await headers();
  const host = h.get('host');
  const protocol = process.env.VERCEL === '1' ? 'https:' : 'http:';
  let allowed = false;
  try { allowed = Boolean(host && demoOrigin(process.env, new URL(`${protocol}//${host}`))); } catch { /* fail closed */ }
  if (!allowed) notFound();
  return <main id="main-content" className="mx-auto min-w-0 max-w-7xl px-3 pb-12 pt-4 sm:px-6">
    <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950" role="note">
      WASTEPAY DEMO — DATA SIMULASI
      <span className="block pt-1 font-normal">Tanpa transaksi, pesan, pengunggahan atau basis data sungguhan.</span>
    </div>
    {children}
  </main>;
}
