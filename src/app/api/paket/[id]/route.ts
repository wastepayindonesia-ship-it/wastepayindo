import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  loadTenantOwnedRecord,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

/**
 * Mutasi paket layanan.
 *
 * SEC-19: sebelumnya `where: { id }` tanpa verifikasi pemilik, sehingga admin
 * tenant A dapat mengubah/menghapus paket tenant B (IDOR lintas tenant).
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
      return NextResponse.json({ error: "ID paket tidak valid" }, { status: 400 });
    }

    const existing = await loadTenantOwnedRecord(
      () => prisma.paket.findUnique({ where: { id } }),
      context.tenantId,
      "Paket"
    );

    const body = await request.json();
    const { kode, nama, harga, deskripsi } = body;

    const data: Record<string, unknown> = {};
    if (kode !== undefined) {
      data.kode = String(kode).trim() !== "" ? String(kode).trim() : null;
    }
    if (nama !== undefined) {
      if (!String(nama).trim()) {
        return NextResponse.json({ error: "Nama paket tidak boleh kosong" }, { status: 400 });
      }
      data.nama = String(nama).trim();
    }
    if (harga !== undefined) {
      if (harga === null || String(harga).trim() === "") {
        data.harga = null;
      } else {
        const nominal = parseFloat(harga);
        if (!Number.isFinite(nominal) || nominal < 0) {
          return NextResponse.json({ error: "Harga harus angka tidak negatif" }, { status: 400 });
        }
        data.harga = nominal;
      }
    }
    if (deskripsi !== undefined) data.deskripsi = deskripsi ?? null;

    const paket = await prisma.paket.update({ where: { id }, data });

    await logAudit(
      "update",
      "Paket",
      id,
      { nama: existing.nama, harga: existing.harga },
      { nama: paket.nama, harga: paket.harga }
    );

    return NextResponse.json(paket);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json({ error: "Kode paket sudah dipakai" }, { status: 409 });
    }
    console.error("PUT /api/paket/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengupdate paket" }, { status: 500 });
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
      return NextResponse.json({ error: "ID paket tidak valid" }, { status: 400 });
    }

    const existing = await loadTenantOwnedRecord(
      () => prisma.paket.findUnique({ where: { id } }),
      context.tenantId,
      "Paket"
    );

    await prisma.paket.delete({ where: { id } });

    await logAudit("delete", "Paket", id, {
      nama: existing.nama,
      harga: existing.harga,
    });

    return NextResponse.json({ message: "Paket berhasil dihapus" });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("DELETE /api/paket/[id] error:", err);
    return NextResponse.json({ error: "Gagal menghapus paket" }, { status: 500 });
  }
}
