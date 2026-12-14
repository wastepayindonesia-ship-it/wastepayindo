import { NextResponse } from "next/server";
import { buildTenantFilter, getTenantDb, getTenantFromRequest } from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function GET(request: Request) {
  try {
    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json(
        { ok: false, error: "Portal pickup hanya tersedia melalui domain mitra operasional." },
        { status: 403, headers: buildCorsHeaders(request) }
      );
    }

    const db = getTenantDb(tenantCtx.tenant);
    const categories = await db.kategoriPickup.findMany({
      where: {
        aktif: true,
        ...buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot),
      },
      orderBy: { id: "asc" },
    });

    return NextResponse.json({ ok: true, data: categories }, { headers: buildCorsHeaders(request) });
  } catch (error) {
    console.error("Error fetching kategori pickup:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memuat kategori pickup" },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
