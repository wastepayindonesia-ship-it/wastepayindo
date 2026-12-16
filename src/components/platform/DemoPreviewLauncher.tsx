'use client';

import { useState } from 'react';

export type DemoPreviewLauncherTenant = {
  id: string;
  slug: string;
  namaMitra: string;
  tipe: string;
  status: 'aktif' | 'suspend' | 'maintenance';
  roles: Array<{ role: string; label: string; workspace: string }>;
};

type LauncherProps = {
  tenants: DemoPreviewLauncherTenant[];
};

export function DemoPreviewLauncher({ tenants }: LauncherProps) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openPreview(tenantId: string, role: string) {
    const key = `${tenantId}:${role}`;
    setPending(key);
    setError(null);
    try {
      const res = await fetch('/api/platform/demo-switch', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tenantId, role }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.workspace) {
        setError(body?.error || 'Gagal membuka sesi preview.');
        setPending(null);
        return;
      }
      window.location.assign(body.workspace);
    } catch {
      setError('Gagal menghubungi server.');
      setPending(null);
    }
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {error}
        </p>
      ) : null}

      {tenants.map((tenant) => (
        <section
          key={tenant.id}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                {tenant.namaMitra}
              </h2>
              <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {tenant.id} · {tenant.tipe} · {tenant.slug}
              </p>
            </div>
            <span
              className={
                tenant.status === 'aktif'
                  ? 'rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }
            >
              {tenant.status}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {tenant.roles.map((item) => {
              const key = `${tenant.id}:${item.role}`;
              const busy = pending === key;
              return (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => openPreview(tenant.id, item.role)}
                  disabled={pending !== null || tenant.status !== 'aktif'}
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                >
                  {busy ? 'Membuka…' : item.label}
                  <span className="ml-1.5 font-mono text-[10px] font-medium opacity-70">
                    {item.workspace}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
