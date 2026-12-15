import { z } from "zod";

export type TenantDbType = "dedicated_db" | "shared_db" | "central_db";

export interface TenantListItem {
  id: string;
  slug: string;
  namaMitra: string;
  tipe: string;
  primaryDomain: string;
  domains: string[];
  status: string;
  dbType: TenantDbType;
  isBuiltin: boolean;
  alamat?: string | null;
  kota?: string | null;
  kecamatanUtama?: string | null;
  paketLangganan?: string | null;
}

export interface TenantStatusMeta {
  code: string;
  label: string;
  dotClass: string;
  textClass: string;
}

export const TENANT_TIPE_LABELS: Record<string, string> = {
  core: "Core Hub",
  mitra_percontohan: "Mitra Percontohan",
  mitra_mandiri: "Mitra Mandiri",
  tps3r: "TPS 3R",
  bank_sampah: "Bank Sampah",
  pengepul: "Pengepul",
  swasta: "Swasta",
  dlh: "DLH",
};

const TENANT_STATUS_META: Record<string, Omit<TenantStatusMeta, "code">> = {
  aktif: {
    label: "aktif",
    dotClass: "bg-emerald-500 animate-pulse",
    textClass: "text-emerald-700 dark:text-emerald-400",
  },
  suspend: {
    label: "suspend",
    dotClass: "bg-rose-500",
    textClass: "text-rose-700 dark:text-rose-400",
  },
  nonaktif: {
    label: "nonaktif",
    dotClass: "bg-slate-400",
    textClass: "text-slate-600 dark:text-slate-400",
  },
  masa_percobaan: {
    label: "masa percobaan",
    dotClass: "bg-sky-500",
    textClass: "text-sky-700 dark:text-sky-400",
  },
  maintenance: {
    label: "maintenance",
    dotClass: "bg-amber-500",
    textClass: "text-amber-700 dark:text-amber-400",
  },
};

export const TenantListItemSchema = z.object({
  id: z.string().trim().min(1),
  slug: z.string().trim().min(1),
  namaMitra: z.string().trim().min(1),
  tipe: z.string().trim().min(1),
  primaryDomain: z.string(),
  domains: z.array(z.string()),
  status: z.string().trim().min(1),
  dbType: z.enum(["dedicated_db", "shared_db", "central_db"]),
  isBuiltin: z.boolean(),
  alamat: z.string().nullable().optional(),
  kota: z.string().nullable().optional(),
  kecamatanUtama: z.string().nullable().optional(),
  paketLangganan: z.string().nullable().optional(),
});

/**
 * Normalizes a non-empty string field or returns fallback when null/undefined/blank.
 */
export function normalizeTextField(value: unknown, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * Normalizes a single tenant record from DB, built-in registry, or API response
 * so required string/array properties conform strictly to TenantListItem.
 * Returns null if minimum structural identity (`id` and `slug`) is missing.
 */
export function normalizeTenantItem(raw: unknown): TenantListItem | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;

  const id = normalizeTextField(rec.id);
  const slug = normalizeTextField(rec.slug);
  if (!id || !slug) return null;

  const rawDomains = Array.isArray(rec.domains) ? rec.domains : [];
  const domains = rawDomains
    .map((d) => {
      if (typeof d === "string") return d.trim();
      if (d && typeof d === "object" && typeof (d as Record<string, unknown>).domain === "string") {
        return String((d as Record<string, unknown>).domain).trim();
      }
      return "";
    })
    .filter((d) => d.length > 0);

  const primaryDomain =
    normalizeTextField(rec.primaryDomain) ||
    normalizeTextField(rec.customDomain) ||
    normalizeTextField(rec.subdomain) ||
    domains[0] ||
    `${slug}.wastepay.id`;

  const rawTipe = normalizeTextField(rec.tipe) || normalizeTextField(rec.tipePengelola);
  const tipe = rawTipe || (slug === "o2w-core" ? "core" : slug === "upsheru" ? "mitra_percontohan" : "tps3r");

  const dbType: TenantDbType =
    rec.dbType === "dedicated_db" || rec.dbType === "central_db" || rec.dbType === "shared_db"
      ? rec.dbType
      : rec.dbConnectionString
      ? "dedicated_db"
      : rec.isBuiltin
      ? "central_db"
      : "shared_db";

  const status = normalizeTextField(rec.status, "aktif").toLowerCase();
  const namaMitra = normalizeTextField(rec.namaMitra, slug);

  const candidate: TenantListItem = {
    id,
    slug,
    namaMitra,
    tipe,
    primaryDomain,
    domains,
    status,
    dbType,
    isBuiltin: Boolean(rec.isBuiltin),
    alamat: typeof rec.alamat === "string" && rec.alamat.trim() ? rec.alamat.trim() : null,
    kota: typeof rec.kota === "string" && rec.kota.trim() ? rec.kota.trim() : null,
    kecamatanUtama:
      typeof rec.kecamatanUtama === "string" && rec.kecamatanUtama.trim()
        ? rec.kecamatanUtama.trim()
        : null,
    paketLangganan:
      typeof rec.paketLangganan === "string" && rec.paketLangganan.trim()
        ? rec.paketLangganan.trim()
        : null,
  };

  const parsed = TenantListItemSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/**
 * Validates the GET /api/core/tenants response envelope without fabricating fallback records.
 */
export function parseTenantListApiResponse(
  payload: unknown
): { ok: true; tenants: TenantListItem[]; skippedCount: number } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Format respons daftar mitra tidak valid." };
  }
  const obj = payload as Record<string, unknown>;
  if (obj.success !== true || !Array.isArray(obj.tenants)) {
    const serverMsg = typeof obj.error === "string" && obj.error.trim() ? obj.error.trim() : null;
    return { ok: false, error: serverMsg || "Data daftar mitra gagal dimuat dari server." };
  }

  const tenants: TenantListItem[] = [];
  let skippedCount = 0;
  for (const item of obj.tenants) {
    const normalized = normalizeTenantItem(item);
    if (normalized) {
      tenants.push(normalized);
    } else {
      skippedCount += 1;
    }
  }

  return { ok: true, tenants, skippedCount };
}

/**
 * Formats tenant management type safely without assuming a non-null string.
 */
export function formatTenantTypeLabel(tipe: unknown): string {
  const clean = normalizeTextField(tipe);
  if (!clean) return "Pengelola";
  const key = clean.toLowerCase();
  if (TENANT_TIPE_LABELS[key]) return TENANT_TIPE_LABELS[key];
  return clean.replace(/[_-]+/g, " ");
}

/**
 * Returns safe display metadata for tenant lifecycle status.
 */
export function getTenantStatusMeta(status: unknown): TenantStatusMeta {
  const code = normalizeTextField(status, "nonaktif").toLowerCase();
  const meta = TENANT_STATUS_META[code];
  if (meta) return { code, ...meta };
  return {
    code,
    label: code.replace(/[_-]+/g, " "),
    dotClass: "bg-slate-400",
    textClass: "text-slate-600 dark:text-slate-400",
  };
}

/**
 * Returns 1-2 uppercase initials for a partner avatar badge safely.
 */
export function getTenantInitials(namaMitra: unknown): string {
  const clean = normalizeTextField(namaMitra);
  if (!clean) return "MT";
  return clean.substring(0, 2).toUpperCase();
}

/**
 * Formats a snake_case category or identifier safely for display.
 */
export function formatUnderscoreLabel(value: unknown, fallback = "-"): string {
  const clean = normalizeTextField(value);
  if (!clean) return fallback;
  return clean.replace(/_/g, " ");
}

/**
 * Sanitizes client/network error messages so internal stack traces or JS TypeErrors are not shown raw.
 */
export function toSafeUserErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "string" && error.trim()) {
    const msg = error.trim();
    if (/TypeError|ReferenceError|SyntaxError|Prisma|SQL|ECONNREFUSED|stack/i.test(msg)) {
      return fallback;
    }
    return msg;
  }
  if (error instanceof Error && error.message.trim()) {
    if (error.name === "TypeError" || error.name === "SyntaxError" || /Prisma|SQL|Cannot read properties/i.test(error.message)) {
      return fallback;
    }
    return error.message.trim();
  }
  return fallback;
}
