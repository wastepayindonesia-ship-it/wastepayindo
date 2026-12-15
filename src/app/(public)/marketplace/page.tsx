import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { resolvePublicMarketplaceTenant } from "@/lib/marketplace/admin-auth";
import { getSiteUrl } from "@/lib/seo";
import { getBrandConfig } from "@/lib/brand";
import { getPublicAffiliateCatalog } from "@/lib/marketplace/catalog";
import MarketplaceCatalogClient from "@/components/marketplace/MarketplaceCatalogClient";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const defaultBrand = getBrandConfig();
  let host = "";
  let brandName = defaultBrand.name;
  try {
    const h = await headers();
    host = h.get("x-forwarded-host") || h.get("host") || "";
    const resolved = await resolvePublicMarketplaceTenant(h);
    if (resolved.ok) {
      brandName =
        resolved.tenantCtx.tenant.branding?.namaMitra ||
        resolved.tenantCtx.tenant.namaMitra ||
        defaultBrand.name;
    }
  } catch {
    // static fallback
  }

  const baseUrl = getSiteUrl(host || undefined);
  const canonicalUrl = `${baseUrl}/marketplace`;
  const title = `Katalog Perlengkapan Kebersihan & Pilah Sampah | ${brandName}`;
  const description = `Rekomendasi tong sampah, kantong biodegradable, dan alat kebersihan rumah tangga pilihan ${brandName} lewat Shopee Affiliate.`;

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: "website",
      images: [{ url: `${baseUrl}/opengraph-image` }],
    },
  };
}

export default async function MarketplacePage() {
  const h = await headers();
  const resolved = await resolvePublicMarketplaceTenant(h);
  if (!resolved.ok) {
    notFound();
  }

  const { tenantCtx } = resolved;
  const brandName = tenantCtx.tenant.branding?.namaMitra || tenantCtx.tenant.namaMitra || "WastePay.id";

  const catalog = await getPublicAffiliateCatalog({
    tenantId: tenantCtx.tenant.id,
    isPilot: tenantCtx.isPilot,
  });

  return (
    <MarketplaceCatalogClient
      initialProducts={catalog.products}
      categoryCounts={catalog.categoryCounts}
      totalActive={catalog.totalActive}
      brandName={brandName}
    />
  );
}
