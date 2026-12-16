import { configuredAppMode } from '@/lib/demo/config';
import { DEMO_PREVIEW_TENANTS, isDemoPreviewTenant } from '@/lib/demo/preview';
import type { TenantConfig, TenantContext } from './types';

/**
 * Bangun TenantConfig sintetis untuk tenant preview Demo.
 * Tidak pernah membaca database atau data pelanggan asli.
 */
export function demoPreviewTenantConfig(tenantId: string): TenantConfig | null {
  const tenant = DEMO_PREVIEW_TENANTS.find((t) => t.id === tenantId);
  if (!tenant) return null;
  return {
    id: tenant.id,
    slug: tenant.slug,
    namaMitra: tenant.namaMitra,
    tipe: tenant.slug === 'upsheru' ? 'mitra_percontohan' : 'mitra_mandiri',
    domains: [],
    primaryDomain: `${tenant.slug}.demo.invalid`,
    branding: {
      namaMitra: tenant.namaMitra,
      tagline: `Demo Preview ${tenant.namaMitra}`,
      logoUrl: '/images/wastepay-indonesia-logo.svg',
      warnaTema: '#047857',
      kota: 'Kota Depok',
    },
    dbConfig: { isDedicated: false },
    status: 'aktif',
    fitur: {
      retribusiSampah: true,
      tabunganSampah: true,
      jemputSampah: true,
      jualOfftaker: true,
      qrisDuitku: true,
      whatsappNotif: true,
    },
  };
}

/**
 * Di host Demo kanonik, seluruh sesi berbagi satu hostname sehingga resolusi
 * berbasis host selalu menghasilkan tenant pilot. Untuk sesi preview yang
 * terikat ke tenant sintetis lain, arahkan konteks ke tenant tersebut.
 *
 * Hanya aktif bila:
 *  - mode aplikasi benar-benar `demo` (bukan live/audit),
 *  - host sudah valid (bukan core),
 *  - `session.tenantId` adalah tenant preview Demo yang terdaftar.
 */
export function applyDemoPreviewTenant<T extends { tenantId?: string | null; role?: string }>(
  ctx: TenantContext,
  session: T | null | undefined
): TenantContext {
  if (configuredAppMode() !== 'demo') return ctx;
  if (!ctx.isValid || ctx.isCore) return ctx;
  const tenantId = session?.tenantId;
  if (!tenantId || !isDemoPreviewTenant(tenantId)) return ctx;
  if (ctx.tenant.id === tenantId) return ctx;

  const config = demoPreviewTenantConfig(tenantId);
  if (!config) return ctx;
  return {
    ...ctx,
    tenant: config,
    isCore: false,
    isPilot: config.slug === 'upsheru',
  };
}
