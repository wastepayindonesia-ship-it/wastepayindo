/**
 * Demo Preview registry — kerangka Test Dashboard untuk environment Demo.
 *
 * Modul ini sengaja bebas dari `node:*` agar aman diimpor komponen klien.
 * Seluruh tenant di bawah adalah tenant sintetis (`*.demo.invalid`) dan tidak
 * pernah menunjuk data pelanggan asli.
 */

export const DEMO_PREVIEW_ROLES = [
  'admin',
  'operasional',
  'kasir',
  'petugas',
  'pelanggan',
] as const;

export type DemoPreviewRole = (typeof DEMO_PREVIEW_ROLES)[number];

export type DemoPreviewTenant = {
  id: string;
  slug: string;
  namaMitra: string;
  tipe: string;
  status: 'aktif' | 'suspend' | 'maintenance';
};

/** Tenant sintetis yang memiliki data relasional lengkap untuk diuji. */
export const DEMO_PREVIEW_TENANTS: readonly DemoPreviewTenant[] = Object.freeze([
  {
    id: 'tenant-pilot-upsheru',
    slug: 'upsheru',
    namaMitra: 'Mitra Hijau Depok (Demo)',
    tipe: 'tps3r',
    status: 'aktif',
  },
  {
    id: 'tenant-demo-sawangan',
    slug: 'mitra-sawangan',
    namaMitra: 'Mitra Bersih Sawangan (Demo)',
    tipe: 'bank_sampah',
    status: 'aktif',
  },
  {
    id: 'tenant-demo-cinere',
    slug: 'mitra-cinere',
    namaMitra: 'Mitra Asri Cinere (Demo)',
    tipe: 'tps3r',
    status: 'aktif',
  },
] as const);

export const DEMO_PREVIEW_ROLE_LABELS: Record<DemoPreviewRole, string> = {
  admin: 'Admin Mitra',
  operasional: 'Operasional',
  kasir: 'Kasir',
  petugas: 'Driver',
  pelanggan: 'Konsumen',
};

/** Workspace tujuan setelah sesi preview dibuat. */
export const DEMO_PREVIEW_WORKSPACES: Record<DemoPreviewRole, string> = {
  admin: '/mitra-dashboard',
  operasional: '/operasional',
  kasir: '/kasir',
  petugas: '/driver',
  pelanggan: '/portal',
};

export const DEMO_PREVIEW_RETURN_COOKIE = 'demo_return_token';

const PREVIEW_TENANT_IDS = new Set(DEMO_PREVIEW_TENANTS.map((t) => t.id));

export function isDemoPreviewTenant(tenantId: string | null | undefined): boolean {
  return Boolean(tenantId && PREVIEW_TENANT_IDS.has(tenantId));
}

export function isDemoPreviewRole(role: string | null | undefined): role is DemoPreviewRole {
  return Boolean(role && (DEMO_PREVIEW_ROLES as readonly string[]).includes(role));
}

export function demoPreviewTenant(tenantId: string | null | undefined): DemoPreviewTenant | null {
  if (!tenantId) return null;
  return DEMO_PREVIEW_TENANTS.find((t) => t.id === tenantId) ?? null;
}

/**
 * Tabel identitas sintetis per (tenant, role) untuk Test Dashboard.
 *
 * `id` berada di rentang 9100+ agar tidak bertabrakan dengan identitas demo
 * utama (9001–9006) maupun akun petugas sintetis (9010–9011). Setiap entri
 * diikat ke estate/pelanggan/petugas milik tenant tersebut sehingga
 * `findMembership` (Demo) dan seluruh pemeriksaan RBAC tetap berjalan normal.
 */
export type DemoPreviewBinding = {
  id: number;
  estateId: number | null;
  customerId: number | null;
  petugasId: number | null;
};

export const DEMO_PREVIEW_IDENTITY_TABLE: Record<
  string,
  Record<DemoPreviewRole, DemoPreviewBinding>
> = Object.freeze({
  'tenant-pilot-upsheru': {
    admin: { id: 9101, estateId: null, customerId: null, petugasId: null },
    operasional: { id: 9102, estateId: 1, customerId: null, petugasId: null },
    kasir: { id: 9103, estateId: 1, customerId: null, petugasId: null },
    petugas: { id: 9104, estateId: 1, customerId: null, petugasId: 6 },
    pelanggan: { id: 9105, estateId: 1, customerId: 1, petugasId: null },
  },
  'tenant-demo-sawangan': {
    admin: { id: 9111, estateId: null, customerId: null, petugasId: null },
    operasional: { id: 9112, estateId: 4, customerId: null, petugasId: null },
    kasir: { id: 9113, estateId: 4, customerId: null, petugasId: null },
    petugas: { id: 9114, estateId: 4, customerId: null, petugasId: 7 },
    pelanggan: { id: 9115, estateId: 4, customerId: 31, petugasId: null },
  },
  'tenant-demo-cinere': {
    admin: { id: 9121, estateId: null, customerId: null, petugasId: null },
    operasional: { id: 9122, estateId: 5, customerId: null, petugasId: null },
    kasir: { id: 9123, estateId: 5, customerId: null, petugasId: null },
    petugas: { id: 9124, estateId: 5, customerId: null, petugasId: 8 },
    pelanggan: { id: 9125, estateId: 5, customerId: 41, petugasId: null },
  },
});

export function demoPreviewIdentityId(
  tenantId: string | null | undefined,
  role: string | null | undefined
): number | null {
  if (!tenantId || !role) return null;
  if (!isDemoPreviewRole(role)) return null;
  return DEMO_PREVIEW_IDENTITY_TABLE[tenantId]?.[role]?.id ?? null;
}
