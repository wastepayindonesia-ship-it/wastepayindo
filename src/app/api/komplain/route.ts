import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getPetugasKelurahan, PETUGAS_SCOPE_ALL } from "@/lib/scope";
import { persistBase64Image } from "@/lib/server/media-storage";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") || undefined;
  const limit = Math.min(parseInt(searchParams.get("limit") || "300") || 300, 500);

  // Validasi status enum
  const STATUS_VALID = ["baru", "proses", "selesai", "ditolak"];
  if (status && status !== "semua" && !STATUS_VALID.includes(status)) {
    return NextResponse.json({ error: "Status tidak valid" }, { status: 400 });
  }

  const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const { resolveTenantByHost, buildTenantFilter } = await import("@/lib/tenant");
  const tenantCtx = resolveTenantByHost(rawHost);
  const tenantFilter = buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot);

  // Scope wilayah: petugas hanya melihat komplain pelanggan di wilayahnya (PII terlindungi)
  const session = await getSession();
  const where: Prisma.KomplainWhereInput = {
    ...tenantFilter,
    ...(status && status !== "semua" ? { status } : {}),
  };

  if (session && session.role === "petugas" && !PETUGAS_SCOPE_ALL) {
    const kelurahanId = await getPetugasKelurahan(session.id);
    if (!kelurahanId) {
      return NextResponse.json({ error: "Akun belum ter-link ke kelurahan petugas" }, { status: 403 });
    }
    where.pelanggan = { kelurahanId, ...tenantFilter };
  } else {
    where.pelanggan = tenantFilter;
  }

  const komplain = await prisma.komplain.findMany({
    where,
    include: {
      pelanggan: {
        select: {
          id: true,
          nama: true,
          alamat: true,
          noTelepon: true,
          kodePelanggan: true,
          latitude: true,
          longitude: true,
          patokanLokasi: true,
          rtRw: true,
          fotoRumah: true,
          kelurahan: { select: { id: true, nama: true } },
          wilayah: { select: { id: true, nama: true, zona: { select: { id: true, nama: true } } } },
          jadwal: {
            where: { aktif: true },
            take: 1,
            select: {
              hari: true,
              rute: {
                select: {
                  id: true,
                  nama: true,
                  petugas: { select: { id: true, nama: true, noTelepon: true } },
                },
              },
            },
          },
        },
      },
      resolvedBy: { select: { id: true, nama: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: limit,
  });
  return NextResponse.json(komplain);
}

export async function POST(request: Request) {
  try {
    // Defense-in-depth: butuh sesi (proxy sudah enforce level 10)
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { jenis, deskripsi, foto, pelangganId } = body;

    let targetPelangganId = pelangganId ? parseInt(pelangganId) : null;
    if (!targetPelangganId && session.role === "petugas") {
      const kelurahanId = await getPetugasKelurahan(session.id);
      const fallbackPelanggan = await prisma.pelanggan.findFirst({
        where: kelurahanId ? { kelurahanId, deletedAt: null } : { deletedAt: null },
        select: { id: true },
      });
      if (fallbackPelanggan) {
        targetPelangganId = fallbackPelanggan.id;
      }
    }

    if (!deskripsi || !targetPelangganId) {
      return NextResponse.json({ error: "Deskripsi dan pelanggan harus diisi" }, { status: 400 });
    }

    // Batasi ukuran foto komplain (data URL base64, maks ~2MB)
    if (foto && typeof foto === "string" && foto.length > 2_800_000) {
      return NextResponse.json({ error: "Ukuran foto terlalu besar (maks 2MB)" }, { status: 400 });
    }

    // Petugas hanya boleh membuat komplain untuk pelanggan di kelurahannya
    // (nonaktif sementara — PETUGAS_SCOPE_ALL = semua kelurahan).
    if (session.role === "petugas" && !PETUGAS_SCOPE_ALL) {
      const kelurahanId = await getPetugasKelurahan(session.id);
      const target = await prisma.pelanggan.findUnique({
        where: { id: targetPelangganId },
        select: { kelurahanId: true },
      });
      if (!kelurahanId || !target || target.kelurahanId !== kelurahanId) {
        return NextResponse.json(
          { error: "Pelanggan di luar wilayah Anda" },
          { status: 403 }
        );
      }
    }

    const savedFoto = await persistBase64Image(foto, "komplain");
    const komplain = await prisma.komplain.create({
      data: {
        jenis: jenis || "tidak_diangkut",
        deskripsi,
        foto: savedFoto || null,
        status: "baru",
        pelangganId: targetPelangganId,
      },
      include: {
        pelanggan: { select: { id: true, nama: true } },
      },
    });

    return NextResponse.json(komplain, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Gagal membuat komplain" }, { status: 500 });
  }
}
