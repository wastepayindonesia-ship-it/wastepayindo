import { NextResponse } from "next/server";
import { resolvePublicMarketplaceTenant } from "@/lib/marketplace/admin-auth";
import { getPublicAffiliateProductBySlugOrId } from "@/lib/marketplace/catalog";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const resolved = await resolvePublicMarketplaceTenant(request.headers);
    if (!resolved.ok) {
      return NextResponse.json({ ok: false, error: resolved.error }, { status: resolved.status });
    }
    const { tenantCtx } = resolved;

    const { id } = await params;
    const { product, related } = await getPublicAffiliateProductBySlugOrId({
      tenantId: tenantCtx.tenant.id,
      isPilot: tenantCtx.isPilot,
      slugOrId: id,
    });

    if (!product) {
      return NextResponse.json({ ok: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, data: product, related });
  } catch (err) {
    console.error("[GET /api/marketplace/produk/[id]] Error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat detail produk" }, { status: 500 });
  }
}
