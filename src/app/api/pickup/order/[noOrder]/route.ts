import { NextResponse } from "next/server";
import {
  assertTenantOwnership,
  getTenantDb,
  getTenantFromRequest,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ noOrder: string }> }
) {
  try {
    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json(
        { ok: false, error: "Portal status pesanan hanya tersedia pada domain mitra operasional." },
        { status: 403, headers: buildCorsHeaders(request) }
      );
    }

    const db = getTenantDb(tenantCtx.tenant);
    const { noOrder } = await params;
    const decodedNoOrder = decodeURIComponent(noOrder);

    const order = await db.pesananPickup.findUnique({
      where: { noOrder: decodedNoOrder },
      include: {
        kategoriPickup: true,
        petugas: {
          select: {
            id: true,
            nama: true,
            noTelepon: true,
            foto: true,
          },
        },
        kendaraan: {
          select: {
            id: true,
            nama: true,
            jenis: true,
            platNomor: true,
          },
        },
      },
    });

    assertTenantOwnership(order, tenantCtx.tenant.id, "Pesanan Penjemputan");
    if (!tenantCtx.isPilot && !order.tenantId) {
      throw new TenantIsolationError(403, "Pesanan tidak ditemukan pada mitra ini.");
    }

    let bankName: string | null = null;
    let bankAccount: string | null = null;
    let bankHolder: string | null = null;
    try {
      const settings = await db.pengaturan.findMany({
        where: {
          key: { in: ["bank_nama", "bank_rekening", "bank_atas_nama"] },
        },
        select: { key: true, value: true },
      });
      for (const s of settings) {
        if (s.key === "bank_nama") bankName = s.value;
        if (s.key === "bank_rekening") bankAccount = s.value;
        if (s.key === "bank_atas_nama") bankHolder = s.value;
      }
    } catch {
      // fallback to default branding
    }

    return NextResponse.json(
      {
        ok: true,
        data: order,
        paymentInfo: {
          namaMitra: tenantCtx.tenant.branding?.namaMitra || tenantCtx.tenant.namaMitra,
          whatsappKontak: tenantCtx.tenant.branding?.whatsappKontak || "6285353286062",
          qrisImageUrl: "/qris.png",
          bankName,
          bankAccount,
          bankHolder,
        },
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error fetching pickup order detail:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memuat detail pesanan." },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
