import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { toBoolean } from "@/lib/utils";
import {
  requireTenantContext,
  assertTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

/**
 * Mutasi pengumuman.
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant dan `where: { id }` polos,
 * sehingga admin tenant A dapat mengubah/menghapus pengumuman tenant B.
 * `untukWilayahId` dari body juga tidak diperiksa kepemilikannya.
 */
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
      return NextResponse.json({ error: "ID pengumuman tidak valid" }, { status: 400 });
    }

    const existing = await prisma.pengumuman.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Pengumuman");

    const body = await request.json();
    const { judul, isi, penting, untukWilayahId } = body;

    const data: Record<string, unknown> = {};
    if (judul !== undefined) {
      if (!String(judul).trim()) {
        return NextResponse.json({ error: "Judul tidak boleh kosong" }, { status: 400 });
      }
      data.judul = String(judul).trim();
    }
    if (isi !== undefined) {
      if (!String(isi).trim()) {
        return NextResponse.json({ error: "Isi tidak boleh kosong" }, { status: 400 });
      }
      data.isi = String(isi);
    }
    if (penting !== undefined) data.penting = toBoolean(penting);
    if (untukWilayahId !== undefined) {
      if (!untukWilayahId) {
        data.untukWilayahId = null;
      } else {
        const wId = parseInt(untukWilayahId, 10);
        if (!Number.isInteger(wId)) {
          return NextResponse.json({ error: "ID wilayah tidak valid" }, { status: 400 });
        }
        const wilayah = await prisma.wilayah.findUnique({
          where: { id: wId },
          select: { id: true, tenantId: true },
        });
        assertTenantOwnership(wilayah, context.tenantId, "Wilayah");
        data.untukWilayahId = wId;
      }
    }

    const pengumuman = await prisma.pengumuman.update({
      where: { id },
      data,
      include: {
        createdBy: { select: { id: true, nama: true } },
        untukWilayah: { select: { id: true, nama: true } },
      },
    });

    await logAudit("update", "Pengumuman", id, { judul: existing.judul }, { judul: pengumuman.judul });
    return NextResponse.json(pengumuman);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("PUT /api/pengumuman/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengupdate pengumuman" }, { status: 500 });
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
      return NextResponse.json({ error: "ID pengumuman tidak valid" }, { status: 400 });
    }

    const existing = await prisma.pengumuman.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Pengumuman");

    await prisma.pengumuman.delete({ where: { id } });
    await logAudit("delete", "Pengumuman", id, { judul: existing.judul });

    return NextResponse.json({ message: "Pengumuman berhasil dihapus" });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("DELETE /api/pengumuman/[id] error:", err);
    return NextResponse.json({ error: "Gagal menghapus pengumuman" }, { status: 500 });
  }
}
