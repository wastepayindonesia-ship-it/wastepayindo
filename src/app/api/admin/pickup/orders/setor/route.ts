import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import {
  buildTenantFilter,
  handleTenantError,
  requireTenantContext,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";
import { isCashPickupMethod, resolveEffectiveAmount, resolveEffectivePaymentMethod } from "@/lib/pickup-helpers";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

/**
 * POST /api/admin/pickup/orders/setor
 * Verifikasi setoran uang tunai COD/loket dari driver ke laci Cash Register kasir.
 */
export async function POST(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "kasir");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;
    const session = context.user;

    const body = await request.json();
    const { orderIds, petugasId, catatan } = body;

    const tenantFilter = context.isCore
      ? {}
      : buildTenantFilter(context.tenantId, context.isPilot);

    const where: Record<string, any> = {
      ...tenantFilter,
      status: { not: "dibatalkan" },
      statusBayar: "lunas",
      setoranStatus: "belum_disetor",
    };

    if (Array.isArray(orderIds) && orderIds.length > 0) {
      const cleanIds = orderIds
        .map((id: unknown) => Number(id))
        .filter((id: number) => Number.isInteger(id) && id > 0);
      if (cleanIds.length === 0) {
        return NextResponse.json(
          { ok: false, error: "Daftar orderIds tidak valid" },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      where.id = { in: cleanIds };
    } else if (petugasId !== undefined) {
      if (petugasId === null || petugasId === "unassigned") {
        where.petugasId = null;
      } else {
        const pid = Number(petugasId);
        if (!Number.isInteger(pid) || pid <= 0) {
          return NextResponse.json(
            { ok: false, error: "ID petugas tidak valid" },
            { status: 400, headers: buildCorsHeaders(request) }
          );
        }
        where.petugasId = pid;
      }
    } else {
      return NextResponse.json(
        { ok: false, error: "Pilih orderIds atau petugasId yang akan disetorkan" },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const candidates = await db.pesananPickup.findMany({
      where,
      select: {
        id: true,
        noOrder: true,
        metodeBayar: true,
        metodeBayarAktual: true,
        estimasiBiaya: true,
        biayaFinal: true,
        catatanPetugas: true,
      },
    });

    const cashCandidates = candidates.filter((o) =>
      isCashPickupMethod(resolveEffectivePaymentMethod(o))
    );

    if (cashCandidates.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Tidak ada transaksi tunai/COD yang menunggu setoran pada pilihan ini" },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const now = new Date();
    const cleanNote = catatan ? String(catatan).trim() : "";
    const targetIds = cashCandidates.map((c) => c.id);
    const totalNominal = cashCandidates.reduce((s, o) => s + resolveEffectiveAmount(o), 0);

    const settledResult = await db.$transaction(async (tx) => {
      const res = await tx.pesananPickup.updateMany({
        where: {
          ...tenantFilter,
          id: { in: targetIds },
          status: { not: "dibatalkan" },
          statusBayar: "lunas",
          setoranStatus: "belum_disetor",
        },
        data: {
          setoranStatus: "sudah_disetor",
          cashSettledAt: now,
          cashSettledById: session.id,
        },
      });

      if (res.count === 0) {
        return { conflict: true, count: 0 };
      }

      if (cleanNote && res.count === targetIds.length) {
        for (const item of cashCandidates) {
          const updatedNote = item.catatanPetugas
            ? `${item.catatanPetugas} | [Setor Kasir ${session.nama}: ${cleanNote}]`
            : `[Setor Kasir ${session.nama}: ${cleanNote}]`;
          await tx.pesananPickup.update({
            where: { id: item.id },
            data: { catatanPetugas: updatedNote },
          });
        }
      }
      return { conflict: res.count !== targetIds.length, count: res.count };
    });

    if (settledResult.count === 0) {
      return NextResponse.json(
        { ok: false, error: "Setoran sudah diverifikasi oleh kasir lain atau status berubah." },
        { status: 409, headers: buildCorsHeaders(request) }
      );
    }

    await logAudit(
      "update",
      "PesananPickup",
      targetIds[0],
      { setoranStatus: "belum_disetor", count: targetIds.length },
      {
        setoranStatus: "sudah_disetor",
        orderIds: targetIds,
        noOrders: cashCandidates.map((c) => c.noOrder),
        totalNominal,
        settledBy: session.nama,
        catatan: cleanNote || undefined,
      }
    );

    return NextResponse.json(
      {
        ok: true,
        message: `Berhasil memverifikasi setoran ${cashCandidates.length} order (Rp ${totalNominal.toLocaleString(
          "id-ID"
        )}) ke laci kasir.`,
        settledCount: cashCandidates.length,
        totalNominal,
        orderIds: targetIds,
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error settling pickup COD cash:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memproses setoran tunai pickup" },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
