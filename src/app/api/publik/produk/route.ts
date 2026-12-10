import { NextResponse } from "next/server";
import { getKatalogProduk } from "@/lib/server/katalog-produk-service";
import { resolveTenantByHost } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
    const tenantCtx = resolveTenantByHost(rawHost);
    const list = await getKatalogProduk(tenantCtx.isCore || tenantCtx.isPilot ? null : tenantCtx.tenant.id);
    const activeOnly = list.filter((p) => p.aktif);
    return NextResponse.json(
      { success: true, data: activeOnly },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
          "Access-Control-Allow-Origin": "*",
        },
      }
    );
  } catch (err) {
    console.error("[api/publik/produk] Error fetching products:", err);
    return NextResponse.json(
      { success: false, error: "Gagal memuat katalog produk" },
      { status: 500 }
    );
  }
}
