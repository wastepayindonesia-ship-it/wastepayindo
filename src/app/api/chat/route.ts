import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenantContext, withTenantWhere, matchesTenantScope } from "@/lib/tenant";

export const dynamic = "force-dynamic";

type PesanView = {
  id: number;
  petugasId: number;
  dariPetugas: boolean;
  isi: string;
  dibaca: boolean;
  createdAt: Date;
  pengirim: { nama: string; role: string };
};

function toView(m: {
  id: number;
  petugasId: number;
  dariPetugas: boolean;
  isi: string;
  dibaca: boolean;
  createdAt: Date;
  petugas: { nama: string };
  user: { nama: string; role: string } | null;
}): PesanView {
  return {
    id: m.id,
    petugasId: m.petugasId,
    dariPetugas: m.dariPetugas,
    isi: m.isi,
    dibaca: m.dibaca,
    createdAt: m.createdAt,
    pengirim: m.dariPetugas
      ? { nama: m.petugas.nama, role: "petugas" }
      : { nama: m.user?.nama ?? "Admin", role: m.user?.role ?? "admin" },
  };
}

export async function GET(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "petugas");
    if (!ctxResult.success) return ctxResult.response;
    const { context } = ctxResult;
    if (context.isCore) {
      return NextResponse.json({ error: "Portal pusat tidak memiliki chat koordinasi mitra." }, { status: 403 });
    }
    const session = context.user;
    const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

    const url = new URL(request.url);
    const petugasIdParam = url.searchParams.get("petugasId");

    // Petugas: hanya bisa membaca thread miliknya sendiri
    if (session.role === "petugas") {
      const profil = await prisma.petugas.findUnique({
        where: { userId: session.id },
        select: { id: true, nama: true },
      });
      if (!profil) {
        return NextResponse.json({ error: "Akun belum ter-link ke profil petugas" }, { status: 403 });
      }
      const pesan = await prisma.chatPesan.findMany({
        where: { petugasId: profil.id },
        orderBy: { createdAt: "asc" },
        include: {
          petugas: { select: { nama: true } },
          user: { select: { nama: true, role: true } },
        },
      });
      return NextResponse.json({
        petugasId: profil.id,
        pesan: pesan.map(toView),
      });
    }

    // Admin/kasir/superadmin: thread spesifik atau daftar thread dalam tenant ini
    if (petugasIdParam) {
      const pid = parseInt(petugasIdParam);
      if (!Number.isFinite(pid)) {
        return NextResponse.json({ error: "petugasId tidak valid" }, { status: 400 });
      }
      const petugas = await prisma.petugas.findFirst({
        where: withTenantWhere({ id: pid }, tenantScope),
        select: { id: true, nama: true, jabatan: true, wilayah: { select: { nama: true } } },
      });
      if (!petugas) {
        return NextResponse.json({ error: "Petugas tidak ditemukan" }, { status: 404 });
      }
      const pesan = await prisma.chatPesan.findMany({
        where: withTenantWhere({ petugasId: pid }, tenantScope),
        orderBy: { createdAt: "asc" },
        include: {
          petugas: { select: { nama: true } },
          user: { select: { nama: true, role: true } },
        },
      });
      return NextResponse.json({
        petugasId: pid,
        petugas,
        pesan: pesan.map(toView),
      });
    }

    // Daftar thread: semua petugas aktif dalam tenant ini
    const petugasList = await prisma.petugas.findMany({
      where: withTenantWhere({ aktif: true, deletedAt: null }, tenantScope),
      select: { id: true, nama: true, jabatan: true, wilayah: { select: { nama: true } } },
      orderBy: { nama: "asc" },
    });
    const pesan = await prisma.chatPesan.findMany({
      where: withTenantWhere({}, tenantScope),
      orderBy: { createdAt: "asc" },
    });

    const byPetugas = new Map<
      number,
      { petugasId: number; nama: string; jabatan: string | null; wilayah: string | null; pesanTerakhir: string; waktuTerakhir: Date; unread: number }
    >();
    for (const p of petugasList) {
      byPetugas.set(p.id, {
        petugasId: p.id,
        nama: p.nama,
        jabatan: p.jabatan,
        wilayah: p.wilayah?.nama ?? null,
        pesanTerakhir: "",
        waktuTerakhir: new Date(0),
        unread: 0,
      });
    }
    for (const m of pesan) {
      const cur = byPetugas.get(m.petugasId);
      if (!cur) continue;
      if (m.dariPetugas && !m.dibaca) cur.unread += 1;
      cur.pesanTerakhir = m.isi;
      cur.waktuTerakhir = m.createdAt;
    }

    return NextResponse.json(
      [...byPetugas.values()].sort((a, b) => b.waktuTerakhir.getTime() - a.waktuTerakhir.getTime())
    );
  } catch {
    return NextResponse.json({ error: "Gagal memuat chat" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "petugas");
    if (!ctxResult.success) return ctxResult.response;
    const { context } = ctxResult;
    if (context.isCore) {
      return NextResponse.json({ error: "Portal pusat tidak mengirim pesan chat mitra." }, { status: 403 });
    }
    const session = context.user;
    const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

    const body = await request.json();
    const isi = String(body.isi ?? "").trim();
    if (!isi) {
      return NextResponse.json({ error: "Pesan tidak boleh kosong" }, { status: 400 });
    }

    let petugasId: number;
    let dariPetugas: boolean;
    let userId: number | null = null;

    if (session.role === "petugas") {
      const profil = await prisma.petugas.findUnique({
        where: { userId: session.id },
        select: { id: true },
      });
      if (!profil) {
        return NextResponse.json({ error: "Akun belum ter-link ke profil petugas" }, { status: 403 });
      }
      petugasId = profil.id;
      dariPetugas = true;
    } else {
      const pid = parseInt(body.petugasId);
      if (!Number.isFinite(pid)) {
        return NextResponse.json({ error: "Pilih petugas tujuan" }, { status: 400 });
      }
      const targetPetugas = await prisma.petugas.findUnique({
        where: { id: pid },
        select: { id: true, tenantId: true },
      });
      if (!targetPetugas || !matchesTenantScope(targetPetugas.tenantId, tenantScope)) {
        return NextResponse.json({ error: "Petugas tujuan tidak ditemukan" }, { status: 404 });
      }
      petugasId = pid;
      dariPetugas = false;
      userId = session.id;
    }

    const pesan = await prisma.chatPesan.create({
      data: {
        tenantId: context.tenantId,
        petugasId,
        userId,
        dariPetugas,
        isi,
      },
      include: {
        petugas: { select: { nama: true } },
        user: { select: { nama: true, role: true } },
      },
    });

    return NextResponse.json(toView(pesan), { status: 201 });
  } catch {
    return NextResponse.json({ error: "Gagal mengirim pesan" }, { status: 500 });
  }
}
