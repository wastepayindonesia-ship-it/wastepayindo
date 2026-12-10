import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  assertTenantOwnership,
  handleTenantError,
  TenantIsolationError,
  withTenantWhere,
} from "@/lib/tenant";

type Params = { params: Promise<{ id: string }> };

/**
 * Unit/rumah di dalam perumahan.
 * - GET  /api/perumahan/[id]/unit?areaId=&status=  → daftar rumah + area + penghuni aktif
 * - POST /api/perumahan/[id]/unit                  → buat rumah (kode unik per tenant)
 */
async function requireEstate(idParam: string, tenantId: string) {
  const id = parseInt(idParam, 10);
  if (!Number.isInteger(id)) {
    throw new TenantIsolationError(400, "ID perumahan tidak valid");
  }
  const estate = await prisma.estate.findUnique({ where: { id }, select: { id: true, tenantId: true } });
  if (!estate) {
    throw new TenantIsolationError(404, "Perumahan tidak ditemukan.");
  }
  assertTenantOwnership(estate, tenantId, "Perumahan");
  return estate;
}

export async function GET(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak memiliki unit mitra." }, { status: 403 });
  }

  try {
    const estate = await requireEstate((await params).id, context.tenantId);
    const url = new URL(request.url);
    const areaId = url.searchParams.get("areaId");
    const status = url.searchParams.get("status");

    const units = await prisma.house.findMany({
      where: withTenantWhere(
        {
          estateId: estate.id,
          ...(areaId ? { areaId: parseInt(areaId, 10) } : {}),
          ...(status ? { status } : {}),
        },
        { tenantId: context.tenantId, isPilot: context.isPilot }
      ),
      include: {
        area: { select: { id: true, nama: true, tipe: true } },
        occupancies: {
          where: { status: "aktif" },
          select: { id: true, mulai: true, pelanggan: { select: { id: true, nama: true, noTelepon: true } } },
        },
      },
      orderBy: [{ kode: "asc" }],
    });

    return NextResponse.json(units);
  } catch (err) {
    return handleTenantError(err);
  }
}

export async function POST(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak membuat unit mitra." }, { status: 403 });
  }

  try {
    const estate = await requireEstate((await params).id, context.tenantId);
    const body = await request.json();
    const kode = typeof body.kode === "string" ? body.kode.trim().toUpperCase() : "";
    if (!kode) {
      return NextResponse.json({ error: "Kode rumah wajib diisi" }, { status: 400 });
    }

    const areaId = body.areaId ? parseInt(String(body.areaId), 10) : null;
    if (areaId) {
      const area = await prisma.estateArea.findFirst({
        where: withTenantWhere({ id: areaId, estateId: estate.id }, { tenantId: context.tenantId, isPilot: context.isPilot }),
        select: { id: true },
      });
      if (!area) {
        return NextResponse.json({ error: "Area tidak ditemukan pada perumahan ini" }, { status: 404 });
      }
    }

    const house = await prisma.house.create({
      data: {
        tenantId: context.tenantId,
        estateId: estate.id,
        areaId: areaId || null,
        kode,
        alamat: typeof body.alamat === "string" && body.alamat.trim() ? body.alamat.trim() : null,
        latitude: typeof body.latitude === "number" ? body.latitude : null,
        longitude: typeof body.longitude === "number" ? body.longitude : null,
        status: typeof body.status === "string" && body.status.trim() ? body.status.trim() : "aktif",
      },
    });

    await logAudit("create", "House", context.user.id, house.id, { kode, estateId: estate.id }).catch(() => {});
    return NextResponse.json(house, { status: 201 });
  } catch (err: unknown) {
    if (typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") {
      return NextResponse.json({ error: "Kode rumah sudah dipakai pada tenant ini" }, { status: 409 });
    }
    return handleTenantError(err);
  }
}
