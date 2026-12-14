import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import {
  assertTenantOwnership,
  buildTenantFilter,
  handleTenantError,
  requireTenantContext,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";
import {
  PICKUP_PAYMENT_METHODS,
  PICKUP_PAYMENT_STATUSES,
  resolveSetoranStatus,
} from "@/lib/pickup-helpers";

export const dynamic = "force-dynamic";

const DRIVER_ALLOWED_STATUSES = ["otw", "dijemput", "selesai"] as const;

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function POST(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "petugas");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;
    const session = context.user;

    const body = await request.json();
    const { orderId, status, catatanPetugas, fotoSelesai, statusBayar, metodeBayarAktual, biayaFinal } = body;

    if (!orderId || !status) {
      return NextResponse.json(
        { ok: false, error: "Order ID dan status wajib disertakan" },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    if (!(DRIVER_ALLOWED_STATUSES as readonly string[]).includes(status)) {
      return NextResponse.json(
        { ok: false, error: "Status tugas driver tidak valid" },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const order = await db.pesananPickup.findUnique({
      where: { id: Number(orderId) },
    });

    assertTenantOwnership(order, context.tenantId, "Pesanan Penjemputan", context.isPilot);
    if (!context.isPilot && !context.isCore && !order.tenantId) {
      throw new TenantIsolationError(
        403,
        "Akses ditolak: Pesanan penjemputan bukan milik tenant Anda."
      );
    }

    if (order.status === "dibatalkan") {
      return NextResponse.json(
        { ok: false, error: "Pesanan yang sudah dibatalkan tidak dapat diperbarui oleh driver." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    if (session.role !== "admin" && session.role !== "superadmin") {
      const petugas = await db.petugas.findFirst({
        where: {
          userId: session.id,
          aktif: true,
          deletedAt: null,
          ...buildTenantFilter(context.tenantId, context.isPilot),
        },
        select: { id: true },
      });

      if (!petugas || order.petugasId !== petugas.id) {
        return NextResponse.json(
          { ok: false, error: "Akses ditolak: Tugas ini bukan penugasan Anda." },
          { status: 403, headers: buildCorsHeaders(request) }
        );
      }
    }

    const data: Record<string, any> = { status };
    if (catatanPetugas !== undefined) {
      data.catatanPetugas = catatanPetugas ? String(catatanPetugas).trim() : null;
    }
    if (fotoSelesai !== undefined) {
      data.fotoSelesai = fotoSelesai || null;
    }

    if (biayaFinal !== undefined && biayaFinal !== null && biayaFinal !== "") {
      const parsedBiaya = Number(biayaFinal);
      if (!Number.isFinite(parsedBiaya) || parsedBiaya < 0) {
        return NextResponse.json(
          { ok: false, error: "Biaya final tidak valid" },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      data.biayaFinal = Math.round(parsedBiaya);
    }

    if (metodeBayarAktual !== undefined && metodeBayarAktual !== null && metodeBayarAktual !== "") {
      if (!(PICKUP_PAYMENT_METHODS as readonly string[]).includes(metodeBayarAktual)) {
        return NextResponse.json(
          { ok: false, error: "Metode bayar tidak valid" },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      data.metodeBayarAktual = metodeBayarAktual;
    }

    if (statusBayar !== undefined) {
      if (!(PICKUP_PAYMENT_STATUSES as readonly string[]).includes(statusBayar)) {
        return NextResponse.json(
          { ok: false, error: "Status bayar tidak valid" },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      data.statusBayar = statusBayar;
    }

    if (status === "selesai" && !order.selesaiAt) {
      data.selesaiAt = new Date();
    }

    const nextStatusBayar = data.statusBayar ?? order.statusBayar;
    const nextMetodeAktual = data.metodeBayarAktual ?? order.metodeBayarAktual ?? order.metodeBayar;

    if (nextStatusBayar === "lunas") {
      if (order.statusBayar !== "lunas") {
        data.verifiedPaymentAt = new Date();
        data.verifiedPaymentById = session.id;
      }
      data.setoranStatus = resolveSetoranStatus(
        nextMetodeAktual,
        nextStatusBayar,
        order.setoranStatus
      );
      if (data.setoranStatus !== "sudah_disetor") {
        data.cashSettledAt = null;
        data.cashSettledById = null;
      }
      if (!data.metodeBayarAktual && !order.metodeBayarAktual) {
        data.metodeBayarAktual = order.metodeBayar;
      }
    }

    const updated = await db.pesananPickup.update({
      where: { id: Number(orderId) },
      data,
    });

    await logAudit(
      "update",
      "PesananPickup",
      updated.id,
      { status: order.status, statusBayar: order.statusBayar, biayaFinal: order.biayaFinal },
      { status: updated.status, statusBayar: updated.statusBayar, biayaFinal: updated.biayaFinal }
    );

    return NextResponse.json(
      {
        ok: true,
        message:
          status === "selesai"
            ? "Tugas penjemputan berhasil diselesaikan!"
            : "Status perjalanan diperbarui.",
        data: updated,
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error completing pickup task:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memperbarui status tugas" },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
