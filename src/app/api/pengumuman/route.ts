import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { toBoolean } from "@/lib/utils";
import { requireTenantContext, withTenantWhere } from "@/lib/tenant";

export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak memiliki pengumuman mitra." }, { status: 403 });
  }
  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

  const pengumuman = await prisma.pengumuman.findMany({
    where: withTenantWhere({}, tenantScope),
    include: {
      createdBy: { select: { id: true, nama: true } },
      untukWilayah: { select: { id: true, nama: true } },
    },
    orderBy: [{ penting: "desc" }, { createdAt: "desc" }],
  });
  return NextResponse.json(pengumuman);
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak membuat pengumuman mitra." }, { status: 403 });
  }
  const user = context.user;

  try {
    const body = await request.json();
    const { judul, isi, penting, untukWilayahId } = body;

    if (!judul || !isi) {
      return NextResponse.json({ error: "Judul dan isi harus diisi" }, { status: 400 });
    }

    const pengumuman = await prisma.pengumuman.create({
      data: {
        tenantId: context.tenantId,
        judul,
        isi,
        penting: toBoolean(penting),
        untukWilayahId: untukWilayahId ? parseInt(untukWilayahId) : null,
        createdById: user.id,
      },
      include: {
        createdBy: { select: { id: true, nama: true } },
        untukWilayah: { select: { id: true, nama: true } },
      },
    });

    await logAudit("create", "Pengumuman", pengumuman.id, undefined, { judul: pengumuman.judul, penting: pengumuman.penting });
    return NextResponse.json(pengumuman, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Gagal membuat pengumuman" }, { status: 500 });
  }
}
