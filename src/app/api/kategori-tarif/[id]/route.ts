import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  assertTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

/**
 * Mutasi tarif per kategori.
 *
 * SEC-19: sebelumnya `PUT`/`DELETE` memakai `where: { id }` tanpa memeriksa
 * tenant pemilik baris, sehingga admin tenant A dapat mengubah atau menghapus
 * tarif tenant B hanya dengan menebak ID (IDOR lintas tenant).
 */
async function loadOwned(id: number, tenantId: string, isPilot: boolean) {
  const existing = await prisma.kategoriTarif.findUnique({ where: { id } });
  assertTenantOwnership(existing, tenantId, "Kategori tarif");
  return existing;
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID kategori tidak valid" }, { status: 400 });
    }

    const existing = await loadOwned(id, context.tenantId, context.isPilot);

    const body = await request.json();
    const { kategori, label, tarif, deskripsi } = body;

    const data: Prisma.KategoriTarifUpdateInput = {};
    if (kategori !== undefined) data.kategori = String(kategori).trim();
    if (label !== undefined) data.label = String(label).trim();
    if (tarif !== undefined) {
      const nominal = parseFloat(tarif);
      if (!Number.isFinite(nominal) || nominal < 0) {
        return NextResponse.json({ error: "Tarif harus angka tidak negatif" }, { status: 400 });
      }
      data.tarif = nominal;
    }
    if (deskripsi !== undefined) data.deskripsi = deskripsi ?? null;

    const updated = await prisma.kategoriTarif.update({ where: { id }, data });

    await logAudit(
      "update",
      "KategoriTarif",
      id,
      { kategori: existing.kategori, tarif: existing.tarif },
      { kategori: updated.kategori, tarif: updated.tarif }
    );

    return NextResponse.json(updated);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("PUT /api/kategori-tarif/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengupdate tarif" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID kategori tidak valid" }, { status: 400 });
    }

    const existing = await loadOwned(id, context.tenantId, context.isPilot);

    await prisma.kategoriTarif.delete({ where: { id } });

    await logAudit("delete", "KategoriTarif", id, {
      kategori: existing.kategori,
      tarif: existing.tarif,
    });

    return NextResponse.json({ message: "Kategori berhasil dihapus" });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("DELETE /api/kategori-tarif/[id] error:", err);
    return NextResponse.json({ error: "Gagal menghapus kategori" }, { status: 500 });
  }
}
