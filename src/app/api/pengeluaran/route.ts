import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requireTenantContext, withTenantWhere } from "@/lib/tenant";

export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak memiliki pengeluaran operasional." }, { status: 403 });
  }
  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

  const { searchParams } = new URL(request.url);
  const bulan = searchParams.get("bulan");
  const tahun = searchParams.get("tahun");

  const baseWhere: Prisma.PengeluaranWhereInput = {};
  if (bulan && tahun) {
    const b = parseInt(bulan, 10);
    const t = parseInt(tahun, 10);
    if (Number.isInteger(b) && b >= 1 && b <= 12 && Number.isInteger(t) && t >= 2000) {
      const startDate = new Date(t, b - 1, 1);
      const nextMonthStart = new Date(t, b, 1);
      baseWhere.tanggal = { gte: startDate, lt: nextMonthStart };
    }
  }
  const where = withTenantWhere(baseWhere, tenantScope);

  const pengeluaran = await prisma.pengeluaran.findMany({
    where,
    omit: { bukti: true },
    orderBy: { tanggal: "desc" },
    include: { dicatatBy: { select: { id: true, nama: true } } },
  });

  const total = pengeluaran.reduce((sum, p) => sum + p.jumlah, 0);

  return NextResponse.json({ data: pengeluaran, total });
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak mencatat pengeluaran operasional." }, { status: 403 });
  }
  const user = context.user;

  try {
    const body = await request.json();
    const { tanggal, kategori, jumlah, keterangan, bukti } = body;

    if (!kategori || !jumlah || !keterangan) {
      return NextResponse.json({ error: "Kategori, jumlah, dan keterangan harus diisi" }, { status: 400 });
    }

    const nominal = parseFloat(jumlah);
    if (!Number.isFinite(nominal) || nominal <= 0) {
      return NextResponse.json({ error: "Jumlah harus angka positif" }, { status: 400 });
    }

    const pengeluaran = await prisma.pengeluaran.create({
      data: {
        tenantId: context.tenantId,
        tanggal: tanggal ? new Date(tanggal) : new Date(),
        kategori,
        jumlah: nominal,
        keterangan,
        bukti,
        dicatatById: user.id,
      },
    });

    await logAudit("create", "Pengeluaran", pengeluaran.id, undefined, { kategori: pengeluaran.kategori, jumlah: pengeluaran.jumlah });
    return NextResponse.json(pengeluaran, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Gagal mencatat pengeluaran" }, { status: 500 });
  }
}
