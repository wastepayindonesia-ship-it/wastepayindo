import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import {
  assertTenantOwnership,
  handleTenantError,
  requireTenantContext,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;

    const { id } = await params;
    const catId = Number(id);
    if (!Number.isInteger(catId) || catId <= 0) {
      return NextResponse.json({ ok: false, error: "ID kategori tidak valid" }, { status: 400 });
    }

    const existing = await db.kategoriPickup.findUnique({ where: { id: catId } });
    assertTenantOwnership(existing, context.tenantId, "Kategori Pickup", context.isPilot);
    if (!context.isPilot && !context.isCore && !existing.tenantId) {
      throw new TenantIsolationError(403, "Akses ditolak: Kategori pickup bukan milik tenant Anda.");
    }

    const body = await request.json();
    const { nama, deskripsi, satuanMuatan, tarifDasar, tarifPerUnit, armadaStandar, icon, aktif } = body;

    const data: Record<string, any> = {};
    if (nama !== undefined) data.nama = nama.trim();
    if (deskripsi !== undefined) data.deskripsi = deskripsi ? deskripsi.trim() : null;
    if (satuanMuatan !== undefined) data.satuanMuatan = satuanMuatan.trim();
    if (tarifDasar !== undefined) {
      const parsedDasar = Number(tarifDasar);
      if (!Number.isFinite(parsedDasar) || parsedDasar < 0) {
        return NextResponse.json({ ok: false, error: "Tarif dasar harus >= 0" }, { status: 400 });
      }
      data.tarifDasar = parsedDasar;
    }
    if (tarifPerUnit !== undefined) {
      if (tarifPerUnit === null || tarifPerUnit === "") {
        data.tarifPerUnit = null;
      } else {
        const parsedUnit = Number(tarifPerUnit);
        if (!Number.isFinite(parsedUnit) || parsedUnit < 0) {
          return NextResponse.json({ ok: false, error: "Tarif per unit harus >= 0" }, { status: 400 });
        }
        data.tarifPerUnit = parsedUnit;
      }
    }
    if (armadaStandar !== undefined) data.armadaStandar = armadaStandar;
    if (icon !== undefined) data.icon = icon;
    if (aktif !== undefined) data.aktif = Boolean(aktif);

    const updated = await db.kategoriPickup.update({
      where: { id: catId },
      data,
      include: {
        _count: {
          select: { pesananPickup: true },
        },
      },
    });

    await logAudit(
      "update",
      "KategoriPickup",
      updated.id,
      { nama: existing.nama, tarifDasar: existing.tarifDasar, aktif: existing.aktif },
      { nama: updated.nama, tarifDasar: updated.tarifDasar, aktif: updated.aktif }
    );

    return NextResponse.json(
      { ok: true, message: "Tarif & pengaturan kategori pickup berhasil diperbarui", data: updated },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error updating kategori pickup:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memperbarui kategori pickup" },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;

    const { id } = await params;
    const catId = Number(id);
    if (!Number.isInteger(catId) || catId <= 0) {
      return NextResponse.json({ ok: false, error: "ID kategori tidak valid" }, { status: 400 });
    }

    const existingDel = await db.kategoriPickup.findUnique({ where: { id: catId } });
    assertTenantOwnership(existingDel, context.tenantId, "Kategori Pickup", context.isPilot);
    if (!context.isPilot && !context.isCore && !existingDel.tenantId) {
      throw new TenantIsolationError(403, "Akses ditolak: Kategori pickup bukan milik tenant Anda.");
    }

    const orderCount = await db.pesananPickup.count({
      where: { kategoriPickupId: catId },
    });

    if (orderCount > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Kategori ini tidak dapat dihapus permanen karena memiliki ${orderCount} data riwayat pesanan. Silakan ubah statusnya menjadi 'Nonaktif' agar tidak muncul di form pemesanan warga.`,
        },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    await db.kategoriPickup.delete({
      where: { id: catId },
    });

    await logAudit("delete", "KategoriPickup", catId, {
      kode: existingDel.kode,
      nama: existingDel.nama,
    });

    return NextResponse.json(
      { ok: true, message: "Kategori pickup berhasil dihapus" },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error deleting kategori pickup:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal menghapus kategori pickup" },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
