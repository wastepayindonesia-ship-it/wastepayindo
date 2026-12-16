'use client';

import { useUser } from '@/hooks/useUser';
import {
  DEMO_PREVIEW_ROLE_LABELS,
  demoPreviewTenant,
  isDemoPreviewRole,
} from '@/lib/demo/preview';
import { DemoReturnButton } from './DemoReturnButton';

const IS_DEMO_BUILD = process.env.NEXT_PUBLIC_WASTEPAY_APP_MODE === 'demo';

function PreviewBannerInner() {
  const { user } = useUser();
  if (!user?.preview) return null;

  const tenant = demoPreviewTenant(user.tenantId);
  const roleLabel = isDemoPreviewRole(user.role)
    ? DEMO_PREVIEW_ROLE_LABELS[user.role]
    : user.role;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-100 px-3 py-2 text-[12px] font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100 shrink-0"
    >
      <span className="min-w-0">
        <span className="mr-1.5 rounded bg-amber-950/90 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-50">
          Demo Preview
        </span>
        Sesi uji sebagai <strong>{roleLabel}</strong>
        {tenant ? <> · {tenant.namaMitra}</> : null} · data sintetis, bukan pelanggan asli.
      </span>
      <DemoReturnButton />
    </div>
  );
}

/**
 * Banner Demo Preview: hanya tampil pada sesi yang diterbitkan Test Dashboard.
 * Pada build non-Demo komponen ini tidak memanggil `/api/auth/me` sama sekali.
 */
export function DemoPreviewBanner() {
  if (!IS_DEMO_BUILD) return null;
  return <PreviewBannerInner />;
}
