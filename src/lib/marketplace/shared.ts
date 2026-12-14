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
