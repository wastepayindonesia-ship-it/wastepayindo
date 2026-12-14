/**
 * Validasi, Parsing & Resolusi Shortlink Shopee Affiliate secara aman (Anti-SSRF & Anti-Open-Redirect).
 */

export const ALLOWED_SHOPEE_HOSTS = new Set<string>([
  "shopee.co.id",
  "www.shopee.co.id",
  "s.shopee.co.id",
  "shp.ee",
  "id.shp.ee",
  "shopee.com",
  "www.shopee.com",
]);

const SHORTLINK_HOSTS = new Set<string>(["s.shopee.co.id", "shp.ee", "id.shp.ee"]);

const ALLOWED_IMAGE_EXACT_HOSTS = new Set<string>([
  "images.unsplash.com",
  "down-id.img.susercontent.com",
  "cf.shopee.co.id",
  "upsheru.com",
  "www.upsheru.com",
]);

const ALLOWED_IMAGE_HOST_SUFFIXES = [
  ".susercontent.com",
  ".shopee.co.id",
  ".unsplash.com",
  ".supabase.co",
  ".upsheru.com",
];

export interface ParsedShopeeLink {
  valid: boolean;
  error?: string;
  normalizedUrl?: string;
  resolvedUrl?: string;
  isShortlink?: boolean;
  isSearchUrl?: boolean;
  shopId?: string | null;
  itemId?: string | null;
  suggestedTitle?: string | null;
}

export function isAllowedShopeeHostname(hostname: string): boolean {
  return ALLOWED_SHOPEE_HOSTS.has(hostname.toLowerCase());
}

export function slugifyTitle(text: string, fallback = "produk"): string {
  const slug = String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
  return slug || fallback;
}

export function extractShopAndItemFromUrl(rawUrl: string): {
  shopId: string | null;
  itemId: string | null;
  suggestedTitle: string | null;
  isSearchUrl: boolean;
} {
  try {
    const parsed = new URL(rawUrl);
    const pathname = parsed.pathname || "";
    const isSearchUrl = pathname.toLowerCase().startsWith("/search");

    // Pattern 1: /Nama-Produk-i.<shopId>.<itemId>
    const slugMatch = pathname.match(/^\/(.+?)-i\.(\d{4,20})\.(\d{4,20})(?:\/|$)/i);
    if (slugMatch) {
      let rawTitle = slugMatch[1];
      try {
        rawTitle = decodeURIComponent(slugMatch[1]);
      } catch {
        // Pertahankan slug mentah jika mengandung persen malformed
      }
      const cleanTitle = rawTitle.replace(/-/g, " ").trim();
      return {
        shopId: slugMatch[2],
        itemId: slugMatch[3],
        suggestedTitle: cleanTitle || null,
        isSearchUrl,
      };
    }

    // Pattern 2: /product/<shopId>/<itemId> atau /opaanlp/<shopId>/<itemId>
    const pathIdMatch = pathname.match(/\/(?:product|opaanlp)\/(\d{4,20})\/(\d{4,20})(?:\/|$)/i);
    if (pathIdMatch) {
      return {
        shopId: pathIdMatch[1],
        itemId: pathIdMatch[2],
        suggestedTitle: null,
        isSearchUrl,
      };
    }

    // Pattern 3: query ?shopid=...&itemid=...
    const qShop = parsed.searchParams.get("shopid") || parsed.searchParams.get("shopId");
    const qItem = parsed.searchParams.get("itemid") || parsed.searchParams.get("itemId");
    if (qItem && /^\d{4,20}$/.test(qItem)) {
      return {
        shopId: qShop && /^\d{4,20}$/.test(qShop) ? qShop : null,
        itemId: qItem,
        suggestedTitle: null,
        isSearchUrl,
      };
    }

    return { shopId: null, itemId: null, suggestedTitle: null, isSearchUrl };
  } catch {
    return { shopId: null, itemId: null, suggestedTitle: null, isSearchUrl: false };
  }
}

export function validateShopeeUrl(rawUrl: string): ParsedShopeeLink {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return { valid: false, error: "URL Shopee wajib diisi." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Format URL tidak valid." };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, error: "URL Shopee wajib menggunakan HTTPS." };
  }

  const host = parsed.hostname.toLowerCase();
  if (!isAllowedShopeeHostname(host)) {
    return {
      valid: false,
      error: "Domain URL harus berasal dari Shopee resmi (shopee.co.id, s.shopee.co.id, shp.ee).",
    };
  }

  const extracted = extractShopAndItemFromUrl(parsed.toString());
  if (extracted.isSearchUrl) {
    return {
      valid: false,
      isSearchUrl: true,
      error: "Link pencarian Shopee (/search) tidak diperbolehkan. Gunakan link produk atau shortlink affiliate spesifik.",
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    isShortlink: SHORTLINK_HOSTS.has(host),
    isSearchUrl: false,
    shopId: extracted.shopId,
    itemId: extracted.itemId,
    suggestedTitle: extracted.suggestedTitle,
  };
}

/**
 * Mengikuti redirect shortlink Shopee secara aman (header Location saja, maksimal 5 hop,
 * setiap hop diverifikasi terhadap whitelist domain Shopee untuk mencegah SSRF).
 */
export async function resolveShopeeLinkSafely(rawUrl: string): Promise<ParsedShopeeLink> {
  const initial = validateShopeeUrl(rawUrl);
  if (!initial.valid || !initial.normalizedUrl) {
    return initial;
  }

  if (!initial.isShortlink) {
    return { ...initial, resolvedUrl: initial.normalizedUrl };
  }

  let currentUrl = initial.normalizedUrl;
  for (let hop = 0; hop < 5; hop++) {
    try {
      const res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; WastePayCatalogBot/1.0)",
        },
        signal: AbortSignal.timeout(5000),
      });

      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!location) break;

      const nextUrl = new URL(location, currentUrl);
      if (nextUrl.protocol !== "https:" || !isAllowedShopeeHostname(nextUrl.hostname)) {
        return {
          valid: false,
          resolvedUrl: nextUrl.toString(),
          isShortlink: initial.isShortlink,
          error: "Shortlink mengarah ke domain di luar Shopee resmi.",
        };
      }

      currentUrl = nextUrl.toString();
      const extracted = extractShopAndItemFromUrl(currentUrl);
      if (extracted.isSearchUrl) {
        return {
          valid: false,
          isShortlink: initial.isShortlink,
          isSearchUrl: true,
          resolvedUrl: currentUrl,
          error: "Shortlink mengarah ke halaman pencarian Shopee (/search), bukan produk spesifik.",
        };
      }
      if (extracted.itemId) {
        return {
          ...initial,
          resolvedUrl: currentUrl,
          shopId: extracted.shopId || initial.shopId,
          itemId: extracted.itemId,
          suggestedTitle: extracted.suggestedTitle || initial.suggestedTitle,
        };
      }
    } catch {
      break;
    }
  }

  const finalExtracted = extractShopAndItemFromUrl(currentUrl);
  if (finalExtracted.isSearchUrl) {
    return {
      valid: false,
      isShortlink: initial.isShortlink,
      isSearchUrl: true,
      resolvedUrl: currentUrl,
      error: "Shortlink mengarah ke halaman pencarian Shopee (/search), bukan produk spesifik.",
    };
  }
  return {
    ...initial,
    resolvedUrl: currentUrl,
    shopId: finalExtracted.shopId || initial.shopId,
    itemId: finalExtracted.itemId || initial.itemId,
    suggestedTitle: finalExtracted.suggestedTitle || initial.suggestedTitle,
  };
}

export function validateSafeImageUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || /[\r\n\t\0\\]/.test(trimmed)) return null;

  if (trimmed.startsWith("/uploads/") || trimmed.startsWith("/images/")) {
    if (trimmed.includes("..") || trimmed.includes("//")) return null;
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (
      ALLOWED_IMAGE_EXACT_HOSTS.has(host) ||
      ALLOWED_IMAGE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
