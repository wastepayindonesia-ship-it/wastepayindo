import { NextResponse } from "next/server";
import { persistBase64Image } from "@/lib/server/media-storage";
import {
  assertTenantOwnership,
  getTenantDb,
  getTenantFromRequest,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";
import { PICKUP_PAYMENT_METHODS } from "@/lib/pickup-helpers";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

function generateNoOrder(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const random = Math.floor(1000 + Math.random() * 9000);
  return `PKP/${year}${month}${day}/${random}`;
}

export async function POST(request: Request) {
  try {
    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json(
        { ok: false, error: "Layanan pemesanan pickup hanya tersedia melalui portal mitra operasional." },
        { status: 403, headers: buildCorsHeaders(request) }
      );
    }

    const db = getTenantDb(tenantCtx.tenant);
    const body = await request.json();
    const {
      namaPemesan,
      noTelepon,
      alamat,
      patokan,
      kelurahan,
      kecamatan,
      latitude,
      longitude,
      kategoriPickupId,
      estimasiMuatan,
      jumlahUnit,
      fotoSampah,
      tanggalJemput,
      waktuJemput,
      metodeBayar,
      pelangganId,
    } = body;

    if (!namaPemesan || !noTelepon || !alamat || !kategoriPickupId || !tanggalJemput) {
      return NextResponse.json(
        { ok: false, error: "Nama, No WhatsApp, Alamat, Kategori Sampah, dan Tanggal Penjemputan wajib diisi." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const kategori = await db.kategoriPickup.findUnique({
      where: { id: Number(kategoriPickupId) },
    });

    assertTenantOwnership(kategori, tenantCtx.tenant.id, "Kategori Pickup", tenantCtx.isPilot);
    if (!tenantCtx.isPilot && !kategori.tenantId) {
      throw new TenantIsolationError(403, "Kategori pickup bukan milik mitra operasional ini.");
    }
    if (!kategori.aktif) {
      return NextResponse.json(
        { ok: false, error: "Kategori pickup sedang tidak aktif." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const parsedTanggal = new Date(tanggalJemput);
    if (Number.isNaN(parsedTanggal.getTime())) {
      return NextResponse.json(
        { ok: false, error: "Tanggal penjemputan tidak valid." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    // Kalkulasi estimasi biaya awal (biayaFinal dibiarkan null hingga dikonfirmasi/diselesaikan)
    let estimasiBiaya = kategori.tarifDasar;
    const units = Math.max(1, Number(jumlahUnit) || 1);
    if (kategori.tarifPerUnit && units > 1) {
      estimasiBiaya += (units - 1) * kategori.tarifPerUnit;
    }

    let noOrder = generateNoOrder();
    let existing = await db.pesananPickup.findUnique({ where: { noOrder } });
    while (existing) {
      noOrder = generateNoOrder();
      existing = await db.pesananPickup.findUnique({ where: { noOrder } });
    }

    const safeMetode = (PICKUP_PAYMENT_METHODS as readonly string[]).includes(metodeBayar)
      ? metodeBayar
      : "cod";

    let validPelangganId: number | null = null;
    if (pelangganId) {
      const pid = Number(pelangganId);
      if (Number.isInteger(pid) && pid > 0) {
        const p = await db.pelanggan.findUnique({
          where: { id: pid },
          select: { id: true, tenantId: true },
        });
        if (p && (!p.tenantId || p.tenantId === tenantCtx.tenant.id)) {
          validPelangganId = p.id;
        }
      }
    }

    const persistedFotoSampah = fotoSampah
      ? await persistBase64Image(fotoSampah, "komplain", tenantCtx.tenant.id)
      : null;

    const order = await db.pesananPickup.create({
      data: {
        noOrder,
        namaPemesan: String(namaPemesan).trim(),
        noTelepon: String(noTelepon).trim(),
        alamat: String(alamat).trim(),
        patokan: patokan ? String(patokan).trim() : null,
        kelurahan: kelurahan ? String(kelurahan).trim() : null,
        kecamatan: kecamatan ? String(kecamatan).trim() : null,
        latitude: latitude ? parseFloat(latitude) : null,
        longitude: longitude ? parseFloat(longitude) : null,
        kategoriPickupId: kategori.id,
        estimasiMuatan: estimasiMuatan
          ? String(estimasiMuatan).trim()
          : `${units} ${kategori.satuanMuatan}`,
        fotoSampah: persistedFotoSampah || null,
        tanggalJemput: parsedTanggal,
        waktuJemput: waktuJemput || "fleksibel",
        estimasiBiaya,
        biayaFinal: null,
        metodeBayar: safeMetode,
        statusBayar: "belum_bayar",
        setoranStatus: "belum_disetor",
        status: "menunggu_konfirmasi",
        pelangganId: validPelangganId,
        tenantId: tenantCtx.tenant.id,
      },
      include: {
        kategoriPickup: true,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        message: "Pesanan penjemputan berhasil dibuat!",
        order,
      },
      { status: 201, headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error creating pickup order:", error);
    return NextResponse.json(
      { ok: false, error: "Terjadi kesalahan saat memproses pesanan pickup." },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
