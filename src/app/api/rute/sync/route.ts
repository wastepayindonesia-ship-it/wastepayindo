import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sinkronkanPelangganRute, sinkronkanSemuaRute } from "@/lib/rute-sync";
import { checkSchemaReadiness } from "@/lib/db-patch";
import {
  requireTenantContext,
  withTenantWhere,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

/**
 * POST /api/rute/sync — sinkronkan pelanggan ke jadwal untuk rute aktif.
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant dan memanggil `sinkronkanSemuaRute()`
 * yang memproses rute **seluruh tenant** dalam satu request milik satu tenant.
 * Kini tenant berasal dari konteks otorisasi dan seluruh rute yang diproses
 * dibatasi ke tenant tersebut.
 */
export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  const scope = { tenantId: context.tenantId, isPilot: context.isPilot };

  try {
    await checkSchemaReadiness();

    let body: { ruteId?: unknown } = {};
    try {
      body = await request.json();
    } catch {
      // body opsional
    }

    if (body.ruteId) {
      const ruteId = parseInt(String(body.ruteId), 10);
      if (isNaN(ruteId)) {
        return NextResponse.json({ error: "ID rute tidak valid" }, { status: 400 });
      }

      const owned = await prisma.rute.findFirst({
        where: withTenantWhere({ id: ruteId }, scope),
        select: { id: true },
      });
      if (!owned) {
        return NextResponse.json({ error: "Rute tidak ditemukan" }, { status: 404 });
      }

      const result = await sinkronkanPelangganRute(ruteId, scope);
      return NextResponse.json(result);
    }

    // Tanpa ruteId: sinkronkan seluruh rute aktif **milik tenant ini**.
    const result = await sinkronkanSemuaRute(scope);
    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("POST /api/rute/sync fatal error:", err);
    return NextResponse.json({ error: "Gagal menyinkronkan rute pelanggan" }, { status: 500 });
  }
}
