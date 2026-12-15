import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { resolvePublicMarketplaceTenant } from "@/lib/marketplace/admin-auth";
import { getSiteUrl } from "@/lib/seo";
import { getPublicAffiliateProductBySlugOrId } from "@/lib/marketplace/catalog";
import ProductDetailClient from "@/components/marketplace/ProductDetailClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "";
  const resolved = await resolvePublicMarketplaceTenant(h);
  const baseUrl = getSiteUrl(host || undefined);

  if (!resolved.ok) {
    return { title: "Produk Tidak Ditemukan" };
  }

  const { tenantCtx } = resolved;
  const brandName = tenantCtx.tenant.branding?.namaMitra || tenantCtx.tenant.namaMitra || "WastePay.id";

  const { product } = await getPublicAffiliateProductBySlugOrId({
    tenantId: tenantCtx.tenant.id,
    isPilot: tenantCtx.isPilot,
    slugOrId: slug,
  });

  if (!product) {
    return { title: `Produk Tidak Ditemukan | ${brandName}` };
  }

  const canonicalUrl = `${baseUrl}/marketplace/${product.slug}`;
  const ogImage = product.imageUrl.startsWith("http")
    ? product.imageUrl
    : `${baseUrl}${product.imageUrl}`;

  return {
    title: `${product.title} | ${brandName}`,
    description:
      product.description?.slice(0, 155) ||
      `Rekomendasi ${product.title} pilihan ${brandName} di Shopee Affiliate.`,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title: product.title,
      description: product.description || undefined,
      url: canonicalUrl,
      type: "website",
      images: [{ url: ogImage }],
    },
  };
}

export default async function MarketplaceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const h = await headers();
  const resolved = await resolvePublicMarketplaceTenant(h);
  if (!resolved.ok) {
    notFound();
  }

  const { tenantCtx } = resolved;
  const brandName = tenantCtx.tenant.branding?.namaMitra || tenantCtx.tenant.namaMitra || "WastePay.id";
  const rawWa = tenantCtx.tenant.branding?.whatsappKontak || "6281400782617";
  const whatsappDigits = rawWa.replace(/\D/g, "").replace(/^0/, "62") || "6281400782617";

  const { product, related } = await getPublicAffiliateProductBySlugOrId({
    tenantId: tenantCtx.tenant.id,
    isPilot: tenantCtx.isPilot,
    slugOrId: slug,
  });

  if (!product) {
    notFound();
  }

  return (
    <ProductDetailClient
      product={product}
      relatedProducts={related}
      brandName={brandName}
      whatsappDigits={whatsappDigits}
    />
  );
}
