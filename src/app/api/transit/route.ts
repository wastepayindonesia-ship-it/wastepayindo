import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requireTenantContext } from "@/lib/tenant";

/**
 * Titik transit (lapak) — tempat dump truck standby / pemindahan sampah.
 *
 * SEC-19: sebelumnya tenant diambil dari `resolveTenantByHost(host)` tanpa
 * verifikasi membership, sehingga `x-forwarded-host` yang dikendalikan klien
 * menentukan tenant data. Kini tenant berasal dari sesi + membership aktif
 * lewat `requireTenantContext`, dan POST dibatasi ke `admin`.
 */
export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const transit = await prisma.titikTransit.findMany({
      where: { tenantId: context.tenantId },
      orderBy: { nama: "asc" },
    });
    return NextResponse.json(transit);
  } catch {
    return NextResponse.json({ error: "Gagal mengambil titik transit" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const body = await request.json();
    const { nama, alamat, latitude, longitude, catatan } = body;

    if (!nama) {
      return NextResponse.json({ error: "Nama titik transit harus diisi" }, { status: 400 });
    }
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ error: "Koordinat tidak valid" }, { status: 400 });
    }

    const titik = await prisma.titikTransit.create({
      data: {
        nama,
        alamat: alamat || null,
        latitude: lat,
        longitude: lng,
        catatan: catatan || null,
        tenantId: context.tenantId,
      },
    });
    await logAudit("create", "TitikTransit", titik.id, undefined, { nama: titik.nama });
    return NextResponse.json(titik, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Gagal menambah titik transit" }, { status: 500 });
  }
}
