import Link from 'next/link';
export const dynamic = 'force-dynamic';

/** No database, credentials, customer data, account provisioning or live providers. */
export default function PreviewAuditPage() {
  return <main className="mx-auto max-w-3xl space-y-8 px-6 py-16">
    <header className="space-y-3"><p className="text-sm font-semibold uppercase tracking-widest">WastePay.id · Owner audit</p><h1 className="text-3xl font-bold">Preview terlindungi, data existing tetap sensitif</h1><p>Checkpoint aplikasi ini dibatasi untuk audit deployment dan tampilan login. Ini bukan bukti bahwa seluruh P0 atau enam workflow principal sudah selesai.</p></header>
    <section className="space-y-3 rounded-xl border p-6" aria-labelledby="access-title"><h2 id="access-title" className="text-xl font-semibold">Batas akses checkpoint</h2><ul className="list-disc space-y-2 pl-5"><li>Tidak ada akun demo, seed, database atau project tambahan.</li><li>Akses database, API data pelanggan, Server Actions, cron, pembayaran dan notifikasi dinonaktifkan pada Preview ini.</li><li>Login dapat diaudit secara visual; pengiriman kredensial ditolak sebelum autentikasi atau akses database.</li><li>Preview ini tidak memverifikasi kesiapan database. Runtime dengan least-privilege, RLS, resource ownership dan authorization wajib diverifikasi sebelum workflow data dibuka.</li></ul></section>
    <nav aria-label="Audit deployment" className="flex flex-wrap gap-4"><Link className="rounded-lg border px-4 py-3 font-semibold underline" href="/login">Audit tampilan login</Link><a className="rounded-lg border px-4 py-3 underline" href="/api/health">Liveness tanpa akses database</a></nav>
    <footer className="text-sm">Arsitektur portabel: Next.js standalone pada VPS dan Supabase existing. Tidak ada provisioning VPS, merge main, atau production deployment pada checkpoint ini.</footer>
  </main>;
}
