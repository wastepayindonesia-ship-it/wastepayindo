import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  withTenantWhere,
  assertTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";
import { ROLE_HIERARCHY, type Role } from "@/lib/rbac";

/**
 * Detail & mutasi petugas lapangan.
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant dan `where: { id }` polos.
 * `GET` mengembalikan `noTelepon`/`email` petugas tenant mana pun, dan
 * `PUT`/`DELETE` dapat mengubah atau menonaktifkan petugas tenant lain
 * (termasuk melepas tautan akun login-nya).
 *
 * PII petugas (`noTelepon`, `email`) hanya untuk peran >= kasir; petugas hanya
 * melihat identitas kerjanya sendiri.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  const canSeeContact =
    (ROLE_HIERARCHY[context.role as Role] ?? 0) >= ROLE_HIERARCHY.kasir;

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID petugas tidak valid" }, { status: 400 });
    }

    const petugas = await prisma.petugas.findFirst({
      omit: { trackingToken: true },
      where: withTenantWhere(
        { id },
        { tenantId: context.tenantId, isPilot: context.isPilot }
      ),
      include: {
        wilayah: true,
        kelurahan: true,
        rute: { include: { wilayah: true, zona: true, zonas: true } },
      },
    });
    if (!petugas) {
      return NextResponse.json({ error: "Petugas tidak ditemukan" }, { status: 404 });
    }

    if (!canSeeContact) {
      return NextResponse.json({ ...petugas, noTelepon: null, email: null });
    }
    return NextResponse.json(petugas);
  } catch (err: unknown) {
    console.error("GET /api/petugas/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengambil data petugas" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID petugas tidak valid" }, { status: 400 });
    }

    const existing = await prisma.petugas.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Petugas");

    const body = await request.json();
    const { nama, noTelepon, email, foto, aktif, kelurahanId, jabatan, userId, zonaIds } = body;

    const data: Record<string, unknown> = {};
    if (nama !== undefined) {
      if (!String(nama).trim()) {
        return NextResponse.json({ error: "Nama petugas tidak boleh kosong" }, { status: 400 });
      }
      data.nama = String(nama).trim();
    }
    if (noTelepon !== undefined) data.noTelepon = noTelepon ? String(noTelepon).trim() : null;
    if (email !== undefined) data.email = email ? String(email).trim() : null;
    if (foto !== undefined) data.foto = foto ?? null;
    if (aktif !== undefined) data.aktif = Boolean(aktif);
    if (jabatan !== undefined) {
      data.jabatan = Array.isArray(jabatan) ? jabatan.join(",") : jabatan || null;
    }
    if (userId !== undefined) {
      if (!userId) {
        data.userId = null;
      } else {
        const uId = parseInt(userId, 10);
        if (!Number.isInteger(uId)) {
          return NextResponse.json({ error: "ID user tidak valid" }, { status: 400 });
        }
        // Akun login yang ditautkan harus milik tenant yang sama.
        const user = await prisma.user.findUnique({
          where: { id: uId },
          select: { id: true, tenantId: true },
        });
        assertTenantOwnership(user, context.tenantId, "Akun user");
        data.userId = uId;
      }
    }
    if (kelurahanId !== undefined) {
      const kelId = kelurahanId ? parseInt(kelurahanId, 10) : null;
      if (kelurahanId && !Number.isInteger(kelId)) {
        return NextResponse.json({ error: "Kelurahan tidak valid" }, { status: 400 });
      }
      data.kelurahanId = kelId;
      // wilayahId sudah tidak dipakai — scope petugas murni via kelurahan
      data.wilayahId = null;
    }

    const validZonaIds = Array.isArray(zonaIds)
      ? zonaIds.map((zid: unknown) => parseInt(String(zid), 10)).filter(Number.isInteger)
      : null;

    if (validZonaIds && validZonaIds.length > 0) {
      const owned = await prisma.zona.count({
        where: withTenantWhere({ id: { in: validZonaIds } }, tenantScope),
      });
      if (owned !== validZonaIds.length) {
        return NextResponse.json(
          { error: "Sebagian zona tidak terdaftar pada organisasi tenant Anda." },
          { status: 403 }
        );
      }
    }

    const petugas = await prisma.$transaction(async (tx) => {
      const updated = await tx.petugas.update({
        omit: { trackingToken: true },
        where: { id },
        data,
        include: { wilayah: true, kelurahan: true },
      });

      // `ZonaPetugas` punya `tenantId` sendiri (SEC-19): stempel saat create dan
      // batasi deleteMany ke tenant yang sama agar penugasan tenant lain utuh.
      if (validZonaIds) {
        await tx.zonaPetugas.deleteMany({
          where: { petugasId: id, tenantId: context.tenantId },
        });
        if (validZonaIds.length > 0) {
          await tx.zonaPetugas.createMany({
            data: validZonaIds.map((zonaId) => ({
              zonaId,
              petugasId: id,
              tenantId: context.tenantId,
            })),
            skipDuplicates: true,
          });
        }
      }

      return updated;
    });

    await logAudit(
      "update",
      "Petugas",
      id,
      { nama: existing.nama, aktif: existing.aktif },
      { nama: petugas.nama, aktif: petugas.aktif }
    );
    return NextResponse.json(petugas);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    // Prisma error P2002 = unique constraint violation (akun login sudah ter-link)
    if ((err as { code?: string }).code === "P2002") {
      return NextResponse.json(
        { error: "Akun login (User) tersebut sudah terhubung dengan petugas lain!" },
        { status: 400 }
      );
    }
    console.error("PUT /api/petugas/[id] error:", err);
    return NextResponse.json({ error: "Gagal mengupdate petugas" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const id = parseInt((await params).id, 10);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "ID petugas tidak valid" }, { status: 400 });
    }

    const existing = await prisma.petugas.findUnique({ where: { id } });
    assertTenantOwnership(existing, context.tenantId, "Petugas");

    // Soft delete — pertahankan riwayat pengangkutan & rute
    await prisma.petugas.update({
      where: { id },
      data: { deletedAt: new Date(), aktif: false, trackingToken: null },
    });
    await logAudit("delete", "Petugas", id, { nama: existing.nama });
    return NextResponse.json({ message: "Petugas berhasil dihapus" });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("DELETE /api/petugas/[id] error:", err);
    return NextResponse.json({ error: "Gagal menghapus petugas" }, { status: 500 });
  }
}
