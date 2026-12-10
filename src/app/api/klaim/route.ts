import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requireTenantContext, withTenantWhere, matchesTenantScope } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak memiliki klaim petugas." }, { status: 403 });
  }
  const session = context.user;
  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

  const isPetugas = session.role === "petugas";
  let petugasId: number | undefined = undefined;

  if (isPetugas) {
    const petugas = await prisma.petugas.findUnique({ where: { userId: session.id } });
    if (!petugas) return NextResponse.json({ error: "Petugas tidak ditemukan" }, { status: 400 });
    petugasId = petugas.id;
  }

  const where = withTenantWhere(isPetugas ? { petugasId } : {}, tenantScope);

  const klaim = await prisma.klaimPetugas.findMany({
    where,
    omit: { fotoBukti: true },
    orderBy: { tanggal: "desc" },
    include: {
      petugas: { select: { nama: true } },
      diperiksaBy: { select: { nama: true } }
    }
  });

  return NextResponse.json({ klaim });
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak memiliki klaim petugas." }, { status: 403 });
  }
  const session = context.user;
  if (session.role !== "petugas") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const petugas = await prisma.petugas.findUnique({ where: { userId: session.id } });
  if (!petugas) return NextResponse.json({ error: "Petugas tidak ditemukan" }, { status: 400 });

  const body = await request.json();
  const { kategori, nominal, keterangan, fotoBukti } = body;

  const parsedNominal = parseFloat(String(nominal));
  if (!kategori || !keterangan || !Number.isFinite(parsedNominal) || parsedNominal <= 0) {
    return NextResponse.json({ error: "Data atau nominal klaim tidak valid" }, { status: 400 });
  }

  const klaim = await prisma.klaimPetugas.create({
    data: {
      petugasId: petugas.id,
      tenantId: petugas.tenantId ?? context.tenantId,
      kategori,
      nominal: parsedNominal,
      keterangan,
      fotoBukti
    }
  });

  return NextResponse.json({ ok: true, klaim });
}

export async function PUT(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak memproses klaim petugas." }, { status: 403 });
  }
  const session = context.user;
  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

  const body = await request.json();
  const { id, status, catatanAdmin } = body;

  if (!id || !["disetujui", "ditolak"].includes(String(status))) {
    return NextResponse.json({ error: "Data atau status persetujuan klaim tidak valid" }, { status: 400 });
  }

  const parsedId = parseInt(String(id), 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    return NextResponse.json({ error: "ID klaim tidak valid" }, { status: 400 });
  }

  const klaim = await prisma.klaimPetugas.findUnique({ where: { id: parsedId } });
  if (!klaim) return NextResponse.json({ error: "Klaim tidak ditemukan" }, { status: 404 });
  if (!matchesTenantScope(klaim.tenantId, tenantScope)) {
    return NextResponse.json({ error: "Forbidden: Klaim bukan milik tenant Anda" }, { status: 403 });
  }
  if (klaim.status !== "menunggu") return NextResponse.json({ error: "Klaim sudah diproses sebelumnya" }, { status: 400 });

  const updatedKlaim = await prisma.$transaction(async (tx) => {
    // 1. Update status klaim
    const res = await tx.klaimPetugas.update({
      where: { id: klaim.id },
      data: {
        status,
        catatanAdmin,
        diperiksaById: session.id,
        waktuDiperiksa: new Date()
      }
    });

    // 2. Jika disetujui, catat ke Pengeluaran dengan tanggal klaim riil
    if (status === "disetujui") {
      const p = await tx.pengeluaran.create({
        data: {
          tenantId: klaim.tenantId ?? context.tenantId,
          tanggal: klaim.tanggal,
          kategori: klaim.kategori,
          jumlah: klaim.nominal,
          keterangan: `[Klaim Disetujui #${klaim.id}] ${klaim.keterangan}`,
          bukti: klaim.fotoBukti,
          dicatatById: session.id
        }
      });
      await logAudit("create", "Pengeluaran", p.id, undefined, {
        kategori: p.kategori,
        jumlah: p.jumlah,
        sumber: `Klaim #${klaim.id}`
      });
    }

    return res;
  });

  await logAudit(
    "update",
    "KlaimPetugas",
    klaim.id,
    { status: klaim.status, catatanAdmin: klaim.catatanAdmin },
    { status, catatanAdmin, diperiksaById: session.id }
  );

  return NextResponse.json({ ok: true, klaim: updatedKlaim });
}
