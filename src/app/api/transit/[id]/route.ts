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

/**
 * Mutasi titik transit (lapak).
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant dan `where: { id }` polos,
 * sehingga admin tenant A dapat mengubah/menghapus titik transit tenant B.
 */
export async function PUT(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID titik transit tidak valid" }, { status: 400 });
    }

    const existing = await prisma.titikTransit.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Titik transit");

    const body = await request.json();
    const { nama, alamat, latitude, longitude, catatan, aktif } = body;

    const data: Record<string, unknown> = {};
    if (nama !== undefined) {
      if (!String(nama).trim()) {
        return NextResponse.json({ error: "Nama titik transit tidak boleh kosong" }, { status: 400 });
      }
      data.nama = String(nama).trim();
    }
    if (alamat !== undefined) data.alamat = alamat ? String(alamat).trim() : null;
    if (latitude !== undefined) {
      const lat = parseFloat(latitude);
      if (!Number.isFinite(lat)) {
        return NextResponse.json({ error: "Latitude tidak valid" }, { status: 400 });
      }
      data.latitude = lat;
    }
    if (longitude !== undefined) {
      const lng = parseFloat(longitude);
      if (!Number.isFinite(lng)) {
        return NextResponse.json({ error: "Longitude tidak valid" }, { status: 400 });
      }
      data.longitude = lng;
    }
    if (catatan !== undefined) data.catatan = catatan ? String(catatan).trim() : null;
    if (aktif !== undefined) data.aktif = Boolean(aktif);

    const titik = await prisma.titikTransit.update({ where: { id }, data });
    await logAudit(
      "update",
      "TitikTransit",
      id,
      { nama: existing.nama, aktif: existing.aktif },
      { nama: titik.nama, aktif: titik.aktif }
    );
    return NextResponse.json(titik);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("PUT /api/transit/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengupdate titik transit" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID titik transit tidak valid" }, { status: 400 });
    }

    const existing = await prisma.titikTransit.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Titik transit");

    await prisma.titikTransit.delete({ where: { id } });
    await logAudit("delete", "TitikTransit", id, { nama: existing.nama });
    return NextResponse.json({ message: "Titik transit dihapus" });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("DELETE /api/transit/[id] error:", err);
    return NextResponse.json({ error: "Gagal menghapus titik transit" }, { status: 500 });
  }
}
