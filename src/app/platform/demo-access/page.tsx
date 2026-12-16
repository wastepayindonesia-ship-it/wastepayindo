import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import AdminShell from '@/components/AdminShell';
import { getSession } from '@/lib/auth';
import { configuredAppMode } from '@/lib/demo/config';
import {
  DEMO_PREVIEW_ROLES,
  DEMO_PREVIEW_ROLE_LABELS,
  DEMO_PREVIEW_TENANTS,
  DEMO_PREVIEW_WORKSPACES,
} from '@/lib/demo/preview';
import { CORE_TENANT, resolveTenantWithDbFallback } from '@/lib/tenant';
import type { AdminShellInitialContext } from '@/components/admin/AdminShellContext';
import { DemoPreviewLauncher } from '@/components/platform/DemoPreviewLauncher';

export const dynamic = 'force-dynamic';

export default async function DemoAccessPage() {
  const isDemo = configuredAppMode() === 'demo';
  if (!isDemo) redirect('/platform');

  const session = await getSession();
  if (!session || session.role !== 'superadmin') {
    redirect('/login?error=akses');
  }

  const headersList = await headers();
  const host = headersList.get('x-forwarded-host') || headersList.get('host') || '';
  const resolved = await resolveTenantWithDbFallback(host);
  if (!resolved.isValid) redirect('/login?error=akses');

  const shellContext: AdminShellInitialContext = {
    initialUser: {
      id: session.id,
      email: session.email,
      nama: session.nama,
      role: session.role,
    },
    isCore: true,
    tenant: resolved.isCore ? resolved.tenant : CORE_TENANT,
    brandName: 'WastePay',
    brandTagline: 'Platform Pusat Depok',
    brandLogo: '/images/wastepay-indonesia-logo.svg',
  };

  const tenants = DEMO_PREVIEW_TENANTS.map((t) => ({
    ...t,
    roles: DEMO_PREVIEW_ROLES.map((role) => ({
      role,
      label: DEMO_PREVIEW_ROLE_LABELS[role],
      workspace: DEMO_PREVIEW_WORKSPACES[role],
    })),
  }));

  return (
    <AdminShell shellContext={shellContext}>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
        <header className="mb-6">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-700 dark:text-amber-400">
            Demo Only · Test Dashboard
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50">
            Test Dashboard — Akses Semua Peran
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
            Pilih tenant sintetis dan peran untuk membuka workspace yang diuji. Sesi preview
            diterbitkan lewat autentikasi Demo yang sah, tetap tunduk pada RBAC dan tenant
            isolation, dan hanya berisi data simulasi.
          </p>
        </header>

        <div className="mb-5 flex flex-wrap items-center gap-2">
          <Link
            href="/platform"
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            ← Kembali ke Platform
          </Link>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {tenants.length} tenant sintetis · {DEMO_PREVIEW_ROLES.length} peran
          </span>
        </div>

        <DemoPreviewLauncher tenants={tenants} />

        <p className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[12px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
          Keamanan: fitur ini tidak aktif di luar mode Demo. Setiap perpindahan sesi
          memverifikasi ulang sesi Superadmin; tombol <strong>Kembali ke Superadmin</strong>{' '}
          memakai tiket bertanda tangan yang kedaluwarsa dalam 30 menit. Tidak ada akses ke
          akun atau data pelanggan asli.
        </p>
      </div>
    </AdminShell>
  );
}
