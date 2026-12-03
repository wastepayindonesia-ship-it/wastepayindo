import { NextResponse } from "next/server";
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
import {
  calculatePickupCashRegister,
  csvEscape,
  getWibDateRangeBounds,
  PICKUP_PAYMENT_METHODS,
  PICKUP_PAYMENT_STATUSES,
  PICKUP_SETORAN_STATUSES,
  PICKUP_STATUSES,
  resolveEffectiveAmount,
  resolveEffectivePaymentMethod,
} from "@/lib/pickup-helpers";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function GET(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "kasir");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status")?.trim() || "";
    const statusBayar = searchParams.get("statusBayar")?.trim() || "";
    const metodeBayar = searchParams.get("metodeBayar")?.trim() || "";
    const setoranStatus = searchParams.get("setoranStatus")?.trim() || "";
    const petugasIdParam = searchParams.get("petugasId")?.trim() || "";
    const dateFrom = searchParams.get("dateFrom")?.trim() || "";
    const dateTo = searchParams.get("dateTo")?.trim() || "";
    const search = searchParams.get("search")?.trim() || "";

    const tenantFilter = context.isCore
      ? {}
      : buildTenantFilter(context.tenantId, context.isPilot);

    const where: Record<string, any> = { ...tenantFilter };
    const wibRange = getWibDateRangeBounds(dateFrom, dateTo);
    if (wibRange) {
      where.tanggalJemput = wibRange;
    }

    if (search) {
      where.OR = [
        { noOrder: { contains: search, mode: "insensitive" } },
        { namaPemesan: { contains: search, mode: "insensitive" } },
        { noTelepon: { contains: search, mode: "insensitive" } },
        { alamat: { contains: search, mode: "insensitive" } },
      ];
    }

    if (status && status !== "semua" && (PICKUP_STATUSES as readonly string[]).includes(status)) {
      where.status = status;
    }
    if (
      statusBayar &&
      statusBayar !== "semua" &&
      (PICKUP_PAYMENT_STATUSES as readonly string[]).includes(statusBayar)
    ) {
      where.statusBayar = statusBayar;
    }
    if (
      metodeBayar &&
      metodeBayar !== "semua" &&
      (PICKUP_PAYMENT_METHODS as readonly string[]).includes(metodeBayar)
    ) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            { metodeBayarAktual: metodeBayar },
            { AND: [{ metodeBayarAktual: null }, { metodeBayar }] },
          ],
        },
      ];
    }
    if (
      setoranStatus &&
      setoranStatus !== "semua" &&
      (PICKUP_SETORAN_STATUSES as readonly string[]).includes(setoranStatus)
    ) {
      where.setoranStatus = setoranStatus;
    }
    if (petugasIdParam && petugasIdParam !== "semua") {
      if (petugasIdParam === "unassigned") {
        where.petugasId = null;
      } else {
        const pid = Number(petugasIdParam);
        if (Number.isInteger(pid) && pid > 0) where.petugasId = pid;
      }
    }

    const orders = await db.pesananPickup.findMany({
      where,
      orderBy: [{ tanggalJemput: "desc" }, { createdAt: "desc" }],
      take: 2000,
      include: {
        kategoriPickup: { select: { nama: true } },
        petugas: { select: { id: true, nama: true } },
        kendaraan: { select: { nama: true, platNomor: true } },
      },
    });

    const summary = calculatePickupCashRegister(orders);

    const rows: (string | number | null | undefined)[][] = [];
    rows.push(["REKAPITULASI PICKUP SEKALI ANGKUT & CASH REGISTER"]);
    rows.push([`Mitra: ${context.tenant.branding?.namaMitra || context.tenant.namaMitra}`]);
    rows.push([`Periode Jadwal: ${dateFrom || "Awal"} s/d ${dateTo || "Sekarang"}`]);
    rows.push([`Diekspor pada: ${new Date().toISOString()}`]);
    rows.push([]);
    rows.push(["=== RINGKASAN CASH REGISTER ==="]);
    rows.push(["Total Pesanan", summary.totalOrder]);
    rows.push(["Omzet Aktif (Non-Batal)", summary.grossOrderNonBatal]);
    rows.push(["Nilai Pesanan Dibatalkan", summary.nilaiDibatalkan]);
    rows.push(["Total Kas Diterima (Lunas)", summary.totalLunas]);
    rows.push(["Tunai Masuk Laci Kasir (Sudah Setor)", summary.tunaiDiLaciKasir]);
    rows.push(["COD di Driver (Belum Setor)", summary.tunaiDiDriverBelumSetor]);
    rows.push(["Non-Tunai (QRIS/Transfer/Gateway)", summary.totalNonTunai]);
    rows.push(["Piutang (Belum Bayar)", summary.totalPiutang]);
    rows.push(["Selisih Penyesuaian Tarif (Final - Estimasi)", summary.selisihPenyesuaianTarif]);
    rows.push([]);
    rows.push([
      "No Order",
      "Tanggal Jemput",
      "Shift",
      "Status Order",
      "Kategori",
      "Muatan",
      "Nama Pemesan",
      "No WA",
      "Alamat",
      "Kelurahan",
      "Kecamatan",
      "Estimasi Biaya",
      "Tambahan",
      "Diskon",
      "Biaya Final",
      "Tagihan Efektif",
      "Metode Awal",
      "Metode Aktual",
      "Status Bayar",
      "Status Cash Register",
      "Uang Dibayar",
      "Kembalian",
      "Driver",
      "Armada",
      "Teruskan Terakhir",
    ]);

    for (const o of orders) {
      rows.push([
        o.noOrder,
        new Date(o.tanggalJemput).toISOString().slice(0, 10),
        o.waktuJemput || "fleksibel",
        o.status,
        o.kategoriPickup?.nama || "",
        o.estimasiMuatan,
        o.namaPemesan,
        o.noTelepon,
        o.alamat,
        o.kelurahan || "",
        o.kecamatan || "",
        o.estimasiBiaya,
        o.biayaTambahan ?? 0,
        o.diskon ?? 0,
        o.biayaFinal ?? "",
        resolveEffectiveAmount(o),
        o.metodeBayar,
        resolveEffectivePaymentMethod(o),
        o.statusBayar,
        o.setoranStatus || "belum_disetor",
        o.jumlahDibayar ?? "",
        o.kembalian ?? "",
        o.petugas?.nama || "",
        o.kendaraan ? `${o.kendaraan.nama} (${o.kendaraan.platNomor || "-"})` : "",
        o.lastForwardedTo || "",
      ]);
    }

    const csvContent =
      "\uFEFF" + rows.map((r) => r.map((cell) => csvEscape(cell)).join(",")).join("\r\n");

    const fileSuffix = dateFrom || new Date().toISOString().slice(0, 10);
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        ...buildCorsHeaders(request),
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="pickup-insidental-${fileSuffix}.csv"`,
      },
    });
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error exporting pickup orders:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal mengekspor data pickup insidental." },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
