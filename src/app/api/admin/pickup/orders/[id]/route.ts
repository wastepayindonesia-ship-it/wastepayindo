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
import {
  computeCashPaymentSettlement,
  isCashPickupMethod,
  PICKUP_PAYMENT_METHODS,
  PICKUP_PAYMENT_STATUSES,
  PICKUP_SETORAN_STATUSES,
  PICKUP_STATUSES,
  resolveEffectiveAmount,
  resolveSetoranStatus,
} from "@/lib/pickup-helpers";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function PATCH(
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
    const orderId = Number(id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return NextResponse.json({ ok: false, error: "ID tidak valid" }, { status: 400 });
    }

    const existing = await db.pesananPickup.findUnique({
      where: { id: orderId },
    });
    assertTenantOwnership(existing, context.tenantId, "Pesanan Pickup", context.isPilot);
    if (!context.isPilot && !context.isCore && !existing.tenantId) {
      throw new TenantIsolationError(
        403,
        "Akses ditolak: Pesanan pickup bukan milik organisasi tenant Anda."
      );
    }

    const body = await request.json();
    const {
      status,
      statusBayar,
      biayaFinal,
      biayaTambahan,
      diskon,
      alasanPenyesuaianHarga,
      metodeBayarAktual,
      setoranStatus,
      jumlahDibayar,
      petugasId,
      kendaraanId,
      catatanPetugas,
      fotoSelesai,
    } = body;

    const data: Record<string, any> = {};

    if (status !== undefined) {
      if (!(PICKUP_STATUSES as readonly string[]).includes(status)) {
        return NextResponse.json({ ok: false, error: "Status pesanan tidak valid" }, { status: 400 });
      }
      data.status = status;
      if (status === "selesai" && !existing.selesaiAt) {
        data.selesaiAt = new Date();
      }
    }

    if (biayaTambahan !== undefined) {
      if (biayaTambahan === null || biayaTambahan === "") {
        data.biayaTambahan = 0;
      } else {
        const num = Number(biayaTambahan);
        if (!Number.isFinite(num) || num < 0) {
          return NextResponse.json({ ok: false, error: "Biaya tambahan tidak valid" }, { status: 400 });
        }
        data.biayaTambahan = Math.round(num);
      }
    }

    if (diskon !== undefined) {
      if (diskon === null || diskon === "") {
        data.diskon = 0;
      } else {
        const num = Number(diskon);
        if (!Number.isFinite(num) || num < 0) {
          return NextResponse.json({ ok: false, error: "Diskon tidak valid" }, { status: 400 });
        }
        data.diskon = Math.round(num);
      }
    }

    if (alasanPenyesuaianHarga !== undefined) {
      data.alasanPenyesuaianHarga = alasanPenyesuaianHarga
        ? String(alasanPenyesuaianHarga).trim()
        : null;
    }

    if (biayaFinal !== undefined) {
      if (biayaFinal === null || biayaFinal === "") {
        data.biayaFinal = null;
      } else {
        const parsedBiaya = Number(biayaFinal);
        if (!Number.isFinite(parsedBiaya) || parsedBiaya < 0) {
          return NextResponse.json({ ok: false, error: "Biaya final harus berupa angka >= 0" }, { status: 400 });
        }
        data.biayaFinal = Math.round(parsedBiaya);
      }
    }

    if (petugasId !== undefined) {
      if (petugasId === null || petugasId === "") {
        data.petugasId = null;
      } else {
        const pid = Number(petugasId);
        if (!Number.isInteger(pid) || pid <= 0) {
          return NextResponse.json({ ok: false, error: "Petugas tidak valid" }, { status: 400 });
        }
        const petugas = await db.petugas.findUnique({ where: { id: pid } });
        assertTenantOwnership(petugas, context.tenantId, "Petugas", context.isPilot);
        data.petugasId = pid;
      }
    }

    if (kendaraanId !== undefined) {
      if (kendaraanId === null || kendaraanId === "") {
        data.kendaraanId = null;
      } else {
        const kid = Number(kendaraanId);
        if (!Number.isInteger(kid) || kid <= 0) {
          return NextResponse.json({ ok: false, error: "Kendaraan tidak valid" }, { status: 400 });
        }
        const kendaraan = await db.kendaraan.findUnique({ where: { id: kid } });
        assertTenantOwnership(kendaraan, context.tenantId, "Kendaraan", context.isPilot);
        data.kendaraanId = kid;
      }
    }

    if (catatanPetugas !== undefined) {
      data.catatanPetugas = catatanPetugas ? String(catatanPetugas).trim() : null;
    }
    if (fotoSelesai !== undefined) {
      data.fotoSelesai = fotoSelesai || null;
    }

    if (metodeBayarAktual !== undefined && metodeBayarAktual !== null && metodeBayarAktual !== "") {
      if (!(PICKUP_PAYMENT_METHODS as readonly string[]).includes(metodeBayarAktual)) {
        return NextResponse.json({ ok: false, error: "Metode bayar aktual tidak valid" }, { status: 400 });
      }
      data.metodeBayarAktual = metodeBayarAktual;
    }

    if (statusBayar !== undefined) {
      if (!(PICKUP_PAYMENT_STATUSES as readonly string[]).includes(statusBayar)) {
        return NextResponse.json({ ok: false, error: "Status bayar tidak valid" }, { status: 400 });
      }
      data.statusBayar = statusBayar;
    }

    if (setoranStatus !== undefined && setoranStatus !== null && setoranStatus !== "") {
      if (!(PICKUP_SETORAN_STATUSES as readonly string[]).includes(setoranStatus)) {
        return NextResponse.json({ ok: false, error: "Status setoran tidak valid" }, { status: 400 });
      }
    }

    // Rekonsiliasi Cash Register fields (metode efektif, status lunas, kembalian, setoran)
    const nextStatusBayar = data.statusBayar ?? existing.statusBayar;
    const nextMetodeAktual =
      data.metodeBayarAktual ?? existing.metodeBayarAktual ?? existing.metodeBayar;
    const nextEffectiveAmount = resolveEffectiveAmount({
      estimasiBiaya: existing.estimasiBiaya,
      biayaFinal: data.biayaFinal !== undefined ? data.biayaFinal : existing.biayaFinal,
    });

    if (nextStatusBayar === "lunas") {
      if (!existing.verifiedPaymentAt) {
        data.verifiedPaymentAt = new Date();
        data.verifiedPaymentById = context.user.id;
      }
      if (!data.metodeBayarAktual && !existing.metodeBayarAktual) {
        data.metodeBayarAktual = existing.metodeBayar;
      }

      if (jumlahDibayar !== undefined) {
        if (jumlahDibayar === null || jumlahDibayar === "") {
          data.jumlahDibayar = null;
          data.kembalian = null;
        } else {
          const paid = Number(jumlahDibayar);
          if (!Number.isFinite(paid) || paid < 0) {
            return NextResponse.json({ ok: false, error: "Nominal dibayar tidak valid" }, { status: 400 });
          }
          const settlement = computeCashPaymentSettlement(nextEffectiveAmount, paid);
          if (isCashPickupMethod(nextMetodeAktual) && !settlement.cukup) {
            return NextResponse.json(
              {
                ok: false,
                error: `Nominal tunai diterima (Rp ${settlement.jumlahDibayar.toLocaleString(
                  "id-ID"
                )}) lebih kecil dari tagihan (Rp ${settlement.billAmount.toLocaleString("id-ID")})`,
              },
              { status: 400 }
            );
          }
          data.jumlahDibayar = settlement.jumlahDibayar;
          data.kembalian = settlement.kembalian;
        }
      }

      const resolvedSetoran = resolveSetoranStatus(
        nextMetodeAktual,
        nextStatusBayar,
        setoranStatus !== undefined ? setoranStatus : existing.setoranStatus
      );
      data.setoranStatus = resolvedSetoran;

      if (resolvedSetoran === "sudah_disetor" && !existing.cashSettledAt) {
        data.cashSettledAt = new Date();
        data.cashSettledById = context.user.id;
      } else if (resolvedSetoran !== "sudah_disetor") {
        data.cashSettledAt = null;
        data.cashSettledById = null;
      }
    } else {
      data.setoranStatus = "belum_disetor";
      data.verifiedPaymentAt = null;
      data.verifiedPaymentById = null;
      data.cashSettledAt = null;
      data.cashSettledById = null;
      if (jumlahDibayar === null || jumlahDibayar === "") {
        data.jumlahDibayar = null;
        data.kembalian = null;
      }
    }

    const updated = await db.pesananPickup.update({
      where: { id: orderId },
      data,
      include: {
        kategoriPickup: true,
        petugas: { select: { id: true, nama: true, noTelepon: true } },
        kendaraan: { select: { id: true, nama: true, jenis: true, platNomor: true } },
      },
    });

    await logAudit(
      "update",
      "PesananPickup",
      updated.id,
      {
        status: existing.status,
        statusBayar: existing.statusBayar,
        setoranStatus: existing.setoranStatus,
        biayaFinal: existing.biayaFinal,
        petugasId: existing.petugasId,
        kendaraanId: existing.kendaraanId,
      },
      {
        status: updated.status,
        statusBayar: updated.statusBayar,
        setoranStatus: updated.setoranStatus,
        biayaFinal: updated.biayaFinal,
        metodeBayarAktual: updated.metodeBayarAktual,
        petugasId: updated.petugasId,
        kendaraanId: updated.kendaraanId,
      }
    );

    return NextResponse.json(
      { ok: true, message: "Pesanan pickup berhasil diperbarui", data: updated },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error updating pickup order:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memperbarui pesanan pickup" },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
