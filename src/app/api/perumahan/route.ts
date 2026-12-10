import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requireTenantContext, withTenantWhere } from "@/lib/tenant";

/**
 * Perumahan (estate) milik tenant aktif.
 * - GET  /api/perumahan  → daftar perumahan + jumlah area/rumah
 * - POST /api/perumahan  → buat perumahan (kode unik per tenant)
 */
export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  if (context.isCore) {
    return NextResponse.json(
      { error: "Portal pusat tidak memiliki daftar perumahan mitra." },
      { status: 403 }
    );
  }

  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };
  const url = new URL(request.url);
  const status = url.searchParams.get("status");

  const data = await prisma.estate.findMany({
    where: withTenantWhere(status ? { status } : {}, tenantScope),
    include: { _count: { select: { areas: true, houses: true } } },
    orderBy: [{ nama: "asc" }],
  });

  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  if (context.isCore) {
    return NextResponse.json(
      { error: "Portal pusat tidak membuat perumahan mitra." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const kode = typeof body.kode === "string" ? body.kode.trim().toUpperCase() : "";
    const nama = typeof body.nama === "string" ? body.nama.trim() : "";

    if (!kode || !nama) {
      return NextResponse.json({ error: "Kode dan nama perumahan wajib diisi" }, { status: 400 });
    }
    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(kode)) {
      return NextResponse.json(
        { error: "Kode perumahan hanya boleh huruf, angka, '-' atau '_' (2-32 karakter)" },
        { status: 400 }
      );
    }

    const estate = await prisma.estate.create({
      data: {
        tenantId: context.tenantId,
        kode,
        nama,
        alamat: typeof body.alamat === "string" && body.alamat.trim() ? body.alamat.trim() : null,
        kota: typeof body.kota === "string" && body.kota.trim() ? body.kota.trim() : null,
        kecamatan:
          typeof body.kecamatan === "string" && body.kecamatan.trim()
            ? body.kecamatan.trim()
            : null,
        status:
          typeof body.status === "string" && body.status.trim() ? body.status.trim() : "aktif",
        catatan:
          typeof body.catatan === "string" && body.catatan.trim() ? body.catatan.trim() : null,
      },
    });

    await logAudit("create", "Estate", context.user.id, estate.id, { kode, nama }).catch(() => {});

    return NextResponse.json(estate, { status: 201 });
  } catch (err: unknown) {
    if (typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") {
      return NextResponse.json(
        { error: "Kode perumahan sudah dipakai pada tenant ini" },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Gagal membuat perumahan" }, { status: 500 });
  }
}
