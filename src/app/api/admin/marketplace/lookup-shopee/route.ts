import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMarketplaceAdmin } from "@/lib/marketplace/admin-auth";
import { resolveShopeeLinkSafely } from "@/lib/marketplace/shopee-url";
import {
  fetchShopeeProductByItemId,
  generateShopeeShortLink,
  getShopeeCredentials,
} from "@/lib/marketplace/shopee-open-api";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/marketplace/lookup-shopee
 * Menerima URL produk/shortlink Shopee, melakukan resolusi aman, mengecek duplikat,
 * dan menarik judul, foto resmi, harga, rating, penjualan, serta offerLink via Shopee Affiliate Open API.
 */
export async function POST(request: Request) {
  const auth = await requireMarketplaceAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    const rawUrl = String(body?.url || "").trim();
    if (!rawUrl) {
      return NextResponse.json({ ok: false, error: "Link Shopee wajib diisi" }, { status: 400 });
    }

    const resolved = await resolveShopeeLinkSafely(rawUrl);
    if (!resolved.valid || !resolved.normalizedUrl) {
      return NextResponse.json(
        { ok: false, error: resolved.error || "Link Shopee tidak valid" },
        { status: 400 }
      );
    }

    // Cek duplikat di katalog tenant
    const dupOr: any[] = [{ affiliateUrl: resolved.normalizedUrl }];
    if (resolved.itemId) dupOr.push({ itemId: resolved.itemId });
    const existing = await prisma.shopeeAffiliateProduct.findFirst({
      where: { tenantId: auth.tenantId, OR: dupOr },
      select: { id: true, title: true, kodeBarang: true },
    });

    const creds = await getShopeeCredentials(auth.tenantId);
    if (!creds) {
      return NextResponse.json({
        ok: true,
        apiConnected: false,
        duplicate: existing || null,
        parsed: {
          affiliateUrl: resolved.normalizedUrl,
          originalUrl: resolved.resolvedUrl || resolved.normalizedUrl,
          shopId: resolved.shopId,
          itemId: resolved.itemId,
          title: resolved.suggestedTitle || "",
        },
        message:
          "Kredensial Shopee Affiliate Open API (App ID & Secret) belum diatur. Isi di tab Pengaturan API untuk tarik judul & foto otomatis, atau lengkapi form secara manual.",
      });
    }

    if (!resolved.itemId) {
      return NextResponse.json({
        ok: true,
        apiConnected: true,
        duplicate: existing || null,
        parsed: {
          affiliateUrl: resolved.normalizedUrl,
          originalUrl: resolved.resolvedUrl || resolved.normalizedUrl,
          shopId: resolved.shopId,
          itemId: null,
          title: resolved.suggestedTitle || "",
        },
        message:
          "ID produk tidak terbaca dari shortlink ini. Tempel link produk Shopee lengkap (...-i.SHOPID.ITEMID) agar judul & foto bisa ditarik otomatis.",
      });
    }

    const apiRes = await fetchShopeeProductByItemId(creds, resolved.itemId, resolved.shopId);
    if (!apiRes.ok || !apiRes.product) {
      return NextResponse.json({
        ok: true,
        apiConnected: true,
        apiWarning: apiRes.error,
        duplicate: existing || null,
        parsed: {
          affiliateUrl: resolved.normalizedUrl,
          originalUrl: resolved.resolvedUrl || resolved.normalizedUrl,
          shopId: resolved.shopId,
          itemId: resolved.itemId,
          title: resolved.suggestedTitle || "",
        },
      });
    }

    const offer = apiRes.product;
    let finalAffiliateUrl = resolved.isShortlink
      ? resolved.normalizedUrl
      : offer.offerLink || resolved.normalizedUrl;

    if (!resolved.isShortlink && !offer.offerLink && offer.productLink) {
      const gen = await generateShopeeShortLink(creds, offer.productLink);
      if (gen.ok && gen.shortLink) {
        finalAffiliateUrl = gen.shortLink;
      }
    }

    return NextResponse.json({
      ok: true,
      apiConnected: true,
      duplicate: existing || null,
      parsed: {
        title: offer.productName || resolved.suggestedTitle || "",
        imageUrl: offer.imageUrl || "",
        price: offer.priceMin || 0,
        priceMax: offer.priceMax && offer.priceMax > offer.priceMin ? offer.priceMax : null,
        rating: offer.ratingStar ? Number(offer.ratingStar.toFixed(1)) : null,
        salesCount: offer.sales || null,
        commissionRate: offer.commissionRate || null,
        shopName: offer.shopName || null,
        shopId: offer.shopId || resolved.shopId,
        itemId: offer.itemId || resolved.itemId,
        affiliateUrl: finalAffiliateUrl,
        originalUrl: offer.productLink || resolved.resolvedUrl || resolved.normalizedUrl,
      },
    });
  } catch (err) {
    console.error("[POST /api/admin/marketplace/lookup-shopee] Error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal memproses link Shopee" },
      { status: 500 }
    );
  }
}
