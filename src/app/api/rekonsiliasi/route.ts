import { NextResponse } from "next/server";
import {
  buildTenantFilter,
  handleTenantError,
  requireTenantContext,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  getWibDateRangeBounds,
  isCashPickupMethod,
  resolveEffectiveAmount,
  resolveEffectivePaymentMethod,
} from "@/lib/pickup-helpers";

function getTodayWibDateStr(): string {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return nowWib.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;

    const tenantFilter = context.isCore
      ? {}
      : buildTenantFilter(context.tenantId, context.isPilot);

    const rekonsiliasi = await db.rekonsiliasi.findMany({
      where: tenantFilter,
      orderBy: { tanggal: "desc" },
      take: 30,
      include: {
        user: { select: { id: true, nama: true } },
      },
    });

    return NextResponse.json(rekonsiliasi);
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    return NextResponse.json({ error: "Gagal memuat data rekonsiliasi" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;
    const user = context.user;

    const body = await request.json();
    const { totalTunaiFisik, catatan } = body;

    const todayWib = getTodayWibDateStr();
    const bounds = getWibDateRangeBounds(todayWib, todayWib);
    const todayStart = bounds?.gte ?? new Date(new Date().setHours(0, 0, 0, 0));
    const todayEnd = bounds?.lt ?? new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

    const tenantFilter = context.isCore
      ? {}
      : buildTenantFilter(context.tenantId, context.isPilot);

    const [pemasukanAgg, pengeluaranAgg, tunaiAgg, pickupPaidToday, pickupPendingDriver] =
      await Promise.all([
        db.pembayaran.aggregate({
          where: {
            ...tenantFilter,
            tanggal: { gte: todayStart, lt: todayEnd },
            status: "terverifikasi",
          },
          _sum: { jumlah: true },
        }),
        db.pengeluaran.aggregate({
          where: {
            ...tenantFilter,
            tanggal: { gte: todayStart, lt: todayEnd },
          },
          _sum: { jumlah: true },
        }),
        db.pembayaran.aggregate({
          where: {
            ...tenantFilter,
            tanggal: { gte: todayStart, lt: todayEnd },
            metode: "tunai",
            status: "terverifikasi",
          },
          _sum: { jumlah: true },
        }),
        db.pesananPickup.findMany({
          where: {
            ...tenantFilter,
            status: { not: "dibatalkan" },
            statusBayar: "lunas",
            OR: [
              { cashSettledAt: { gte: todayStart, lt: todayEnd } },
              {
                setoranStatus: "non_tunai",
                verifiedPaymentAt: { gte: todayStart, lt: todayEnd },
              },
            ],
          },
          select: {
            id: true,
            estimasiBiaya: true,
            biayaFinal: true,
            metodeBayar: true,
            metodeBayarAktual: true,
            setoranStatus: true,
            cashSettledAt: true,
            verifiedPaymentAt: true,
          },
        }),
        db.pesananPickup.findMany({
          where: {
            ...tenantFilter,
            status: { not: "dibatalkan" },
            statusBayar: "lunas",
            setoranStatus: "belum_disetor",
          },
          select: {
            id: true,
            estimasiBiaya: true,
            biayaFinal: true,
            metodeBayar: true,
            metodeBayarAktual: true,
          },
        }),
      ]);

    let pickupTunaiDisetor = 0;
    let pickupNonTunai = 0;
    for (const o of pickupPaidToday) {
      const amount = resolveEffectiveAmount(o);
      if (o.setoranStatus === "sudah_disetor" && o.cashSettledAt) {
        pickupTunaiDisetor += amount;
      } else if (o.setoranStatus === "non_tunai") {
        pickupNonTunai += amount;
      }
    }

    const pickupTunaiDiDriver = pickupPendingDriver
      .filter((o) => isCashPickupMethod(resolveEffectivePaymentMethod(o)))
      .reduce((sum, o) => sum + resolveEffectiveAmount(o), 0);

    const totalPemasukan = (pemasukanAgg._sum.jumlah || 0) + pickupTunaiDisetor + pickupNonTunai;
    const totalPengeluaran = pengeluaranAgg._sum.jumlah || 0;
    const totalTunaiSistem = (tunaiAgg._sum.jumlah || 0) + pickupTunaiDisetor;

    const fisik = totalTunaiFisik !== undefined ? parseFloat(totalTunaiFisik) : null;
    const selisih = fisik !== null && Number.isFinite(fisik) ? totalTunaiSistem - fisik : null;

    const pickupNote =
      pickupTunaiDisetor > 0 || pickupNonTunai > 0 || pickupTunaiDiDriver > 0
        ? `[Pickup Insidental: Tunai Disetor Rp ${pickupTunaiDisetor.toLocaleString(
            "id-ID"
          )}, Non-Tunai Rp ${pickupNonTunai.toLocaleString(
            "id-ID"
          )}, COD Belum Setor Driver Rp ${pickupTunaiDiDriver.toLocaleString("id-ID")}]`
        : "";
    const finalCatatan = [catatan ? String(catatan).trim() : "", pickupNote]
      .filter(Boolean)
      .join(" ");

    const rekonsiliasi = await db.rekonsiliasi.create({
      data: {
        totalPemasukan,
        totalPengeluaran,
        totalTunaiSistem,
        totalTunaiFisik: fisik,
        selisih,
        catatan: finalCatatan || null,
        userId: user.id,
        tenantId: context.tenantId,
      },
    });

    return NextResponse.json(
      {
        ...rekonsiliasi,
        pickupBreakdown: {
          pickupTunaiDisetor,
          pickupNonTunai,
          pickupTunaiDiDriver,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    return NextResponse.json({ error: "Gagal membuat rekonsiliasi" }, { status: 500 });
  }
}
