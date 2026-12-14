import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  withTenantWhere,
  assertTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

/**
 * Detail & mutasi zona.
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant dan `where: { id }` polos,
 * sehingga admin tenant A dapat membaca, mengubah, dan menghapus zona tenant B
 * — termasuk mengganti penugasan petugas dan melepas RT dari zona tersebut.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID zona tidak valid" }, { status: 400 });
    }

    const zona = await prisma.zona.findFirst({
      where: withTenantWhere(
        { id },
        { tenantId: context.tenantId, isPilot: context.isPilot }
      ),
      include: {
        kelurahan: { select: { id: true, nama: true, kecamatan: true, kode: true } },
        wilayah: {
          select: { id: true, nama: true, rt: true, rw: true },
          orderBy: { nama: "asc" },
        },
        petugas: {
          include: {
            petugas: { select: { id: true, nama: true, jabatan: true } },
          },
        },
      },
    });
    if (!zona) {
      return NextResponse.json({ error: "Zona tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json(zona);
  } catch (err: unknown) {
    console.error("GET /api/zona/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengambil data zona" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID zona tidak valid" }, { status: 400 });
    }

    const existing = await prisma.zona.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Zona");

    const body = await request.json();

    const data: Record<string, unknown> = {};
    if (body.nama !== undefined) {
      if (!String(body.nama).trim()) {
        return NextResponse.json({ error: "Nama zona tidak boleh kosong" }, { status: 400 });
      }
      data.nama = String(body.nama).trim();
    }
    if (body.keterangan !== undefined) data.keterangan = body.keterangan?.trim() || null;
    if (body.warna !== undefined) data.warna = body.warna || null;
    if (body.kelurahanId !== undefined) {
      const kelId = parseInt(body.kelurahanId, 10);
      if (!Number.isInteger(kelId)) {
        return NextResponse.json({ error: "Kelurahan tidak valid" }, { status: 400 });
      }
      data.kelurahanId = kelId;
    }

    // Validasi kepemilikan petugas & wilayah sebelum transaksi.
    const petugasIds = Array.isArray(body.petugasIds)
      ? body.petugasIds.map((pid: unknown) => parseInt(String(pid), 10)).filter(Number.isInteger)
      : null;
    const wilayahIds = Array.isArray(body.wilayahIds)
      ? body.wilayahIds.map((wid: unknown) => parseInt(String(wid), 10)).filter(Number.isInteger)
      : null;

    if (petugasIds && petugasIds.length > 0) {
      const owned = await prisma.petugas.count({
        where: withTenantWhere({ id: { in: petugasIds } }, tenantScope),
      });
      if (owned !== petugasIds.length) {
        return NextResponse.json(
          { error: "Sebagian petugas tidak terdaftar pada organisasi tenant Anda." },
          { status: 403 }
        );
      }
    }

    if (wilayahIds && wilayahIds.length > 0) {
      const owned = await prisma.wilayah.count({
        where: withTenantWhere({ id: { in: wilayahIds } }, tenantScope),
      });
      if (owned !== wilayahIds.length) {
        return NextResponse.json(
          { error: "Sebagian wilayah tidak terdaftar pada organisasi tenant Anda." },
          { status: 403 }
        );
      }
    }

    const zona = await prisma.$transaction(async (tx) => {
      const updated = await tx.zona.update({ where: { id }, data });

      // Ganti penugasan petugas angkut (replace all) bila petugasIds dikirim.
      // `ZonaPetugas` punya `tenantId` sendiri: tanpa stempel, baris join menjadi
      // milik tenant mana pun. `deleteMany`/`createMany` juga dibatasi tenant agar
      // penugasan tenant lain tidak ikut terhapus.
      if (petugasIds) {
        await tx.zonaPetugas.deleteMany({
          where: { zonaId: id, tenantId: context.tenantId },
        });
        if (petugasIds.length > 0) {
          await tx.zonaPetugas.createMany({
            data: petugasIds.map((petugasId) => ({
              zonaId: id,
              petugasId,
              tenantId: context.tenantId,
            })),
            skipDuplicates: true,
          });
        }
      }

      // Ganti relasi wilayah/RT bila wilayahIds dikirim
      if (wilayahIds) {
        // Lepas RT lama dari zona ini — hanya baris tenant yang sama
        await tx.wilayah.updateMany({
          where: withTenantWhere({ zonaId: id }, tenantScope),
          data: { zonaId: null },
        });
        if (wilayahIds.length > 0) {
          await tx.wilayah.updateMany({
            where: withTenantWhere({ id: { in: wilayahIds } }, tenantScope),
            data: { zonaId: id },
          });
        }
      }

      return updated;
    });

    await logAudit(
      "update",
      "Zona",
      id,
      { nama: existing.nama, kelurahanId: existing.kelurahanId },
      { nama: zona.nama, kelurahanId: zona.kelurahanId }
    );
    return NextResponse.json(zona);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("PUT /api/zona/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengupdate zona" }, { status: 500 });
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
      return NextResponse.json({ error: "ID zona tidak valid" }, { status: 400 });
    }

    const existing = await prisma.zona.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Zona");

    await prisma.zona.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit("delete", "Zona", id, { nama: existing.nama });
    return NextResponse.json({ message: "Zona berhasil dihapus" });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("DELETE /api/zona/[id] error:", err);
    return NextResponse.json({ error: "Gagal menghapus zona" }, { status: 500 });
  }
}
