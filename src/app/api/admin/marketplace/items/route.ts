import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requireMarketplaceAdmin } from "@/lib/marketplace/admin-auth";
import {
  AFFILIATE_CATEGORIES,
  generateUniqueAffiliateSlug,
} from "@/lib/marketplace/catalog";
import {
  resolveShopeeLinkSafely,
  validateSafeImageUrl,
  validateShopeeUrl,
} from "@/lib/marketplace/shopee-url";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireMarketplaceAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const items = await prisma.shopeeAffiliateProduct.findMany({
      where: { tenantId: auth.tenantId },
      orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { id: "desc" }],
    });
    return NextResponse.json({
      ok: true,
      data: items,
      categories: AFFILIATE_CATEGORIES,
    });
  } catch (err) {
    console.error("[GET /api/admin/marketplace/items] Error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat daftar produk" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireMarketplaceAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Payload tidak valid" }, { status: 400 });
    }

    const title = String(body.title || "").trim();
    const rawAffiliateUrl = String(body.affiliateUrl || "").trim();
    const rawImageUrl = String(body.imageUrl || "").trim();

    if (!title) {
      return NextResponse.json({ ok: false, error: "Judul produk wajib diisi" }, { status: 400 });
    }

    const linkCheck = validateShopeeUrl(rawAffiliateUrl);
    if (!linkCheck.valid || !linkCheck.normalizedUrl) {
      return NextResponse.json(
        { ok: false, error: linkCheck.error || "URL Shopee Affiliate tidak valid" },
        { status: 400 }
      );
    }

    const safeImage = validateSafeImageUrl(rawImageUrl);
    if (!safeImage) {
      return NextResponse.json(
        { ok: false, error: "URL foto produk wajib diisi dari domain Shopee/CDN terpercaya atau hasil upload" },
        { status: 400 }
      );
    }

    const resolved = await resolveShopeeLinkSafely(linkCheck.normalizedUrl);
    if (!resolved.valid) {
      return NextResponse.json(
        { ok: false, error: resolved.error || "Tujuan shortlink Shopee tidak valid" },
        { status: 400 }
      );
    }

    let safeOriginalUrl: string | null = resolved.resolvedUrl || null;
    if (body.originalUrl) {
      const origCheck = validateShopeeUrl(String(body.originalUrl));
      if (!origCheck.valid || !origCheck.normalizedUrl) {
        return NextResponse.json(
          { ok: false, error: origCheck.error || "originalUrl Shopee tidak valid" },
          { status: 400 }
        );
      }
      safeOriginalUrl = origCheck.normalizedUrl;
    }

    const shopId = body.shopId ? String(body.shopId).trim().slice(0, 30) : resolved.shopId;
    const itemId = body.itemId ? String(body.itemId).trim().slice(0, 30) : resolved.itemId;
    const kodeBarang = body.kodeBarang ? String(body.kodeBarang).trim().slice(0, 30) : null;

    // Duplicate guard per tenant
    const dupOr: any[] = [{ affiliateUrl: linkCheck.normalizedUrl }];
    if (itemId) dupOr.push({ itemId });
    if (kodeBarang) dupOr.push({ kodeBarang });
    const duplicate = await prisma.shopeeAffiliateProduct.findFirst({
      where: { tenantId: auth.tenantId, OR: dupOr },
      select: { id: true, title: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { ok: false, error: `Produk duplikat terdeteksi (${duplicate.title})` },
        { status: 409 }
      );
    }

    const slug = await generateUniqueAffiliateSlug(auth.tenantId, title);
    const category = AFFILIATE_CATEGORIES.some((c) => c.slug === body.category)
      ? String(body.category)
      : "tempat_sampah";

    const created = await prisma.shopeeAffiliateProduct.create({
      data: {
        tenantId: auth.tenantId,
        kodeBarang,
        title: title.slice(0, 180),
        slug,
        description: body.description ? String(body.description).trim().slice(0, 2000) : null,
        imageUrl: safeImage,
        affiliateUrl: linkCheck.normalizedUrl,
        originalUrl: safeOriginalUrl,
        shopId: shopId || null,
        itemId: itemId || null,
        shopName: body.shopName ? String(body.shopName).trim().slice(0, 120) : null,
        category,
        price: Math.max(0, Number(body.price) || 0),
        priceMax: body.priceMax ? Math.max(0, Number(body.priceMax) || 0) : null,
        rating: body.rating !== undefined && body.rating !== null ? Number(body.rating) || null : null,
        salesCount: body.salesCount !== undefined && body.salesCount !== null ? Math.max(0, Math.round(Number(body.salesCount) || 0)) : null,
        commissionRate: body.commissionRate ? String(body.commissionRate).trim().slice(0, 30) : null,
        badge: body.badge ? String(body.badge).trim().slice(0, 40) : null,
        isFeatured: Boolean(body.isFeatured),
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
        sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0,
      },
    });

    logAudit("create", "ShopeeAffiliateProduct", created.id, null, {
      title: created.title,
      kodeBarang: created.kodeBarang,
      admin: auth.user.email,
    }).catch(() => {});

    return NextResponse.json({ ok: true, data: created }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/admin/marketplace/items] Error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menambahkan produk affiliate" }, { status: 500 });
  }
}
