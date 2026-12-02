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

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireMarketplaceAdmin(request);
  if (!auth.ok) return auth.response;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ ok: false, error: "ID produk tidak valid" }, { status: 400 });
  }

  try {
    const existing = await prisma.shopeeAffiliateProduct.findFirst({
      where: { id, tenantId: auth.tenantId },
    });
    if (!existing) {
      return NextResponse.json({ ok: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Payload tidak valid" }, { status: 400 });
    }

    const nextTitle = body.title !== undefined ? String(body.title).trim() : existing.title;
    if (!nextTitle) {
      return NextResponse.json({ ok: false, error: "Judul produk tidak boleh kosong" }, { status: 400 });
    }

    let nextAffiliateUrl = existing.affiliateUrl;
    let resolvedShopId = existing.shopId;
    let resolvedItemId = existing.itemId;
    let resolvedOriginalUrl = existing.originalUrl;

    if (body.affiliateUrl !== undefined && String(body.affiliateUrl).trim() !== existing.affiliateUrl) {
      const linkCheck = validateShopeeUrl(String(body.affiliateUrl));
      if (!linkCheck.valid || !linkCheck.normalizedUrl) {
        return NextResponse.json(
          { ok: false, error: linkCheck.error || "URL Shopee Affiliate tidak valid" },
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
      nextAffiliateUrl = linkCheck.normalizedUrl;
      resolvedShopId = resolved.shopId ?? resolvedShopId;
      resolvedItemId = resolved.itemId ?? resolvedItemId;
      resolvedOriginalUrl = resolved.resolvedUrl ?? resolvedOriginalUrl;
    }

    if (body.originalUrl !== undefined) {
      const trimmedOrig = String(body.originalUrl || "").trim();
      if (!trimmedOrig) {
        resolvedOriginalUrl = null;
      } else {
        const origCheck = validateShopeeUrl(trimmedOrig);
        if (!origCheck.valid || !origCheck.normalizedUrl) {
          return NextResponse.json(
            { ok: false, error: origCheck.error || "originalUrl Shopee tidak valid" },
            { status: 400 }
          );
        }
        resolvedOriginalUrl = origCheck.normalizedUrl;
      }
    }

    if (body.shopId !== undefined) {
      resolvedShopId = String(body.shopId || "").trim().slice(0, 30) || null;
    }
    if (body.itemId !== undefined) {
      resolvedItemId = String(body.itemId || "").trim().slice(0, 30) || null;
    }

    let nextImageUrl = existing.imageUrl;
    if (body.imageUrl !== undefined) {
      const safeImage = validateSafeImageUrl(String(body.imageUrl));
      if (!safeImage) {
        return NextResponse.json({ ok: false, error: "URL gambar tidak diizinkan" }, { status: 400 });
      }
      nextImageUrl = safeImage;
    }

    const nextKodeBarang =
      body.kodeBarang !== undefined
        ? String(body.kodeBarang || "").trim().slice(0, 30) || null
        : existing.kodeBarang;

    // Duplicate guard per tenant (exclude current id)
    const dupOr: any[] = [{ affiliateUrl: nextAffiliateUrl }];
    if (resolvedItemId) dupOr.push({ itemId: resolvedItemId });
    if (nextKodeBarang) dupOr.push({ kodeBarang: nextKodeBarang });
    const duplicate = await prisma.shopeeAffiliateProduct.findFirst({
      where: {
        tenantId: auth.tenantId,
        id: { not: id },
        OR: dupOr,
      },
      select: { id: true, title: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { ok: false, error: `Produk duplikat terdeteksi (${duplicate.title})` },
        { status: 409 }
      );
    }

    const nextSlug =
      nextTitle !== existing.title
        ? await generateUniqueAffiliateSlug(auth.tenantId, nextTitle, id)
        : existing.slug;

    const nextCategory =
      body.category !== undefined && AFFILIATE_CATEGORIES.some((c) => c.slug === body.category)
        ? String(body.category)
        : existing.category;

    const updateCount = await prisma.shopeeAffiliateProduct.updateMany({
      where: { id, tenantId: auth.tenantId },
      data: {
        title: nextTitle.slice(0, 180),
        slug: nextSlug,
        kodeBarang: nextKodeBarang,
        description: body.description !== undefined ? (String(body.description || "").trim().slice(0, 2000) || null) : existing.description,
        imageUrl: nextImageUrl,
        affiliateUrl: nextAffiliateUrl,
        originalUrl: resolvedOriginalUrl,
        shopId: resolvedShopId,
        itemId: resolvedItemId,
        shopName: body.shopName !== undefined ? (String(body.shopName || "").trim().slice(0, 120) || null) : existing.shopName,
        commissionRate: body.commissionRate !== undefined ? (String(body.commissionRate || "").trim().slice(0, 30) || null) : existing.commissionRate,
        category: nextCategory,
        price: body.price !== undefined ? Math.max(0, Number(body.price) || 0) : existing.price,
        priceMax: body.priceMax !== undefined ? (body.priceMax ? Math.max(0, Number(body.priceMax) || 0) : null) : existing.priceMax,
        rating: body.rating !== undefined ? (body.rating ? Number(body.rating) || null : null) : existing.rating,
        salesCount: body.salesCount !== undefined ? (body.salesCount !== null ? Math.max(0, Math.round(Number(body.salesCount) || 0)) : null) : existing.salesCount,
        badge: body.badge !== undefined ? (String(body.badge || "").trim().slice(0, 40) || null) : existing.badge,
        isFeatured: body.isFeatured !== undefined ? Boolean(body.isFeatured) : existing.isFeatured,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
        sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) || 0 : existing.sortOrder,
      },
    });

    if (updateCount.count === 0) {
      return NextResponse.json({ ok: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }

    const updated = await prisma.shopeeAffiliateProduct.findFirst({
      where: { id, tenantId: auth.tenantId },
    });

    logAudit("update", "ShopeeAffiliateProduct", id, { title: existing.title }, {
      title: updated?.title,
      isActive: updated?.isActive,
      admin: auth.user.email,
    }).catch(() => {});

    return NextResponse.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[PUT /api/admin/marketplace/items/[id]] Error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memperbarui produk" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireMarketplaceAdmin(request);
  if (!auth.ok) return auth.response;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ ok: false, error: "ID produk tidak valid" }, { status: 400 });
  }

  try {
    const existing = await prisma.shopeeAffiliateProduct.findFirst({
      where: { id, tenantId: auth.tenantId },
    });
    if (!existing) {
      return NextResponse.json({ ok: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }

    const deleted = await prisma.shopeeAffiliateProduct.deleteMany({
      where: { id, tenantId: auth.tenantId },
    });
    if (deleted.count === 0) {
      return NextResponse.json({ ok: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }

    logAudit("delete", "ShopeeAffiliateProduct", id, { title: existing.title }, null).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[DELETE /api/admin/marketplace/items/[id]] Error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menghapus produk" }, { status: 500 });
  }
}
