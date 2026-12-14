import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  withTenantWhere,
  assertTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * Detail & mutasi blok pickup / wilayah.
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant dan `where: { id }` polos,
 * sehingga admin tenant A dapat membaca, mengubah, dan menghapus wilayah
 * tenant B beserta relasi petugas/rute/pengumumannya (IDOR lintas tenant).
 */

type TenantCtx = Awaited<ReturnType<typeof requireTenantContext>>;

async function loadOwnedWilayah(
  id: number,
  ctx: Extract<TenantCtx, { success: true }>["context"]
) {
  const existing = await prisma.wilayah.findUnique({ where: { id } });
  assertTenantOwnership(existing, ctx.tenantId, "Wilayah");
  return existing;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const rawId = (await params).id;
    const id = parseInt(rawId, 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID wilayah tidak valid" }, { status: 400 });
    }

    const wilayah = await prisma.wilayah.findFirst({
      where: withTenantWhere({ id }, { tenantId: context.tenantId, isPilot: context.isPilot }),
      include: {
        kelurahanRef: { select: { id: true, nama: true, kecamatan: true, kota: true } },
        zona: { select: { id: true, nama: true, warna: true } },
        _count: { select: { pelanggan: true, petugas: true, rute: true } },
      },
    });

    if (!wilayah) {
      return NextResponse.json({ error: "Wilayah tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json(wilayah);
  } catch (error) {
    console.error("Error fetching wilayah detail:", error);
    return NextResponse.json({ error: "Gagal mengambil data wilayah" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const rawId = (await params).id;
    const id = parseInt(rawId, 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID wilayah tidak valid" }, { status: 400 });
    }

    const existingWilayah = await loadOwnedWilayah(id, context);

    const body = await request.json();
    const { nama, rt, rw, kelurahanId, zonaId } = body;

    const data: Record<string, unknown> = {};

    let targetNama = existingWilayah.nama;
    if (nama !== undefined) {
      if (typeof nama !== "string" || !nama.trim()) {
        return NextResponse.json({ error: "Nama blok pickup tidak boleh kosong" }, { status: 400 });
      }
      targetNama = nama.trim().replace(/\s+/g, " ");
      data.nama = targetNama;
    }

    let targetKelurahanId = existingWilayah.kelurahanId;
    if (kelurahanId !== undefined) {
      const parsedKelurahanId = kelurahanId ? parseInt(kelurahanId, 10) : null;
      if (kelurahanId && isNaN(parsedKelurahanId as number)) {
        return NextResponse.json({ error: "Kelurahan tidak valid" }, { status: 400 });
      }
      targetKelurahanId = parsedKelurahanId;
      data.kelurahanId = targetKelurahanId;

      if (targetKelurahanId) {
        const kel = await prisma.kelurahan.findUnique({
          where: { id: targetKelurahanId },
          select: { nama: true, kecamatan: true, kota: true },
        });
        if (kel) {
          data.kelurahan = kel.nama;
          data.kecamatan = kel.kecamatan;
          data.kota = kel.kota;
        }
      } else {
        data.kelurahan = null;
        data.kecamatan = null;
        data.kota = null;
      }
    }

    // Cek kemungkinan duplikasi dengan record lain di tenant yang sama
    if (targetKelurahanId && (nama !== undefined || kelurahanId !== undefined)) {
      const collisionWhere: Prisma.WilayahWhereInput = {
        id: { not: id },
        kelurahanId: targetKelurahanId,
        nama: { equals: targetNama, mode: "insensitive" },
      };
      const collision = await prisma.wilayah.findFirst({
        where: withTenantWhere(collisionWhere, {
          tenantId: context.tenantId,
          isPilot: context.isPilot,
        }),
      });

      if (collision) {
        return NextResponse.json(
          {
            error: `Blok pickup "${targetNama}" sudah ada di kelurahan tersebut. Gunakan nama yang berbeda.`,
          },
          { status: 409 }
        );
      }
    }

    if (rt !== undefined) data.rt = rt ? String(rt).trim() : null;
    if (rw !== undefined) data.rw = rw ? String(rw).trim() : null;
    if (zonaId !== undefined) {
      if (!zonaId) {
        data.zonaId = null;
      } else {
        const parsedZonaId = parseInt(zonaId, 10);
        if (!Number.isInteger(parsedZonaId)) {
          return NextResponse.json({ error: "Zona tidak valid" }, { status: 400 });
        }
        const zona = await prisma.zona.findUnique({
          where: { id: parsedZonaId },
          select: { id: true, tenantId: true },
        });
        assertTenantOwnership(zona, context.tenantId, "Zona");
        data.zonaId = parsedZonaId;
      }
    }

    const updatedWilayah = await prisma.wilayah.update({
      where: { id },
      data,
      include: {
        kelurahanRef: { select: { id: true, nama: true, kecamatan: true, kota: true } },
        zona: { select: { id: true, nama: true, warna: true } },
        _count: { select: { pelanggan: true, rute: true } },
      },
    });

    await logAudit(
      "update",
      "Wilayah",
      id,
      { nama: existingWilayah.nama, kelurahanId: existingWilayah.kelurahanId },
      { nama: updatedWilayah.nama, kelurahanId: updatedWilayah.kelurahanId }
    );
    return NextResponse.json(updatedWilayah);
  } catch (error) {
    if (error instanceof TenantIsolationError) return handleTenantError(error);
    console.error("Error updating wilayah:", error);
    return NextResponse.json({ error: "Gagal mengupdate blok / wilayah" }, { status: 500 });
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
    const rawId = (await params).id;
    const id = parseInt(rawId, 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID wilayah tidak valid" }, { status: 400 });
    }

    const existingWilayah = await loadOwnedWilayah(id, context);

    // Cek apakah masih ada pelanggan terdaftar pada wilayah ini (tenant sama)
    const pelangganCount = await prisma.pelanggan.count({
      where: { wilayahId: id, deletedAt: null, tenantId: context.tenantId },
    });

    if (pelangganCount > 0) {
      return NextResponse.json(
        {
          error: `Wilayah ini tidak dapat dihapus karena masih memiliki ${pelangganCount} pelanggan aktif. Pindahkan pelanggan ke blok lain terlebih dahulu atau gunakan fitur 'Bersihkan Duplikat'.`,
        },
        { status: 400 }
      );
    }

    // Bersihkan relasi opsional lainnya agar foreign key tidak terkunci.
    // Seluruh updateMany dibatasi tenant agar tidak menyentuh baris tenant lain.
    await prisma.petugas.updateMany({
      where: { wilayahId: id, tenantId: context.tenantId },
      data: { wilayahId: null },
    });

    await prisma.rute.updateMany({
      where: { wilayahId: id, tenantId: context.tenantId },
      data: { wilayahId: null },
    });

    await prisma.pengumuman.updateMany({
      where: { untukWilayahId: id, tenantId: context.tenantId },
      data: { untukWilayahId: null },
    });

    await prisma.wilayah.delete({ where: { id } });
    await logAudit("delete", "Wilayah", id, { nama: existingWilayah.nama });

    return NextResponse.json({ message: "Blok / wilayah berhasil dihapus" });
  } catch (error) {
    if (error instanceof TenantIsolationError) return handleTenantError(error);
    console.error("Error deleting wilayah:", error);
    return NextResponse.json({ error: "Gagal menghapus blok / wilayah" }, { status: 500 });
  }
}
