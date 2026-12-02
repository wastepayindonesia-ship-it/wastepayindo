import { prisma } from "@/lib/prisma";
import { slugifyTitle } from "./shopee-url";

export interface AffiliateCategoryMeta {
  slug: string;
  label: string;
}

export const AFFILIATE_CATEGORIES: AffiliateCategoryMeta[] = [
  { slug: "tempat_sampah", label: "Tong & Tempat Sampah" },
  { slug: "kantong_sampah", label: "Kantong & Plastik Sampah" },
  { slug: "komposter_biopori", label: "Komposter & Biopori" },
  { slug: "cairan_anti_bau", label: "Bio-Aktivator & Anti Bau" },
  { slug: "safety_alat", label: "Sarung Tangan & Kebersihan" },
];

export const CATEGORY_LABEL_MAP = new Map<string, string>(
  AFFILIATE_CATEGORIES.map((c) => [c.slug, c.label])
);

export interface PublicAffiliateProductDTO {
  id: number;
  kodeBarang: string | null;
  title: string;
  slug: string;
  description: string | null;
  imageUrl: string;
  affiliateUrl: string;
  originalUrl: string | null;
  shopId: string | null;
  itemId: string | null;
  shopName: string | null;
  category: string;
  categoryLabel: string;
  price: number;
  priceMax: number | null;
  rating: number | null;
  salesCount: number | null;
  badge: string | null;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface AffiliateProductDTO extends PublicAffiliateProductDTO {
  commissionRate: string | null;
  clicks: number;
}

export function toPublicAffiliateDto(p: AffiliateProductDTO): PublicAffiliateProductDTO {
  const { commissionRate: _cr, clicks: _cl, ...pub } = p;
  return pub;
}

export const INITIAL_VERIFIED_PRODUCTS: AffiliateProductDTO[] = [
  {
    id: 1,
    kodeBarang: "TS-01",
    title: "Tong Sampah Injak Pedal Dustbin (40 Liter) Anti Kucing & Lalat",
    slug: "tong-sampah-injak-pedal-dustbin-40l",
    description:
      "Tong sampah sistem injak kaki berpenutup rapat kedap bau. Direkomendasikan untuk teras rumah atau dapur agar kucing dan lalat tidak mengacak-acak sampah.",
    imageUrl:
      "https://images.unsplash.com/photo-1611284446314-60a58ac0deb9?auto=format&fit=crop&w=800&q=80",
    affiliateUrl: "https://s.shopee.co.id/907B0Fth3a?exp_info=tt_pV3oZrB2",
    originalUrl: "https://shopee.co.id/opaanlp/1058906924/24956698925",
    shopId: "1058906924",
    itemId: "24956698925",
    shopName: null,
    category: "tempat_sampah",
    categoryLabel: "Tong & Tempat Sampah",
    price: 58000,
    priceMax: null,
    rating: 4.9,
    salesCount: null,
    commissionRate: null,
    badge: "Rekomendasi Utama",
    isFeatured: true,
    isActive: true,
    clicks: 0,
    sortOrder: 1,
    updatedAt: new Date(0).toISOString(),
  },
  {
    id: 2,
    kodeBarang: "TS-02",
    title: "Tempat Sampah Pilah 2 in 1 (40 Liter) Organik & Anorganik",
    slug: "tempat-sampah-pilah-2in1-40l",
    description:
      "Dua ruang terpisah khusus sampah basah (organik) dan kering (anorganik/plastik). Memudahkan pemilahan sampah langsung dari rumah.",
    imageUrl:
      "https://images.unsplash.com/photo-1532996122724-e3c354a0b15b?auto=format&fit=crop&w=800&q=80",
    affiliateUrl: "https://s.shopee.co.id/1gKaGp5tTh",
    originalUrl: null,
    shopId: null,
    itemId: null,
    shopName: null,
    category: "tempat_sampah",
    categoryLabel: "Tong & Tempat Sampah",
    price: 85000,
    priceMax: null,
    rating: 4.9,
    salesCount: null,
    commissionRate: null,
    badge: "Favorit Pilah Sampah",
    isFeatured: true,
    isActive: true,
    clicks: 0,
    sortOrder: 2,
    updatedAt: new Date(0).toISOString(),
  },
];

function mapRowToDto(row: any): AffiliateProductDTO {
  return {
    id: row.id,
    kodeBarang: row.kodeBarang ?? null,
    title: row.title,
    slug: row.slug,
    description: row.description ?? null,
    imageUrl: row.imageUrl,
    affiliateUrl: row.affiliateUrl,
    originalUrl: row.originalUrl ?? null,
    shopId: row.shopId ?? null,
    itemId: row.itemId ?? null,
    shopName: row.shopName ?? null,
    category: row.category,
    categoryLabel: CATEGORY_LABEL_MAP.get(row.category) || row.category,
    price: Number(row.price) || 0,
    priceMax: row.priceMax ?? null,
    rating: row.rating ?? null,
    salesCount: row.salesCount ?? null,
    commissionRate: row.commissionRate ?? null,
    badge: row.badge ?? null,
    isFeatured: Boolean(row.isFeatured),
    isActive: Boolean(row.isActive),
    clicks: Number(row.clicks) || 0,
    sortOrder: Number(row.sortOrder) || 0,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ""),
  };
}

export async function generateUniqueAffiliateSlug(
  tenantId: string,
  title: string,
  excludeId?: number
): Promise<string> {
  const base = slugifyTitle(title, "produk");
  let candidate = base;
  let counter = 1;

  while (true) {
    const existing = await prisma.shopeeAffiliateProduct.findFirst({
      where: { tenantId, slug: candidate },
      select: { id: true },
    });
    if (!existing || (excludeId && existing.id === excludeId)) {
      return candidate;
    }
    counter += 1;
    candidate = `${base}-${counter}`;
  }
}

export async function getPublicAffiliateCatalog(params: {
  tenantId: string;
  isPilot?: boolean;
  category?: string;
  search?: string;
  sort?: "featured" | "price_asc" | "price_desc" | "popular";
}): Promise<{
  products: PublicAffiliateProductDTO[];
  categoryCounts: Record<string, number>;
  totalActive: number;
}> {
  const category = (params.category || "").trim();
  const search = (params.search || "").trim();
  const sort = params.sort || "featured";

  try {
    const totalRows = await prisma.shopeeAffiliateProduct.count({
      where: { tenantId: params.tenantId },
    });

    if (totalRows > 0) {
      const allActive = await prisma.shopeeAffiliateProduct.findMany({
        where: { tenantId: params.tenantId, isActive: true },
        select: { category: true },
      });

      const categoryCounts: Record<string, number> = {};
      for (const row of allActive) {
        categoryCounts[row.category] = (categoryCounts[row.category] || 0) + 1;
      }

      const where: any = {
        tenantId: params.tenantId,
        isActive: true,
        ...(category && category !== "semua" ? { category } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: "insensitive" } },
                { description: { contains: search, mode: "insensitive" } },
                { kodeBarang: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      };

      const orderBy =
        sort === "price_asc"
          ? [{ price: "asc" as const }, { id: "asc" as const }]
          : sort === "price_desc"
          ? [{ price: "desc" as const }, { id: "asc" as const }]
          : sort === "popular"
          ? [{ clicks: "desc" as const }, { salesCount: "desc" as const }, { id: "asc" as const }]
          : [{ isFeatured: "desc" as const }, { sortOrder: "asc" as const }, { id: "desc" as const }];

      const rows = await prisma.shopeeAffiliateProduct.findMany({
        where,
        orderBy,
      });

      return {
        products: rows.map((r) => toPublicAffiliateDto(mapRowToDto(r))),
        categoryCounts,
        totalActive: allActive.length,
      };
    }
  } catch {
    // Fallback if table not migrated yet during local dev/build
  }

  // Fallback only for pilot when DB has 0 rows or is unavailable
  const fallbackBase = params.isPilot ? INITIAL_VERIFIED_PRODUCTS : [];
  const categoryCounts: Record<string, number> = {};
  for (const p of fallbackBase) {
    categoryCounts[p.category] = (categoryCounts[p.category] || 0) + 1;
  }

  let filtered = [...fallbackBase];
  if (category && category !== "semua") {
    filtered = filtered.filter((p) => p.category === category);
  }
  if (search) {
    const q = search.toLowerCase();
    filtered = filtered.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.kodeBarang || "").toLowerCase().includes(q)
    );
  }
  if (sort === "price_asc") filtered.sort((a, b) => a.price - b.price);
  else if (sort === "price_desc") filtered.sort((a, b) => b.price - a.price);

  return {
    products: filtered.map(toPublicAffiliateDto),
    categoryCounts,
    totalActive: fallbackBase.length,
  };
}

export async function getPublicAffiliateProductBySlugOrId(params: {
  tenantId: string;
  isPilot?: boolean;
  slugOrId: string;
}): Promise<{ product: PublicAffiliateProductDTO | null; related: PublicAffiliateProductDTO[] }> {
  const key = params.slugOrId.trim();
  const numericId = /^\d+$/.test(key) ? Number(key) : null;

  try {
    const totalRows = await prisma.shopeeAffiliateProduct.count({
      where: { tenantId: params.tenantId },
    });

    if (totalRows > 0) {
      const found = await prisma.shopeeAffiliateProduct.findFirst({
        where: {
          tenantId: params.tenantId,
          isActive: true,
          OR: [{ slug: key }, ...(numericId ? [{ id: numericId }] : [])],
        },
      });

      if (!found) {
        return { product: null, related: [] };
      }

      const relatedRows = await prisma.shopeeAffiliateProduct.findMany({
        where: {
          tenantId: params.tenantId,
          isActive: true,
          id: { not: found.id },
        },
        orderBy: [{ isFeatured: "desc" }, { clicks: "desc" }, { sortOrder: "asc" }],
        take: 3,
      });

      return {
        product: toPublicAffiliateDto(mapRowToDto(found)),
        related: Array.isArray(relatedRows) ? relatedRows.map((r) => toPublicAffiliateDto(mapRowToDto(r))) : [],
      };
    }
  } catch {
    // Fallback below
  }

  if (!params.isPilot) return { product: null, related: [] };

  const found =
    INITIAL_VERIFIED_PRODUCTS.find(
      (p) => p.slug === key || (numericId !== null && p.id === numericId)
    ) || null;
  const related = found
    ? INITIAL_VERIFIED_PRODUCTS.filter((p) => p.id !== found.id).slice(0, 3)
    : [];
  return {
    product: found ? toPublicAffiliateDto(found) : null,
    related: related.map(toPublicAffiliateDto),
  };
}
