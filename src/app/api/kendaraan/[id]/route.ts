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

const JENIS_VALID = ["dump_truck", "pickup", "gerobak"];

/**
 * Mutasi armada.
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant dan `where: { id }` polos,
 * sehingga admin tenant A dapat mengubah/menonaktifkan kendaraan tenant B.
 */
export async function PUT(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID kendaraan tidak valid" }, { status: 400 });
    }

    const existing = await prisma.kendaraan.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Kendaraan");

    const body = await request.json();
    const { nama, platNomor, jenis, kapasitas, petugasId, aktif } = body;

    const data: Record<string, unknown> = {};
    if (nama !== undefined) {
      if (!String(nama).trim()) {
        return NextResponse.json({ error: "Nama kendaraan tidak boleh kosong" }, { status: 400 });
      }
      data.nama = String(nama).trim();
    }
    if (platNomor !== undefined) data.platNomor = platNomor ? String(platNomor).trim() : null;
    if (jenis !== undefined) {
      if (!JENIS_VALID.includes(jenis)) {
        return NextResponse.json({ error: "Jenis kendaraan tidak valid" }, { status: 400 });
      }
      data.jenis = jenis;
    }
    if (kapasitas !== undefined) {
      if (kapasitas === null || String(kapasitas).trim() === "") {
        data.kapasitas = null;
      } else {
        const nilai = parseFloat(kapasitas);
        if (!Number.isFinite(nilai) || nilai <= 0) {
          return NextResponse.json({ error: "Kapasitas harus angka positif" }, { status: 400 });
        }
        data.kapasitas = nilai;
      }
    }
    if (petugasId !== undefined) {
      if (!petugasId) {
        data.petugasId = null;
      } else {
        const pId = parseInt(petugasId, 10);
        if (!Number.isInteger(pId)) {
          return NextResponse.json({ error: "ID petugas tidak valid" }, { status: 400 });
        }
        const petugas = await prisma.petugas.findUnique({
          where: { id: pId },
          select: { id: true, tenantId: true },
        });
        assertTenantOwnership(petugas, context.tenantId, "Petugas");
        data.petugasId = pId;
      }
    }
    if (aktif !== undefined) data.aktif = Boolean(aktif);

    const kendaraan = await prisma.kendaraan.update({
      where: { id },
      data,
      include: { petugas: { select: { id: true, nama: true } } },
    });

    await logAudit(
      "update",
      "Kendaraan",
      id,
      { nama: existing.nama, aktif: existing.aktif },
      { nama: kendaraan.nama, aktif: kendaraan.aktif }
    );
    return NextResponse.json(kendaraan);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("PUT /api/kendaraan/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengupdate kendaraan" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID kendaraan tidak valid" }, { status: 400 });
    }

    const existing = await prisma.kendaraan.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Kendaraan");

    await prisma.kendaraan.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    await logAudit("delete", "Kendaraan", id, { nama: existing.nama, jenis: existing.jenis });
    return NextResponse.json({ message: "Kendaraan dihapus" });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("DELETE /api/kendaraan/[id] error:", err);
    return NextResponse.json({ error: "Gagal menghapus kendaraan" }, { status: 500 });
  }
}
