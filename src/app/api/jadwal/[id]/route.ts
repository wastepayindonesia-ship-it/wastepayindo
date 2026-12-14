import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  assertTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

/**
 * Mutasi jadwal pengangkutan.
 *
 * SEC-19: sebelumnya `where: { id }` tanpa cek pemilik dan `pelangganId`/
 * `ruteId` dari body diterima apa adanya, sehingga jadwal tenant A dapat
 * dipindahkan ke pelanggan/rute tenant B.
 */
async function loadOwnedJadwal(id: number, tenantId: string, isPilot: boolean) {
  const existing = await prisma.jadwal.findUnique({ where: { id } });
  assertTenantOwnership(existing, tenantId, "Jadwal");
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
      return NextResponse.json({ error: "ID jadwal tidak valid" }, { status: 400 });
    }

    const existing = await loadOwnedJadwal(id, context.tenantId, context.isPilot);

    const body = await request.json();
    const { hari, jam, aktif, pelangganId, ruteId } = body;

    const data: Record<string, unknown> = {};
    if (hari !== undefined) data.hari = String(hari);
    if (jam !== undefined) data.jam = jam ? String(jam) : null;
    if (aktif !== undefined) data.aktif = Boolean(aktif);

    // Relasi baru wajib masih berada di tenant yang sama.
    if (pelangganId !== undefined) {
      const pId = parseInt(pelangganId, 10);
      if (!Number.isInteger(pId)) {
        return NextResponse.json({ error: "ID pelanggan tidak valid" }, { status: 400 });
      }
      const pelanggan = await prisma.pelanggan.findUnique({
        where: { id: pId },
        select: { id: true, tenantId: true },
      });
      assertTenantOwnership(pelanggan, context.tenantId, "Pelanggan");
      data.pelangganId = pId;
    }
    if (ruteId !== undefined) {
      const rId = parseInt(ruteId, 10);
      if (!Number.isInteger(rId)) {
        return NextResponse.json({ error: "ID rute tidak valid" }, { status: 400 });
      }
      const rute = await prisma.rute.findUnique({
        where: { id: rId },
        select: { id: true, tenantId: true },
      });
      assertTenantOwnership(rute, context.tenantId, "Rute");
      data.ruteId = rId;
    }

    const jadwal = await prisma.jadwal.update({
      where: { id },
      data,
      include: {
        pelanggan: { select: { id: true, nama: true } },
        rute: { select: { id: true, nama: true, hari: true } },
      },
    });

    await logAudit(
      "update",
      "Jadwal",
      id,
      { hari: existing.hari, pelangganId: existing.pelangganId, ruteId: existing.ruteId },
      { hari: jadwal.hari, pelangganId: jadwal.pelangganId, ruteId: jadwal.ruteId }
    );
    return NextResponse.json(jadwal);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("PUT /api/jadwal/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengupdate jadwal" }, { status: 500 });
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
      return NextResponse.json({ error: "ID jadwal tidak valid" }, { status: 400 });
    }

    const existing = await loadOwnedJadwal(id, context.tenantId, context.isPilot);

    await prisma.$transaction(async (tx) => {
      await tx.pengangkutan.updateMany({
        where: { jadwalId: id, tenantId: context.tenantId },
        data: { jadwalId: null },
      });
      await tx.jadwal.delete({ where: { id } });
    });

    await logAudit("delete", "Jadwal", id, {
      hari: existing.hari,
      pelangganId: existing.pelangganId,
      ruteId: existing.ruteId,
    });
    return NextResponse.json({ message: "Jadwal berhasil dihapus" });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("DELETE /api/jadwal/[id] error:", err);
    return NextResponse.json({ error: "Gagal menghapus jadwal" }, { status: 500 });
  }
}
