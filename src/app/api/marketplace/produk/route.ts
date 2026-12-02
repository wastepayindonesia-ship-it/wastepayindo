import { NextResponse } from "next/server";
import { resolvePublicMarketplaceTenant } from "@/lib/marketplace/admin-auth";
import { getPublicAffiliateCatalog } from "@/lib/marketplace/catalog";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const resolved = await resolvePublicMarketplaceTenant(request.headers);
    if (!resolved.ok) {
      return NextResponse.json({ ok: false, error: resolved.error }, { status: resolved.status });
    }
    const { tenantCtx } = resolved;

    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category") || searchParams.get("kategori") || "semua";
    const search = searchParams.get("search") || "";
    const rawSort = searchParams.get("sort") || "featured";
    const sort =
      rawSort === "price_asc" || rawSort === "price_desc" || rawSort === "popular"
        ? rawSort
        : "featured";

    const result = await getPublicAffiliateCatalog({
      tenantId: tenantCtx.tenant.id,
      isPilot: tenantCtx.isPilot,
      category,
      search,
      sort,
    });

    return NextResponse.json({
      ok: true,
      data: result.products,
      categoryCounts: result.categoryCounts,
      totalActive: result.totalActive,
    });
  } catch (err) {
    console.error("[GET /api/marketplace/produk] Error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat katalog produk" }, { status: 500 });
  }
}
