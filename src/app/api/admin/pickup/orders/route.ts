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
  calculatePickupCashRegister,
  computeCashPaymentSettlement,
  getWibDateRangeBounds,
  isCashPickupMethod,
  PICKUP_STATUSES,
  PICKUP_PAYMENT_STATUSES,
  PICKUP_PAYMENT_METHODS,
  PICKUP_SETORAN_STATUSES,
  resolveSetoranStatus,
} from "@/lib/pickup-helpers";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function GET(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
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

    const rawLimit = Number(searchParams.get("limit"));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 24;
    const rawPage = Number(searchParams.get("page"));
    const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
    const skip = (page - 1) * limit;

    const tenantFilter = context.isCore
      ? {}
      : buildTenantFilter(context.tenantId, context.isPilot);

    // Scope dasar untuk Cash Register Summary (periode tanggal + pencarian, TANPA dipotong tab status/pagination)
    const baseWhere: Record<string, any> = { ...tenantFilter };

    const wibRange = getWibDateRangeBounds(dateFrom, dateTo);
    if (wibRange) {
      baseWhere.tanggalJemput = wibRange;
    }

    if (search) {
      baseWhere.OR = [
        { noOrder: { contains: search, mode: "insensitive" } },
        { namaPemesan: { contains: search, mode: "insensitive" } },
        { noTelepon: { contains: search, mode: "insensitive" } },
        { alamat: { contains: search, mode: "insensitive" } },
      ];
    }

    // Scope tabel/kartu (menambahkan filter tab status, pembayaran, setoran, petugas)
    const listWhere: Record<string, any> = { ...baseWhere };

    if (status && status !== "semua" && (PICKUP_STATUSES as readonly string[]).includes(status)) {
      listWhere.status = status;
    }

    if (
      statusBayar &&
      statusBayar !== "semua" &&
      (PICKUP_PAYMENT_STATUSES as readonly string[]).includes(statusBayar)
    ) {
      listWhere.statusBayar = statusBayar;
    }

    if (
      metodeBayar &&
      metodeBayar !== "semua" &&
      (PICKUP_PAYMENT_METHODS as readonly string[]).includes(metodeBayar)
    ) {
      listWhere.AND = [
        ...(Array.isArray(listWhere.AND) ? listWhere.AND : []),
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
      listWhere.setoranStatus = setoranStatus;
    }

    if (petugasIdParam && petugasIdParam !== "semua") {
      if (petugasIdParam === "unassigned") {
        listWhere.petugasId = null;
      } else {
        const pid = Number(petugasIdParam);
        if (Number.isInteger(pid) && pid > 0) {
          listWhere.petugasId = pid;
        }
      }
    }

    const [total, orders, allPeriodOrders] = await Promise.all([
      db.pesananPickup.count({ where: listWhere }),
      db.pesananPickup.findMany({
        where: listWhere,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          kategoriPickup: true,
          petugas: {
            select: { id: true, nama: true, noTelepon: true },
          },
          kendaraan: {
            select: { id: true, nama: true, jenis: true, platNomor: true },
          },
        },
      }),
      db.pesananPickup.findMany({
        where: baseWhere,
        select: {
          id: true,
          noOrder: true,
          namaPemesan: true,
          status: true,
          statusBayar: true,
          metodeBayar: true,
          metodeBayarAktual: true,
          setoranStatus: true,
          estimasiBiaya: true,
          biayaFinal: true,
          biayaTambahan: true,
          diskon: true,
          jumlahDibayar: true,
          kembalian: true,
          petugasId: true,
          petugas: { select: { id: true, nama: true } },
          tanggalJemput: true,
        },
      }),
    ]);

    const summary = calculatePickupCashRegister(allPeriodOrders);

    return NextResponse.json(
      {
        ok: true,
        data: orders,
        summary,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error fetching admin pickup orders:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil data pesanan pickup." },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}

export async function POST(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;

    const body = await request.json();
    const {
      namaPemesan,
      noTelepon,
      alamat,
      patokan,
      kelurahan,
      kecamatan,
      kategoriPickupId,
      estimasiMuatan,
      jumlahUnit,
      tanggalJemput,
      waktuJemput,
      metodeBayar,
      statusBayar,
      setoranStatus,
      biayaFinal,
      jumlahDibayar,
      petugasId,
      kendaraanId,
      catatanPetugas,
    } = body;

    if (!namaPemesan || !noTelepon || !alamat || !kategoriPickupId || !tanggalJemput) {
      return NextResponse.json(
        { ok: false, error: "Nama, No WhatsApp, Alamat, Kategori, dan Tanggal Jemput wajib diisi." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const kategori = await db.kategoriPickup.findUnique({
      where: { id: Number(kategoriPickupId) },
    });
    assertTenantOwnership(kategori, context.tenantId, "Kategori Pickup", context.isPilot);
    if (!context.isPilot && !context.isCore && !kategori.tenantId) {
      throw new TenantIsolationError(403, "Akses ditolak: Kategori pickup bukan milik tenant Anda.");
    }

    const parsedTanggal = new Date(tanggalJemput);
    if (Number.isNaN(parsedTanggal.getTime())) {
      return NextResponse.json(
        { ok: false, error: "Tanggal penjemputan tidak valid." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const units = Math.max(1, Number(jumlahUnit) || 1);
    let estimasiBiaya = kategori.tarifDasar;
    if (kategori.tarifPerUnit && units > 1) {
      estimasiBiaya += (units - 1) * kategori.tarifPerUnit;
    }

    const parsedBiayaFinal =
      biayaFinal !== undefined && biayaFinal !== null && biayaFinal !== ""
        ? Number(biayaFinal)
        : null;
    if (parsedBiayaFinal !== null && (!Number.isFinite(parsedBiayaFinal) || parsedBiayaFinal < 0)) {
      return NextResponse.json(
        { ok: false, error: "Biaya final tidak valid." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    let assignedPetugasId: number | null = null;
    if (petugasId !== undefined && petugasId !== null && petugasId !== "") {
      const pid = Number(petugasId);
      if (!Number.isInteger(pid) || pid <= 0) {
        return NextResponse.json(
          { ok: false, error: "Petugas tidak valid." },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      const petugas = await db.petugas.findUnique({ where: { id: pid } });
      assertTenantOwnership(petugas, context.tenantId, "Petugas", context.isPilot);
      if (!context.isPilot && !context.isCore && !petugas.tenantId) {
        throw new TenantIsolationError(403, "Akses ditolak: Petugas bukan milik tenant Anda.");
      }
      assignedPetugasId = pid;
    }

    let assignedKendaraanId: number | null = null;
    if (kendaraanId !== undefined && kendaraanId !== null && kendaraanId !== "") {
      const kid = Number(kendaraanId);
      if (!Number.isInteger(kid) || kid <= 0) {
        return NextResponse.json(
          { ok: false, error: "Kendaraan tidak valid." },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      const kendaraan = await db.kendaraan.findUnique({ where: { id: kid } });
      assertTenantOwnership(kendaraan, context.tenantId, "Kendaraan", context.isPilot);
      if (!context.isPilot && !context.isCore && !kendaraan.tenantId) {
        throw new TenantIsolationError(403, "Akses ditolak: Kendaraan bukan milik tenant Anda.");
      }
      assignedKendaraanId = kid;
    }

    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate()
    ).padStart(2, "0")}`;
    let noOrder = `PKP/${ymd}/${Math.floor(1000 + Math.random() * 9000)}`;
    while (await db.pesananPickup.findUnique({ where: { noOrder } })) {
      noOrder = `PKP/${ymd}/${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const safeMetode = (PICKUP_PAYMENT_METHODS as readonly string[]).includes(metodeBayar)
      ? metodeBayar
      : "cod";
    const safeStatusBayar = statusBayar === "lunas" ? "lunas" : "belum_bayar";
    const safeSetoran = resolveSetoranStatus(safeMetode, safeStatusBayar, setoranStatus);

    const billAmount = parsedBiayaFinal ?? estimasiBiaya;
    let paidNum: number | null = null;
    let kembalian: number | null = null;

    if (jumlahDibayar !== undefined && jumlahDibayar !== null && jumlahDibayar !== "") {
      const parsedPaid = Number(jumlahDibayar);
      if (!Number.isFinite(parsedPaid) || parsedPaid < 0) {
        return NextResponse.json(
          { ok: false, error: "Nominal dibayar tidak valid." },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      const settlement = computeCashPaymentSettlement(billAmount, parsedPaid);
      if (safeStatusBayar === "lunas" && isCashPickupMethod(safeMetode) && !settlement.cukup) {
        return NextResponse.json(
          {
            ok: false,
            error: `Nominal tunai diterima (Rp ${settlement.jumlahDibayar.toLocaleString(
              "id-ID"
            )}) lebih kecil dari tagihan (Rp ${settlement.billAmount.toLocaleString("id-ID")})`,
          },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      paidNum = settlement.jumlahDibayar;
      kembalian = safeStatusBayar === "lunas" ? settlement.kembalian : null;
    }

    const created = await db.pesananPickup.create({
      data: {
        noOrder,
        namaPemesan: String(namaPemesan).trim(),
        noTelepon: String(noTelepon).trim(),
        alamat: String(alamat).trim(),
        patokan: patokan ? String(patokan).trim() : null,
        kelurahan: kelurahan ? String(kelurahan).trim() : null,
        kecamatan: kecamatan ? String(kecamatan).trim() : null,
        kategoriPickupId: kategori.id,
        estimasiMuatan: estimasiMuatan
          ? String(estimasiMuatan).trim()
          : `${units} ${kategori.satuanMuatan}`,
        tanggalJemput: parsedTanggal,
        waktuJemput: waktuJemput || "fleksibel",
        estimasiBiaya,
        biayaFinal: parsedBiayaFinal,
        metodeBayar: safeMetode,
        metodeBayarAktual: safeStatusBayar === "lunas" ? safeMetode : null,
        statusBayar: safeStatusBayar,
        setoranStatus: safeSetoran,
        jumlahDibayar: paidNum,
        kembalian,
        verifiedPaymentAt: safeStatusBayar === "lunas" ? new Date() : null,
        verifiedPaymentById: safeStatusBayar === "lunas" ? context.user.id : null,
        cashSettledAt: safeSetoran === "sudah_disetor" ? new Date() : null,
        cashSettledById: safeSetoran === "sudah_disetor" ? context.user.id : null,
        status: assignedPetugasId ? "ditugaskan" : "dikonfirmasi",
        petugasId: assignedPetugasId,
        kendaraanId: assignedKendaraanId,
        catatanPetugas: catatanPetugas ? String(catatanPetugas).trim() : null,
        tenantId: context.tenantId,
      },
      include: {
        kategoriPickup: true,
        petugas: { select: { id: true, nama: true, noTelepon: true } },
        kendaraan: { select: { id: true, nama: true, jenis: true, platNomor: true } },
      },
    });

    await logAudit("create", "PesananPickup", created.id, undefined, {
      noOrder: created.noOrder,
      status: created.status,
      statusBayar: created.statusBayar,
      setoranStatus: created.setoranStatus,
    });

    return NextResponse.json(
      { ok: true, message: "Pesanan pickup manual berhasil dibuat", data: created },
      { status: 201, headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error creating admin pickup order:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal membuat pesanan pickup manual." },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
