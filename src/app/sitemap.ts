import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getSiteUrl } from "../lib/seo";
import { prisma } from "../lib/prisma";
import { INITIAL_VERIFIED_PRODUCTS } from "../lib/marketplace/catalog";
import { isFeatureEnabled, PILOT_TENANT, resolveTenantWithDbFallback } from "../lib/tenant";
import { extractTrustedHost } from "../lib/marketplace/admin-auth";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let rawHost = "";
  try {
    const h = await headers();
    rawHost = extractTrustedHost(h);
  } catch {
    // static/unit test fallback
  }

  const tenantCtx = rawHost ? await resolveTenantWithDbFallback(rawHost) : null;
  const isCore = Boolean(tenantCtx?.isCore);
  const activeTenant = tenantCtx?.isValid ? tenantCtx.tenant : PILOT_TENANT;
  const baseUrl = getSiteUrl(rawHost || undefined);
  const now = new Date();

  const includeMarketplace = !isCore && isFeatureEnabled(activeTenant, "marketplace");

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/pickup`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...(includeMarketplace
      ? [
          {
            url: `${baseUrl}/marketplace`,
            lastModified: now,
            changeFrequency: "daily" as const,
            priority: 0.9,
          },
        ]
      : []),
    {
      url: `${baseUrl}/bayar`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/lacak`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/tarif`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/daftar`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/pengaduan`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/unduh`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/artikel`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
  ];

  if (!includeMarketplace) {
    return staticEntries;
  }

  let productEntries: MetadataRoute.Sitemap = [];
  try {
    const totalRows = await prisma.shopeeAffiliateProduct.count({
      where: { tenantId: activeTenant.id },
    });
    if (totalRows > 0) {
      const dbProducts = await prisma.shopeeAffiliateProduct.findMany({
        where: { tenantId: activeTenant.id, isActive: true },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 200,
      });
      productEntries = dbProducts.map((p) => ({
        url: `${baseUrl}/marketplace/${p.slug}`,
        lastModified: p.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.8,
      }));
      return [...staticEntries, ...productEntries];
    }
  } catch {
    // fallback if DB is unreachable
  }

  if (activeTenant.id === PILOT_TENANT.id) {
    productEntries = INITIAL_VERIFIED_PRODUCTS.map((p) => ({
      url: `${baseUrl}/marketplace/${p.slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));
  }

  return [...staticEntries, ...productEntries];
}
