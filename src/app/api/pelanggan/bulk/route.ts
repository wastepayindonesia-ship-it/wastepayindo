import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requireTenantContext, withTenantWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json(
      { error: "Portal pusat tidak mengelola aksi massal pelanggan mitra." },
      { status: 403 }
    );
  }
  const user = context.user;
  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

  try {
    const body = await request.json();
    const rawIds = Array.isArray(body.ids) ? body.ids : [];
    const ids = rawIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0);
    const { action } = body;

    if (ids.length === 0) {
      return NextResponse.json({ error: "Pilih setidaknya satu warga" }, { status: 400 });
    }

    if (action === "status" || action === "update_status") {
      const targetStatus = body.value ?? body.status;
      const allowedStatus = ["aktif", "calon", "nonaktif", "libur"];
      if (!allowedStatus.includes(targetStatus)) {
        return NextResponse.json({ error: "Status tidak valid" }, { status: 400 });
      }

      const result = await prisma.pelanggan.updateMany({
        where: withTenantWhere(
          {
            id: { in: ids },
            deletedAt: null,
          },
          tenantScope
        ),
        data: {
          status: targetStatus,
        },
      });

      await logAudit("update", "PelangganBulkStatus", "bulk", null, {
        ids,
        newStatus: targetStatus,
        affectedRows: result.count,
        adminId: user.id,
        tenantId: context.tenantId,
      });

      return NextResponse.json({
        success: true,
        affected: result.count,
        count: result.count,
        message: `Berhasil mengubah status ${result.count} warga menjadi ${String(targetStatus).toUpperCase()}`,
      });
    }

    if (action === "zona" || action === "reassign_zona") {
      const zonaId = parseInt(String(body.value ?? body.zonaId), 10);
      if (isNaN(zonaId) || zonaId <= 0) {
        return NextResponse.json({ error: "Zona tidak valid" }, { status: 400 });
      }

      const zona = await prisma.zona.findFirst({
        where: withTenantWhere({ id: zonaId }, tenantScope),
      });
      if (!zona) {
        return NextResponse.json({ error: "Zona tidak ditemukan" }, { status: 404 });
      }

      // Find or create default wilayah for this zona within tenant scope
      let wilayah = await prisma.wilayah.findFirst({
        where: withTenantWhere({ zonaId }, tenantScope),
      });

      if (!wilayah) {
        wilayah = await prisma.wilayah.create({
          data: {
            nama: `Wilayah ${zona.nama}`,
            zonaId: zona.id,
            kelurahanId: zona.kelurahanId,
            tenantId: context.tenantId,
          },
        });
      }

      const result = await prisma.pelanggan.updateMany({
        where: withTenantWhere(
          {
            id: { in: ids },
            deletedAt: null,
          },
          tenantScope
        ),
        data: {
          wilayahId: wilayah.id,
        },
      });

      await logAudit("update", "PelangganBulkZona", "bulk", null, {
        ids,
        newZonaId: zonaId,
        newWilayahId: wilayah.id,
        affectedRows: result.count,
        adminId: user.id,
        tenantId: context.tenantId,
      });

      return NextResponse.json({
        success: true,
        affected: result.count,
        count: result.count,
        message: `Berhasil memindahkan ${result.count} warga ke zona baru`,
      });
    }

    return NextResponse.json({ error: "Aksi tidak dikenali" }, { status: 400 });
  } catch (err: any) {
    console.error("Gagal bulk action pelanggan:", err);
    return NextResponse.json({ error: "Gagal memproses aksi massal", detail: err?.message }, { status: 500 });
  }
}
