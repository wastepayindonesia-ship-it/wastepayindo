import { NextResponse } from "next/server";
import { handleDriverTaskReport } from '@/lib/server/driver-task-handlers';
import { prisma } from "@/lib/prisma";
import { requireTenantContext, assertTenantOwnership, buildTenantFilter } from "@/lib/tenant";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctxResult = await requireTenantContext(request, "petugas");
    if (!ctxResult.success) return ctxResult.response;
    const { context } = ctxResult;
    const session = context.user;
    if (session.role === 'petugas') {
      return handleDriverTaskReport(request, Number((await params).id), context);
    }
    const tenantFilter = buildTenantFilter(context.tenantId, context.isPilot);

    const id = parseInt((await params).id);
    const body = await request.json();
    const { tanggal, status, catatan, volume, berat, jenisSampah, petugasId, fotoBukti, tpaId, latitude, longitude, kendaraanId } = body;

    const existingRecord = await prisma.pengangkutan.findUnique({
      where: { id },
      select: { id: true, tenantId: true, petugasId: true, pelanggan: { select: { kelurahanId: true } } },
    });
    if (!existingRecord) {
      return NextResponse.json({ error: "Data pengangkutan tidak ditemukan" }, { status: 404 });
    }
    assertTenantOwnership(existingRecord, context.tenantId, "Pengangkutan", context.isPilot);

    const data: Record<string, unknown> = {};
    if (tanggal !== undefined) data.tanggal = new Date(tanggal);
    if (status !== undefined) data.status = status;
    if (catatan !== undefined) data.catatan = catatan;
    if (fotoBukti !== undefined) data.fotoBukti = fotoBukti;
    if (volume !== undefined) data.volume = volume ? parseFloat(volume) : null;
    if (berat !== undefined) data.berat = berat ? parseFloat(berat) : null;
    if (jenisSampah !== undefined) data.jenisSampah = jenisSampah || null;
    if (tpaId !== undefined) data.tpaId = tpaId ? parseInt(tpaId) : null;
    // SEC-19: referensi dari body wajib milik tenant yang sama. Tanpa validasi,
    // admin tenant A dapat menautkan tugas ke petugas/armada tenant B.
    if (petugasId !== undefined) {
      if (!petugasId) {
        data.petugasId = null;
      } else {
        const parsedPetugasId = parseInt(petugasId, 10);
        if (!Number.isInteger(parsedPetugasId)) {
          return NextResponse.json({ error: "ID petugas tidak valid" }, { status: 400 });
        }
        const p = await prisma.petugas.findFirst({
          where: { id: parsedPetugasId, ...tenantFilter },
          select: { id: true },
        });
        if (!p) {
          return NextResponse.json({ error: "Petugas tidak ditemukan" }, { status: 404 });
        }
        data.petugasId = parsedPetugasId;
      }
    }
    if (kendaraanId !== undefined) {
      if (!kendaraanId) {
        data.kendaraanId = null;
      } else {
        const parsedKendaraanId = parseInt(kendaraanId, 10);
        if (!Number.isInteger(parsedKendaraanId)) {
          return NextResponse.json({ error: "ID kendaraan tidak valid" }, { status: 400 });
        }
        const k = await prisma.kendaraan.findFirst({
          where: { id: parsedKendaraanId, deletedAt: null, ...tenantFilter },
          select: { id: true },
        });
        if (!k) {
          return NextResponse.json({ error: "Kendaraan tidak ditemukan" }, { status: 404 });
        }
        data.kendaraanId = parsedKendaraanId;
      }
    }
    if (latitude !== undefined) data.latitude = latitude ? parseFloat(latitude) : null;
    if (longitude !== undefined) data.longitude = longitude ? parseFloat(longitude) : null;

    // Petugas login → petugasId diambil dari profil (link userId), bukan dari body
    if (session.role === "petugas") {
      const profil = await prisma.petugas.findFirst({
        where: { userId: session.id, ...tenantFilter },
        select: { id: true },
      });
      if (!profil) {
        return NextResponse.json({ error: "Akun belum ter-link ke profil petugas" }, { status: 403 });
      }
      data.petugasId = profil.id;

      // Geographic overlap is not an assignment. Never take over another driver's task.
      if (existingRecord.petugasId !== profil.id) {
        return NextResponse.json({ error: "Data pengangkutan bukan tugas Anda" }, { status: 403 });
      }
      // Kendaraan yang dipakai harus armada yang terdaftar dan aktif di tenant ini
      if (kendaraanId !== undefined && kendaraanId) {
        const k = await prisma.kendaraan.findFirst({
          where: { id: parseInt(kendaraanId), deletedAt: null, aktif: true, ...tenantFilter },
          select: { id: true },
        });
        if (!k) {
          return NextResponse.json({ error: "Kendaraan tidak ditemukan atau tidak aktif" }, { status: 404 });
        }
      }
    }

    const pengangkutan = await prisma.pengangkutan.update({
      where: { id },
      data,
      include: {
        pelanggan: { select: { id: true, nama: true } },
        petugas: { select: { id: true, nama: true } },
      },
    });

    // Audit log — atribusi dari session, bukan body (anti spoofing)
    await prisma.auditLog.create({
      data: {
        aksi: "update",
        entitas: "Pengangkutan",
        entitasId: id,
        dataBaru: JSON.stringify({ status, volume, berat, jenisSampah }),
        userId: session.id,
        tenantId: context.tenantId,
      },
    });

    return NextResponse.json(pengangkutan);
  } catch (err: any) {
    if (err?.status === 403 || /akses.*ditolak|tenant/i.test(err?.message || "")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json({ error: "Gagal mengupdate pengangkutan" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
    if (!ctxResult.success) return ctxResult.response;
    const { context } = ctxResult;

    const id = parseInt((await params).id);
    const existing = await prisma.pengangkutan.findUnique({
      where: { id },
      select: { id: true, tenantId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Data pengangkutan tidak ditemukan" }, { status: 404 });
    }
    assertTenantOwnership(existing, context.tenantId, "Pengangkutan", context.isPilot);

    // Soft delete
    await prisma.pengangkutan.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return NextResponse.json({ message: "Data pengangkutan berhasil dihapus" });
  } catch (err: any) {
    if (err?.status === 403 || /akses.*ditolak|tenant/i.test(err?.message || "")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json({ error: "Gagal menghapus pengangkutan" }, { status: 500 });
  }
}
