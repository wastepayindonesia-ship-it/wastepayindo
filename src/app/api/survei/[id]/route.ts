import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getPetugasKelurahan } from "@/lib/scope";
import { persistBase64Image } from "@/lib/server/media-storage";
import { getTenantFromRequest, requireTenantContext } from "@/lib/tenant";

/**
 * Detail pendaftar khusus petugas — hanya field survei, TANPA data keuangan
 * (tagihan/pembayaran/pengangkutan/komplain tidak ikut dikirim).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const authorization = await requireTenantContext(request, "admin");
  if (!authorization.success) return authorization.response;

  const tenantCtx = await getTenantFromRequest(request);
  if (!tenantCtx.isValid || tenantCtx.isCore) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const id = parseInt((await params).id);
  const pelanggan = await prisma.pelanggan.findUnique({
    where: { id },
    select: {
      id: true,
      tenantId: true,
      nama: true,
      kodePelanggan: true,
      noTelepon: true,
      kategori: true,
      alamat: true,
      rtRw: true,
      patokanLokasi: true,
      fotoRumah: true,
      latitude: true,
      longitude: true,
      koordinatSumber: true,
      koordinatAkurasi: true,
      penanggungjawab: true,
      referal: true,
      catatan: true,
      status: true,
      createdAt: true,
      kelurahanId: true,
      wilayah: { select: { id: true, nama: true } },
      kelurahan: { select: { id: true, nama: true, kecamatan: true } },
      paket: { select: { id: true, nama: true, harga: true, deskripsi: true } },
    },
  });

  if (!pelanggan) {
    return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
  }

  const recordTenantId = pelanggan.tenantId ?? (tenantCtx.isPilot ? tenantCtx.tenant.id : null);
  if (!recordTenantId || recordTenantId !== tenantCtx.tenant.id) {
    return NextResponse.json({ error: "Forbidden: Pelanggan bukan milik tenant ini" }, { status: 403 });
  }
  if (session.role !== "superadmin" && session.tenantId && session.tenantId !== tenantCtx.tenant.id) {
    return NextResponse.json({ error: "Forbidden: Tenant mismatch" }, { status: 403 });
  }

  // Scope kelurahan: petugas hanya boleh lihat pelanggan di kelurahannya sendiri
  if (session.role === "petugas") {
    const kelurahanId = await getPetugasKelurahan(session.id);
    if (!kelurahanId || pelanggan.kelurahanId !== kelurahanId) {
      return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
    }
  }

  return NextResponse.json(pelanggan);
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = parseInt((await params).id);
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const authorization = await requireTenantContext(request, "admin");
    if (!authorization.success) return authorization.response;

    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.pelanggan.findUnique({
      where: { id },
      select: { id: true, tenantId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
    }
    const recordTenantId = existing.tenantId ?? (tenantCtx.isPilot ? tenantCtx.tenant.id : null);
    if (!recordTenantId || recordTenantId !== tenantCtx.tenant.id) {
      return NextResponse.json({ error: "Forbidden: Pelanggan bukan milik tenant ini" }, { status: 403 });
    }

    const body = await request.json();
    const { fotoRumah, patokanLokasi, latitude, longitude, koordinatSumber, status, kategori, customTarif } = body;

    const data: Record<string, unknown> = {};
    if (fotoRumah !== undefined) {
      data.fotoRumah = await persistBase64Image(fotoRumah, "pelanggan", recordTenantId);
    }
    if (!existing.tenantId && tenantCtx.isPilot) {
      data.tenantId = tenantCtx.tenant.id;
    }
    if (patokanLokasi !== undefined) data.patokanLokasi = patokanLokasi;
    if (latitude !== undefined) data.latitude = latitude ? parseFloat(latitude) : null;
    if (longitude !== undefined) data.longitude = longitude ? parseFloat(longitude) : null;
    if (koordinatSumber !== undefined) data.koordinatSumber = koordinatSumber;
    if (status !== undefined) data.status = status;
    if (kategori !== undefined) data.kategori = kategori;
    if (customTarif !== undefined) data.customTarif = customTarif ? parseFloat(customTarif) : null;

    const updated = await prisma.pelanggan.update({
      where: { id },
      data,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: "Gagal menyimpan hasil survei" }, { status: 500 });
  }
}

