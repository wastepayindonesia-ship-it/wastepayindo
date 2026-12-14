/**
 * Definisi Type & Interface untuk Sistem Multi-Tenant O2W Hero Core & Mitra Pengelola Sampah
 */

export interface TenantBranding {
  namaMitra: string;
  tagline: string;
  logoUrl?: string;
  warnaTema?: string;
  alamat?: string;
  kota?: string;
  emailKontak?: string;
  whatsappKontak?: string;
  nomorPengaduan?: string;
}

export interface TenantWaConfig {
  apiKey?: string;
  apiUrl?: string;
  adminPhone?: string;
  ownerPhone?: string;
  pengaduanPhone?: string;
}

export interface TenantDbConfig {
  connectionString?: string;
  schemaName?: string;
  isDedicated: boolean;
}

export interface TenantConfig {
  id: string;
  slug: string; // e.g. "upsheru", "o2w-core"
  namaMitra: string;
  tipe: "core" | "mitra_percontohan" | "mitra_mandiri";
  domains: string[]; // e.g. ["upsheru.com", "www.upsheru.com", "upsheru.o2whero.com"]
  primaryDomain: string;
  branding: TenantBranding;
  waConfig?: TenantWaConfig;
  dbConfig: TenantDbConfig;
  status: "aktif" | "suspend" | "maintenance";
  fiturAktif?: string | string[] | null;
  fitur: {
    retribusiSampah: boolean;
    tabunganSampah: boolean;
    jemputSampah: boolean;
    jualOfftaker: boolean;
    qrisDuitku: boolean;
    whatsappNotif: boolean;
  };
}

export interface TenantContext {
  tenant: TenantConfig;
  isCore: boolean;
  isPilot: boolean;
  isValid: boolean;
  isSuspended?: boolean;
  rejectionReason?: string;
  currentHost: string;
  baseUrl: string;
}

export interface TenantMembershipInfo {
  id: number;
  userId: number;
  tenantId: string;
  role: string;
  aktif: boolean;
  /** Estate yang dibatasi untuk membership ini; NULL = tidak dibatasi estate. */
  estateId?: number | null;
}

/**
 * Cakupan estate (perumahan) untuk request ini (SEC-06).
 *
 *  - `tenant_all`  — peran boleh mengelola seluruh estate milik tenant.
 *  - `single_estate` — peran dibatasi ke satu estate (`estateId` wajib ada).
 *  - `deny`        — peran tidak boleh mengakses data estate sama sekali.
 *
 * `estateId` NULL tidak boleh diartikan sebagai "semua estate"; maknanya harus
 * eksplisit lewat `estateScope`.
 */
export type EstateScope = "tenant_all" | "single_estate" | "deny";

export interface TenantRequestContext {
  tenantId: string;
  tenantSlug: string;
  tenant: TenantConfig;
  isCore: boolean;
  isPilot: boolean;
  isDedicatedDb: boolean;
  user: {
    id: number;
    email: string;
    nama: string;
    role: string;
    tenantId?: string | null;
    customerId?: number | null;
  };
  /** Role efektif (dari membership), bukan role global sesi. */
  role: string;
  /** Cakupan estate efektif untuk request ini. */
  estateScope: EstateScope;
  /** Estate yang diizinkan bila `estateScope === "single_estate"`. */
  estateId: number | null;
}
