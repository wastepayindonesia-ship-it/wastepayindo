import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  withTenantWhere,
  assertTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * Blok pickup / wilayah RT-RW.
 *
 * SEC-19: sebelumnya `GET` tanpa guard sesi mengembalikan wilayah seluruh
 * tenant, dan `POST` menulis baris tanpa `tenantId`. Sekarang seluruh operasi
 * di-scope ke tenant aktif.
 */
export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

  try {
    const url = new URL(request.url);
    const kelurahanIdParam = url.searchParams.get("kelurahanId");
    const searchParam = url.searchParams.get("search")?.trim();

    const where: Record<string, unknown> = {};

    if (kelurahanIdParam) {
      const parsed = parseInt(kelurahanIdParam, 10);
      if (!isNaN(parsed)) {
        where.kelurahanId = parsed;
      }
    }

    if (searchParam) {
      where.nama = { contains: searchParam, mode: "insensitive" };
    }

    const wilayah = await prisma.wilayah.findMany({
      where: withTenantWhere(where, tenantScope),
      orderBy: { nama: "asc" },
      include: {
        kelurahanRef: { select: { id: true, nama: true, kecamatan: true, kota: true } },
        zona: { select: { id: true, nama: true, warna: true } },
        _count: { select: { pelanggan: true, rute: true } },
      },
    });

    return NextResponse.json(wilayah);
  } catch (error) {
    console.error("Error fetching wilayah:", error);
    return NextResponse.json({ error: "Gagal mengambil data wilayah" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

  try {
    const body = await request.json();
    const { nama, rt, rw, kelurahanId, zonaId } = body;

    if (!nama || typeof nama !== "string" || !nama.trim()) {
      return NextResponse.json({ error: "Nama blok pickup / wilayah harus diisi" }, { status: 400 });
    }
    if (!kelurahanId) {
      return NextResponse.json({ error: "Kelurahan harus dipilih" }, { status: 400 });
    }

    const parsedKelurahanId = parseInt(kelurahanId, 10);
    if (isNaN(parsedKelurahanId)) {
      return NextResponse.json({ error: "Kelurahan tidak valid" }, { status: 400 });
    }

    const trimmedNama = nama.trim().replace(/\s+/g, " ");

    // Validasi duplikasi: cegah blok dengan nama sama di kelurahan yang sama
    const duplicateWhere: Prisma.WilayahWhereInput = {
      kelurahanId: parsedKelurahanId,
      nama: { equals: trimmedNama, mode: "insensitive" },
    };
    const existing = await prisma.wilayah.findFirst({
      where: withTenantWhere(duplicateWhere, tenantScope),
    });

    if (existing) {
      return NextResponse.json(
        {
          error: `Blok pickup "${trimmedNama}" sudah terdaftar di kelurahan ini. Gunakan nama yang berbeda atau pilih blok yang sudah ada.`,
        },
        { status: 409 }
      );
    }

    // Ambil data kelurahan untuk denormalisasi (kompatibilitas pelaporan lama)
    const kelurahan = await prisma.kelurahan.findUnique({
      where: { id: parsedKelurahanId },
      select: { nama: true, kecamatan: true, kota: true },
    });

    let parsedZonaId: number | null = null;
    if (zonaId) {
      parsedZonaId = parseInt(zonaId, 10);
      if (!Number.isInteger(parsedZonaId)) {
        return NextResponse.json({ error: "Zona tidak valid" }, { status: 400 });
      }
      const zona = await prisma.zona.findUnique({
        where: { id: parsedZonaId },
        select: { id: true, tenantId: true },
      });
      assertTenantOwnership(zona, context.tenantId, "Zona");
    }

    const wilayah = await prisma.wilayah.create({
      data: {
        tenantId: context.tenantId,
        nama: trimmedNama,
        rt: rt ? String(rt).trim() : null,
        rw: rw ? String(rw).trim() : null,
        kelurahanId: parsedKelurahanId,
        kelurahan: kelurahan?.nama || null,
        kecamatan: kelurahan?.kecamatan || null,
        kota: kelurahan?.kota || "Kota Depok",
        zonaId: parsedZonaId,
      },
      include: {
        kelurahanRef: { select: { id: true, nama: true, kecamatan: true, kota: true } },
        zona: { select: { id: true, nama: true, warna: true } },
        _count: { select: { pelanggan: true, rute: true } },
      },
    });

    await logAudit("create", "Wilayah", wilayah.id, undefined, {
      nama: wilayah.nama,
      kelurahanId: parsedKelurahanId,
      kecamatan: kelurahan?.kecamatan,
    });

    return NextResponse.json(wilayah, { status: 201 });
  } catch (error) {
    if (error instanceof TenantIsolationError) return handleTenantError(error);
    console.error("Error creating wilayah:", error);
    return NextResponse.json({ error: "Gagal menambah blok pickup / wilayah" }, { status: 500 });
  }
}
