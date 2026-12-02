import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolvePublicMarketplaceTenant } from "@/lib/marketplace/admin-auth";
import { getPublicAffiliateProductBySlugOrId } from "@/lib/marketplace/catalog";
import { validateShopeeUrl } from "@/lib/marketplace/shopee-url";

export const dynamic = "force-dynamic";

/**
 * GET /api/marketplace/click?id=123
 * Mencatat klik afiliasi secara atomik dan redirect 302 (no-store) ke tautan Shopee resmi yang tervalidasi.
 */
export async function GET(request: Request) {
  try {
    const resolved = await resolvePublicMarketplaceTenant(request.headers);
    if (!resolved.ok) {
      return NextResponse.json({ ok: false, error: resolved.error }, { status: resolved.status });
    }
    const { tenantCtx } = resolved;

    const { searchParams } = new URL(request.url);
    const idOrSlug = (searchParams.get("id") || searchParams.get("slug") || "").trim();
    if (!idOrSlug) {
      return NextResponse.json({ ok: false, error: "Parameter produk wajib diisi" }, { status: 400 });
    }

    const { product } = await getPublicAffiliateProductBySlugOrId({
      tenantId: tenantCtx.tenant.id,
      isPilot: tenantCtx.isPilot,
      slugOrId: idOrSlug,
    });

    if (!product || !product.isActive) {
      return NextResponse.json({ ok: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }

    const urlCheck = validateShopeeUrl(product.affiliateUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      return NextResponse.json({ ok: false, error: "Tautan Shopee produk tidak valid" }, { status: 400 });
    }

    try {
      await prisma.shopeeAffiliateProduct.updateMany({
        where: { id: product.id, tenantId: tenantCtx.tenant.id },
        data: { clicks: { increment: 1 } },
      });
    } catch {
      // Ignore if fallback item is not yet in DB
    }

    const res = NextResponse.redirect(urlCheck.normalizedUrl, { status: 302 });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err) {
    console.error("[GET /api/marketplace/click] Error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memproses tautan Shopee" }, { status: 500 });
  }
}
