import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { requireTenantContext } from "@/lib/tenant";
import { withTenantRequestContext } from "@/lib/tenant/authorized-request";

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
  if (context.estateScope !== "tenant_all") {
    return NextResponse.json({ error: "Aksi massal memerlukan akses seluruh tenant" }, { status: 403 });
  }
  const user = context.user;

  try {
    const body = await request.json();
    const rawIds = Array.isArray(body.ids) ? body.ids : [];
    const ids = rawIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isSafeInteger(n) && n > 0);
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

      const scoped = await withTenantRequestContext(request, context, async (tx) => {
        const result = await tx.pelanggan.updateMany({
          where: { id: { in: ids }, deletedAt: null, tenantId: context.tenantId },
          data: { status: targetStatus },
        });
        await logAudit("update", "PelangganBulkStatus", user.id, null, {
          ids, newStatus: targetStatus, affectedRows: result.count, adminId: user.id,
          tenantId: context.tenantId,
        }, { tx, tenantId: context.tenantId });
        return result;
      });
      if (!scoped.ok) return scoped.response;
      const result = scoped.data;

      return NextResponse.json({
        success: true,
        affected: result.count,
        count: result.count,
        message: `Berhasil mengubah status ${result.count} warga menjadi ${String(targetStatus).toUpperCase()}`,
      });
    }

    if (action === "zona" || action === "reassign_zona") {
      const zonaId = Number(body.value ?? body.zonaId);
      if (!Number.isSafeInteger(zonaId) || zonaId <= 0) {
        return NextResponse.json({ error: "Zona tidak valid" }, { status: 400 });
      }

      const scoped = await withTenantRequestContext(request, context, async (tx) => {
        const zona = await tx.zona.findFirst({ where: { id: zonaId, tenantId: context.tenantId, deletedAt: null } });
        if (!zona) return null;
        let wilayah = await tx.wilayah.findFirst({ where: { zonaId, tenantId: context.tenantId } });
        if (!wilayah) {
          wilayah = await tx.wilayah.create({
            data: { nama: `Wilayah ${zona.nama}`, zonaId: zona.id, kelurahanId: zona.kelurahanId, tenantId: context.tenantId },
          });
        }
        const result = await tx.pelanggan.updateMany({
          where: { id: { in: ids }, deletedAt: null, tenantId: context.tenantId },
          data: { wilayahId: wilayah.id },
        });
        await logAudit("update", "PelangganBulkZona", user.id, null, {
          ids, newZonaId: zonaId, newWilayahId: wilayah.id, affectedRows: result.count,
          adminId: user.id, tenantId: context.tenantId,
        }, { tx, tenantId: context.tenantId });
        return result;
      });
      if (!scoped.ok) return scoped.response;
      if (!scoped.data) return NextResponse.json({ error: "Zona tidak ditemukan" }, { status: 404 });
      const result = scoped.data;

      return NextResponse.json({
        success: true,
        affected: result.count,
        count: result.count,
        message: `Berhasil memindahkan ${result.count} warga ke zona baru`,
      });
    }

    return NextResponse.json({ error: "Aksi tidak dikenali" }, { status: 400 });
  } catch (err: unknown) {
    console.error("Gagal bulk action pelanggan:", err);
    return NextResponse.json({ error: "Gagal memproses aksi massal" }, { status: 500 });
  }
}
