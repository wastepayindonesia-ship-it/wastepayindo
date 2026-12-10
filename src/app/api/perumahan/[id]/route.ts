import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  assertTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

type Params = { params: Promise<{ id: string }> };

async function loadEstate(idParam: string, tenantId: string) {
  const id = parseInt(idParam, 10);
  if (!Number.isInteger(id)) {
    throw new TenantIsolationError(400, "ID perumahan tidak valid");
  }
  const estate = await prisma.estate.findUnique({
    where: { id },
    include: {
      areas: { orderBy: { urutan: "asc" } },
      _count: { select: { houses: true } },
    },
  });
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
    return NextResponse.json(
      { error: "Portal pusat tidak memiliki perumahan mitra." },
      { status: 403 }
    );
  }

  try {
    const estate = await loadEstate((await params).id, context.tenantId);
    return NextResponse.json(estate);
  } catch (err) {
    return handleTenantError(err);
  }
}

export async function PUT(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json(
      { error: "Portal pusat tidak mengubah perumahan mitra." },
      { status: 403 }
    );
  }

  try {
    const estate = await loadEstate((await params).id, context.tenantId);
    const body = await request.json();

    const data: Record<string, unknown> = {};
    if (typeof body.nama === "string" && body.nama.trim()) data.nama = body.nama.trim();
    if (typeof body.alamat === "string") data.alamat = body.alamat.trim() || null;
    if (typeof body.kota === "string") data.kota = body.kota.trim() || null;
    if (typeof body.kecamatan === "string") data.kecamatan = body.kecamatan.trim() || null;
    if (typeof body.catatan === "string") data.catatan = body.catatan.trim() || null;
    if (typeof body.status === "string" && body.status.trim()) data.status = body.status.trim();

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Tidak ada perubahan yang dikirim" }, { status: 400 });
    }

    const updated = await prisma.estate.update({ where: { id: estate.id }, data });

    await logAudit("update", "Estate", context.user.id, updated.id, data).catch(() => {});
    return NextResponse.json(updated);
  } catch (err) {
    return handleTenantError(err);
  }
}
