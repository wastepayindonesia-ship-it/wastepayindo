import { TenantConfig, TenantContext } from "./types";
import { getBrandConfig } from "@/lib/brand";
import { configuredAppMode, demoCanonicalOrigin } from "@/lib/demo/config";

/**
 * Fallback objek untuk tenant yang gagal di-resolve (TIDAK pernah memakai PILOT_TENANT sebagai fallback diam-diam).
 */
export const UNRESOLVED_TENANT: TenantConfig = {
  id: "tenant-unresolved",
  slug: "unresolved",
  namaMitra: "Domain Tidak Terdaftar",
  tipe: "mitra_mandiri",
  domains: [],
  primaryDomain: "",
  branding: {
    namaMitra: "Domain Tidak Terdaftar",
    tagline: "Domain tidak terdaftar dalam platform WastePay.",
  },
  dbConfig: {
    isDedicated: false,
  },
  status: "suspend",
  fitur: {
    retribusiSampah: false,
    tabunganSampah: false,
    jemputSampah: false,
    jualOfftaker: false,
    qrisDuitku: false,
    whatsappNotif: false,
  },
};

/**
 * Platform Inti Tunggal WastePay
 * Bertindak sebagai hub terpadu (Control Tower Superadmin + Portal Mitra Terisolasi).
 */
export const CORE_TENANT: TenantConfig = {
  id: "tenant-core-o2w",
  slug: "o2w-core",
  namaMitra: "Bersihin",
  tipe: "core",
  domains: [
    "wastepay.id",
    "www.wastepay.id",
    "bersihinid.vercel.app",
    "bersihin.id",
    "www.bersihin.id",
    "core.bersihin.id",
    "o2whero.com",
    "www.o2whero.com",
    "core.o2whero.com",
  ],
  primaryDomain: "wastepay.id",
  branding: {
    namaMitra: "WastePay",
    tagline: "Platform Operasional & Retribusi Sampah Kota Depok",
    logoUrl: "/images/wastepay-indonesia-logo.svg",
    warnaTema: "#047857",
    kota: "Kota Depok",
    emailKontak: "kontak@wastepayindonesia.com",
    whatsappKontak: "+62 815-3284-3224",
  },
  dbConfig: {
    isDedicated: false, // Core menggunakan database pusat
  },
  status: "aktif",
  fitur: {
    retribusiSampah: true,
    tabunganSampah: true,
    jemputSampah: true,
    jualOfftaker: true,
    qrisDuitku: true,
    whatsappNotif: true,
  },
};

/**
 * Tenant Percontohan Pertama (upsheru.com)
 * Pilot partner untuk pengelola sampah Kota Depok (TPS 3R Heru)
 */
export const PILOT_TENANT: TenantConfig = {
  id: "tenant-pilot-upsheru",
  slug: "upsheru",
  namaMitra: "wastepay.id",
  tipe: "mitra_percontohan",
  domains: [
    "upsheru.com",
    "www.upsheru.com",
    "upsheru.o2whero.com",
  ],
  primaryDomain: "upsheru.com",
  branding: {
    namaMitra: "wastepay.id",
    tagline: "Unit Pengelolaan & Retribusi Kebersihan (TPS 3R)",
    logoUrl: "/images/wastepay-indonesia-logo.svg",
    warnaTema: "#047857", // Accessible Emerald green
    alamat: "Jl. Kandang Ayam, Kalibaru, Kec. Cilodong, Kota Depok, Jawa Barat 16414",
    kota: "Kota Depok",
    emailKontak: process.env.COMPANY_EMAIL || "cv.herozerowaste@gmail.com",
    whatsappKontak: process.env.COMPANY_WHATSAPP || "+62 814-0078-2617",
    nomorPengaduan: process.env.PETUGAS_PENGADUAN_PHONE || "0895385058054",
  },
  waConfig: {
    apiKey: process.env.WA_API_KEY,
    apiUrl: process.env.WA_API_URL,
    adminPhone: process.env.ADMIN_PHONE,
    ownerPhone: process.env.OWNER_PHONE,
    pengaduanPhone: process.env.PETUGAS_PENGADUAN_PHONE,
  },
  dbConfig: {
    connectionString: process.env.DATABASE_URL,
    isDedicated: true, // Upsheru memiliki opsi database mandiri
  },
  status: "aktif",
  fitur: {
    retribusiSampah: true,
    tabunganSampah: true,
    jemputSampah: true,
    jualOfftaker: true,
    qrisDuitku: true,
    whatsappNotif: true,
  },
};

/**
 * Tenant Pengujian Mitra Mandiri (mitra-test.vercel.app)
 */
export const MITRA_TEST_TENANT: TenantConfig = {
  id: "tenant-mitra-test",
  slug: "mitra-test",
  namaMitra: "Mitra Test",
  tipe: "mitra_mandiri",
  domains: [
    "mitra-test.vercel.app",
    "www.mitra-test.vercel.app",
    "mitra-test.o2whero.com",
  ],
  primaryDomain: "mitra-test.vercel.app",
  branding: {
    namaMitra: "Mitra Test",
    tagline: "Unit Pengelolaan & Retribusi Sampah Mandiri",
    logoUrl: "/images/o2w-logo.svg",
    warnaTema: "#0284c7",
    alamat: "Kawasan Uji Coba Mitra Mandiri",
    kota: "Kota Mandiri",
    emailKontak: "kontak@mitra-test.vercel.app",
    whatsappKontak: "+62 812-0000-0000",
  },
  dbConfig: {
    isDedicated: false,
  },
  status: "aktif",
  fitur: {
    retribusiSampah: true,
    tabunganSampah: true,
    jemputSampah: true,
    jualOfftaker: true,
    qrisDuitku: true,
    whatsappNotif: true,
  },
};

/**
 * Tenant Mitra Mandiri PotongLink (potonglink.com)
 */
export const POTONGLINK_TENANT: TenantConfig = {
  id: "tenant-potonglink",
  slug: "potonglink",
  namaMitra: "PotongLink",
  tipe: "mitra_mandiri",
  domains: [
    "potonglink.com",
    "www.potonglink.com",
    "potonglink.o2whero.com",
  ],
  primaryDomain: "potonglink.com",
  branding: {
    namaMitra: "PotongLink",
    tagline: "Unit Pengelolaan & Retribusi Sampah Mandiri",
    logoUrl: "/images/o2w-logo.svg",
    warnaTema: "#0284c7",
    alamat: "Kawasan Layanan Mandiri PotongLink",
    kota: "Indonesia",
    emailKontak: "kontak@potonglink.com",
    whatsappKontak: "+62 812-0000-0000",
  },
  dbConfig: {
    isDedicated: false,
  },
  status: "aktif",
  fitur: {
    retribusiSampah: true,
    tabunganSampah: true,
    jemputSampah: true,
    jualOfftaker: true,
    qrisDuitku: true,
    whatsappNotif: true,
  },
};

/**
 * Baseline tenant statis untuk fail-safe lookup
 */
export const KNOWN_TENANTS: TenantConfig[] = [
  CORE_TENANT,
  PILOT_TENANT,
  MITRA_TEST_TENANT,
  POTONGLINK_TENANT,
];

/**
 * Daftar domain internal, lokal, dan IP VPS yang sah untuk healthcheck & development
 */
export const ALLOWED_INTERNAL_HOSTS = new Set(
  process.env.NODE_ENV === "production"
    ? ["localhost", "127.0.0.1", "0.0.0.0", "capacitor://localhost"]
    : ["localhost", "127.0.0.1", "0.0.0.0", "103.126.117.220", "capacitor://localhost"]
);

export function getEnvCoreHosts(): Set<string> {
  const hosts = new Set<string>();
  const rawList = [process.env.CORE_HOSTS, process.env.NEXT_PUBLIC_CORE_HOSTS]
    .filter(Boolean)
    .join(",");

  for (const item of rawList.split(",")) {
    const clean = normalizeHost(item);
    if (clean) hosts.add(clean);
  }
  return hosts;
}

/**
 * Mengambil daftar hostname eksplisit yang diizinkan melalui env (untuk deployment Vercel / domain baru)
 * tanpa membuka wildcard ke domain sembarang.
 */
export function getEnvConfiguredHosts(): Set<string> {
  const hosts = new Set<string>();
  const rawList = [
    process.env.PRIMARY_TENANT_HOST,
    process.env.NEXT_PUBLIC_PRIMARY_TENANT_HOST,
    process.env.APP_HOSTS,
    process.env.ALLOW_VERCEL_APP_URL === "true" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined,
    process.env.ALLOW_VERCEL_APP_URL === "true" ? process.env.VERCEL_URL : undefined,
  ]
    .filter(Boolean)
    .join(",");

  for (const item of rawList.split(",")) {
    const clean = normalizeHost(item);
    if (clean) hosts.add(clean);
  }
  return hosts;
}

/**
 * Mengembalikan konfigurasi tenant operasional utama untuk deployment white-label
 * berdasarkan NEXT_PUBLIC_BRAND_*, tanpa mengubah PILOT_TENANT untuk upsheru.com.
 */
export function getPrimaryOperationalTenant(): TenantConfig {
  const brand = getBrandConfig();
  if (!brand.isCustomBrand) {
    return PILOT_TENANT;
  }
  const primaryHost =
    normalizeHost(
      process.env.PRIMARY_TENANT_HOST || process.env.NEXT_PUBLIC_PRIMARY_TENANT_HOST
    ) || PILOT_TENANT.primaryDomain;

  return {
    ...PILOT_TENANT,
    namaMitra: brand.name,
    primaryDomain: primaryHost,
    domains: Array.from(new Set([primaryHost, ...PILOT_TENANT.domains])),
    branding: {
      ...PILOT_TENANT.branding,
      namaMitra: brand.name,
      tagline: brand.tagline,
      logoUrl: brand.logoUrl,
      alamat: brand.address,
      kota: brand.city,
      emailKontak: brand.email,
      whatsappKontak: brand.whatsapp,
    },
  };
}

/**
 * Global In-Memory Dynamic Tenant Registry Cache
 */
const globalTenantRegistry = globalThis as unknown as {
  _tenantDomainMap?: Map<string, TenantConfig>;
  _tenantSlugMap?: Map<string, TenantConfig>;
};

if (!globalTenantRegistry._tenantDomainMap) {
  globalTenantRegistry._tenantDomainMap = new Map<string, TenantConfig>();
  globalTenantRegistry._tenantSlugMap = new Map<string, TenantConfig>();

  // Pre-seed in-memory registry dengan KNOWN_TENANTS
  for (const t of KNOWN_TENANTS) {
    globalTenantRegistry._tenantSlugMap.set(t.slug, t);
    for (const d of t.domains) {
      globalTenantRegistry._tenantDomainMap.set(d.toLowerCase(), t);
    }
  }
}

const domainRegistry = globalTenantRegistry._tenantDomainMap!;
const slugRegistry = globalTenantRegistry._tenantSlugMap!;

/**
 * Daftarkan tenant baru ke dalam in-memory cache secara dinamis
 */
export function registerDynamicTenant(tenant: TenantConfig): void {
  slugRegistry.set(tenant.slug, tenant);
  for (const domain of tenant.domains) {
    if (domain) {
      domainRegistry.set(domain.toLowerCase().trim(), tenant);
    }
  }
  if (tenant.primaryDomain) {
    domainRegistry.set(tenant.primaryDomain.toLowerCase().trim(), tenant);
  }
}

/**
 * Hapus tenant dari in-memory cache secara dinamis
 */
export function unregisterDynamicTenant(slugOrDomain: string): void {
  const clean = slugOrDomain.toLowerCase().trim();
  const existingBySlug = slugRegistry.get(clean);
  const target = existingBySlug || domainRegistry.get(clean);

  if (target) {
    slugRegistry.delete(target.slug);
    for (const domain of target.domains) {
      if (domain) {
        domainRegistry.delete(domain.toLowerCase().trim());
      }
    }
    if (target.primaryDomain) {
      domainRegistry.delete(target.primaryDomain.toLowerCase().trim());
    }
  }
}

/**
 * Dapatkan tenant berdasarkan host/domain dari in-memory cache
 */
export function getDynamicTenant(domainOrHost: string): TenantConfig | undefined {
  const clean = normalizeHost(domainOrHost);
  return domainRegistry.get(clean);
}

/**
 * Dapatkan seluruh tenant yang terdaftar di in-memory cache
 */
export function getAllCachedTenants(): TenantConfig[] {
  return Array.from(slugRegistry.values());
}

/**
 * Normalisasi host header secara ketat (validasi trusted proxy & pembersihan port/whitespace)
 */
export function normalizeHost(rawHost?: string | null): string {
  if (!rawHost) return "";
  
  // Jika x-forwarded-host mengandung koma (proxy chain), ambil first hop yang valid
  const firstHop = rawHost.split(",")[0].trim();
  
  return firstHop
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .split(":")[0]
    .replace(/[^a-z0-9.-]/g, ""); // Anti-injection: hanya karakter valid hostname
}

/**
 * Resolve Tenant dari hostname atau request header secara ketat (Strict Matching)
 * Aturan Ketat: Tidak pernah fallback ke Pilot Tenant saat resolusi domain gagal!
 */
export function resolveTenantByHost(rawHost?: string | null): TenantContext {
  const host = normalizeHost(rawHost);

  if (configuredAppMode() === "demo") {
    const demoTenant = getPrimaryOperationalTenant();
    const canonical = demoCanonicalOrigin(process.env);
    if (canonical) {
      const canonicalHost = normalizeHost(new URL(canonical).host);
      if (host === canonicalHost) {
        return {
          tenant: demoTenant,
          isCore: false,
          isPilot: true,
          isValid: true,
          currentHost: host,
          baseUrl: canonical,
        };
      }
      return {
        tenant: UNRESOLVED_TENANT,
        isCore: false,
        isPilot: false,
        isValid: false,
        rejectionReason: "Host demo tidak cocok dengan origin terverifikasi.",
        currentHost: host,
        baseUrl: `https://${host}`,
      };
    }
    if (
      process.env.NODE_ENV !== "production" &&
      process.env.WASTEPAY_DEMO_LOCAL_ONLY === "true" &&
      (!host || ALLOWED_INTERNAL_HOSTS.has(host))
    ) {
      const resolvedHost = host || "localhost";
      return {
        tenant: demoTenant,
        isCore: false,
        isPilot: true,
        isValid: true,
        currentHost: resolvedHost,
        baseUrl: `http://${resolvedHost}:3000`,
      };
    }
  }

  // 1. Cek Core Platform exact domains
  const coreEnvHosts = getEnvCoreHosts();
  const isCoreDomain =
    CORE_TENANT.domains.includes(host) ||
    coreEnvHosts.has(host) ||
    host === "bersihinid.vercel.app" ||
    host === "bersihin.id" ||
    host === "www.bersihin.id" ||
    host === "core.bersihin.id" ||
    host === "o2whero.com" ||
    host === "www.o2whero.com" ||
    host === "core.o2whero.com";

  if (isCoreDomain) {
    const protocol = host.includes("localhost") || host === "127.0.0.1" ? "http" : "https";
    return {
      tenant: CORE_TENANT,
      isCore: true,
      isPilot: false,
      isValid: true,
      currentHost: host,
      baseUrl: `${protocol}://${host || CORE_TENANT.primaryDomain}`,
    };
  }

  // 2. Cek apakah cocok dengan daftar domain di in-memory cache (UPS HERU & Dynamic Tenants)
  if (host && domainRegistry.has(host)) {
    const t = domainRegistry.get(host)!;
    const protocol = host.includes("localhost") || host === "127.0.0.1" ? "http" : "https";

    if (t.status === "suspend") {
      return {
        tenant: t,
        isCore: t.tipe === "core",
        isPilot: t.slug === "upsheru",
        isValid: false,
        isSuspended: true,
        rejectionReason: "Organisasi tenant sedang ditangguhkan (suspend). Hubungi administrator O2W HERO.",
        currentHost: host,
        baseUrl: `${protocol}://${host}`,
      };
    }

    return {
      tenant: t,
      isCore: t.tipe === "core",
      isPilot: t.slug === "upsheru",
      isValid: true,
      currentHost: host,
      baseUrl: `${protocol}://${host}`,
    };
  }

  // 2b. Dukungan subdomain dinamis (*.o2whero.com)
  if (host && host.endsWith(".o2whero.com")) {
    const sub = host.replace(/\.o2whero\.com$/, "").trim();
    if (sub && sub !== "www" && sub !== "core" && slugRegistry.has(sub)) {
      const t = slugRegistry.get(sub)!;
      if (t.status === "suspend") {
        return {
          tenant: t,
          isCore: false,
          isPilot: t.slug === "upsheru",
          isValid: false,
          isSuspended: true,
          rejectionReason: "Organisasi tenant sedang ditangguhkan (suspend).",
          currentHost: host,
          baseUrl: `https://${host}`,
        };
      }
      return {
        tenant: t,
        isCore: false,
        isPilot: t.slug === "upsheru",
        isValid: true,
        currentHost: host,
        baseUrl: `https://${host}`,
      };
    }
  }

  // 3. Akses internal / development / direct VPS IP / Capacitor local bridge
  if (ALLOWED_INTERNAL_HOSTS.has(host) || (!host && process.env.NODE_ENV !== "production")) {
    const primaryTenant = getPrimaryOperationalTenant();
    const protocol = host.includes("localhost") || host === "127.0.0.1" ? "http" : "https";
    const currentHost = host || primaryTenant.primaryDomain;
    return {
      tenant: primaryTenant,
      isCore: false,
      isPilot: true,
      isValid: true,
      currentHost,
      baseUrl: `${protocol}://${currentHost}`,
    };
  }

  // 3b. Host yang didaftarkan eksplisit via env (PRIMARY_TENANT_HOST / APP_HOSTS / ALLOW_VERCEL_APP_URL)
  const envHosts = getEnvConfiguredHosts();
  const isAllowedVercelPreview =
    process.env.ALLOW_VERCEL_PREVIEW === "true" &&
    process.env.VERCEL === "1" &&
    Boolean(host && host.endsWith(".vercel.app"));

  if ((host && envHosts.has(host)) || isAllowedVercelPreview) {
    const isCoreMode = process.env.PRIMARY_TENANT_MODE === "core";
    const tenant = isCoreMode ? CORE_TENANT : getPrimaryOperationalTenant();
    return {
      tenant,
      isCore: isCoreMode,
      isPilot: !isCoreMode,
      isValid: true,
      currentHost: host,
      baseUrl: `https://${host}`,
    };
  }

  // 4. Domain asing / liar tidak dikenal (TOLAK - Menutup celah keamanan)
  // Menjamin Aturan #5: Never assign a default tenant when tenant resolution fails.
  return {
    tenant: UNRESOLVED_TENANT,
    isCore: false,
    isPilot: false,
    isValid: false,
    rejectionReason: "Domain tidak terdaftar dalam jaringan resmi platform O2W HERO / WastePay.",
    currentHost: host,
    baseUrl: `https://${host}`,
  };
}
