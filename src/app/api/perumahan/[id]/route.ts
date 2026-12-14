import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { withTenantRequestContext } from "@/lib/tenant/authorized-request";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  assertStrictTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";
import { normalizeEstateStatus } from "@/lib/perumahan";

type Params = { params: Promise<{ id: string }> };

async function loadEstate(tx: Prisma.TransactionClient, idParam: string, tenantId: string, estateScope: string, estateId: number | null) {
  const id = Number(idParam);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TenantIsolationError(400, "ID perumahan tidak valid");
  }
  if (estateScope === "deny" || (estateScope === "single_estate" && (!estateId || id !== estateId))) {
    throw new TenantIsolationError(404, "Perumahan tidak ditemukan.");
  }
  const estate = await tx.estate.findUnique({
    where: { id },
    include: {
      areas: { orderBy: { urutan: "asc" } },
      _count: { select: { houses: true } },
    },
  });
  if (!estate) {
    throw new TenantIsolationError(404, "Perumahan tidak ditemukan.");
  }
  assertStrictTenantOwnership(estate, tenantId, "Perumahan");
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
    const id = (await params).id;
    const result = await withTenantRequestContext(request, context, (tx) =>
      loadEstate(tx, id, context.tenantId, context.estateScope, context.estateId)
    );
    if (!result.ok) return result.response;
    return NextResponse.json(result.data);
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
    const id = (await params).id;
    const body = await request.json();

    const data: Record<string, unknown> = {};
    if (typeof body.nama === "string" && body.nama.trim()) data.nama = body.nama.trim();
    if (typeof body.alamat === "string") data.alamat = body.alamat.trim() || null;
    if (typeof body.kota === "string") data.kota = body.kota.trim() || null;
    if (typeof body.kecamatan === "string") data.kecamatan = body.kecamatan.trim() || null;
    if (typeof body.catatan === "string") data.catatan = body.catatan.trim() || null;
    if (body.status !== undefined) {
      const status = normalizeEstateStatus(body.status);
      if (status === null) {
        return NextResponse.json(
          { error: "Status perumahan tidak valid (aktif | nonaktif | prospek)" },
          { status: 400 }
        );
      }
      data.status = status;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Tidak ada perubahan yang dikirim" }, { status: 400 });
    }

    const result = await withTenantRequestContext(request, context, async (tx) => {
      const estate = await loadEstate(tx, id, context.tenantId, context.estateScope, context.estateId);
      const updated = await tx.estate.update({ where: { id: estate.id }, data });
      await logAudit("update", "Estate", updated.id, null, data, { tx, tenantId: context.tenantId });
      return updated;
    });
    if (!result.ok) return result.response;
    return NextResponse.json(result.data);
  } catch (err) {
    return handleTenantError(err);
  }
}
