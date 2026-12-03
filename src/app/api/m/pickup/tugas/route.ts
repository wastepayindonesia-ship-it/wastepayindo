import { NextResponse } from "next/server";
import {
  buildTenantFilter,
  handleTenantError,
  requireTenantContext,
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

export async function GET(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "petugas");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;
    const session = context.user;

    const petugas = await db.petugas.findFirst({
      where: {
        userId: session.id,
        aktif: true,
        deletedAt: null,
        ...buildTenantFilter(context.tenantId, context.isPilot),
      },
    });

    if (!petugas && session.role !== "admin" && session.role !== "superadmin") {
      return NextResponse.json(
        { ok: false, error: "Profil petugas tidak ditemukan" },
        { status: 403, headers: buildCorsHeaders(request) }
      );
    }

    const { searchParams } = new URL(request.url);
    const filter = searchParams.get("filter") || "aktif";

    const where: Record<string, any> = {
      ...buildTenantFilter(context.tenantId, context.isPilot),
    };
    if (petugas) {
      where.petugasId = petugas.id;
    }

    if (filter === "aktif") {
      where.status = { in: ["ditugaskan", "otw", "dijemput"] };
    } else if (filter === "riwayat") {
      where.status = { in: ["selesai", "dibatalkan"] };
    }

    const tugasList = await db.pesananPickup.findMany({
      where,
      orderBy: { tanggalJemput: "asc" },
      include: {
        kategoriPickup: true,
        kendaraan: {
          select: { id: true, nama: true, platNomor: true, jenis: true },
        },
      },
    });

    return NextResponse.json(
      {
        ok: true,
        petugas: petugas ? { id: petugas.id, nama: petugas.nama } : null,
        data: tugasList,
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error fetching driver pickup tasks:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memuat tugas penjemputan" },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
