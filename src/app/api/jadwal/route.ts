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
 * Jadwal pengangkutan (pelanggan × rute × hari).
 *
 * SEC-19: sebelumnya tanpa guard sesi/tenant sama sekali — `GET` mengembalikan
 * jadwal seluruh tenant lengkap dengan `noTelepon`, `alamat`, `fotoRumah`, dan
 * koordinat pelanggan tenant lain; `POST` menulis jadwal tanpa `tenantId`.
 *
 * PII pelanggan (`noTelepon`) kini hanya untuk peran ≥ kasir, konsisten dengan
 * kontrak privasi petugas pada `sync/master` dan `perumahan/[id]/unit`.
 */
export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  const tenantScope = { tenantId: context.tenantId, isPilot: context.isPilot };
  const canSeePhone =
    (ROLE_HIERARCHY[context.role as Role] ?? 0) >= ROLE_HIERARCHY.kasir;

  const { searchParams } = new URL(request.url);
  const ruteId = searchParams.get("ruteId");
  const pelangganId = searchParams.get("pelangganId");
  const hari = searchParams.get("hari");
  const kendaraanId = searchParams.get("kendaraanId");

  const where: Record<string, unknown> = {};
  if (ruteId) where.ruteId = parseInt(ruteId, 10);
  if (pelangganId) where.pelangganId = parseInt(pelangganId, 10);
  if (hari) where.hari = hari;
  if (kendaraanId) {
    where.rute = {
      ...(typeof where.rute === "object" && where.rute !== null
        ? (where.rute as Record<string, unknown>)
        : {}),
      kendaraanId: parseInt(kendaraanId, 10),
    };
  }

  const jadwal = await prisma.jadwal.findMany({
    where: withTenantWhere(where, tenantScope),
    include: {
      pelanggan: {
        select: {
          id: true,
          nama: true,
          alamat: true,
          ...(canSeePhone ? { noTelepon: true } : {}),
          fotoRumah: true,
          patokanLokasi: true,
          latitude: true,
          longitude: true,
        },
      },
      rute: {
        select: {
          id: true,
          nama: true,
          hari: true,
          jam: true,
          kendaraanId: true,
          kendaraan: {
            select: {
              id: true,
              nama: true,
              platNomor: true,
              jenis: true,
            },
          },
          kelurahan: { select: { id: true, nama: true } },
          zona: { select: { id: true, nama: true } },
          zonas: { select: { id: true, nama: true } },
        },
      },
      _count: { select: { pengangkutan: true } },
    },
    orderBy: [{ rute: { nama: "asc" } }, { hari: "asc" }, { pelanggan: { nama: "asc" } }],
  });

  return NextResponse.json(jadwal);
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const body = await request.json();
    const { hari, jam, pelangganId, ruteId } = body;

    if (!hari || !pelangganId || !ruteId) {
      return NextResponse.json(
        { error: "Hari, pelanggan, dan rute harus diisi" },
        { status: 400 }
      );
    }

    const pId = parseInt(String(pelangganId), 10);
    const rId = parseInt(String(ruteId), 10);
    if (!Number.isInteger(pId) || !Number.isInteger(rId)) {
      return NextResponse.json({ error: "ID pelanggan atau rute tidak valid" }, { status: 400 });
    }

    // Pelanggan dan rute wajib milik tenant pemanggil sebelum dijadwalkan.
    const [pelanggan, rute] = await Promise.all([
      prisma.pelanggan.findUnique({
        where: { id: pId },
        select: { id: true, tenantId: true },
      }),
      prisma.rute.findUnique({
        where: { id: rId },
        select: { id: true, tenantId: true },
      }),
    ]);
    assertTenantOwnership(pelanggan, context.tenantId, "Pelanggan");
    assertTenantOwnership(rute, context.tenantId, "Rute");

    let hariList: string[] = [];
    if (Array.isArray(hari)) {
      hariList = hari.map((h) => String(h).trim()).filter(Boolean);
    } else if (typeof hari === "string") {
      hariList = hari.split(",").map((h) => h.trim()).filter(Boolean);
    }

    if (hariList.length === 0) {
      return NextResponse.json({ error: "Pilih minimal satu hari" }, { status: 400 });
    }

    const results: Awaited<ReturnType<typeof prisma.jadwal.upsert>>[] = [];
    for (const h of hariList) {
      const res = await prisma.jadwal.upsert({
        where: {
          pelangganId_ruteId_hari: {
            pelangganId: pId,
            ruteId: rId,
            hari: h,
          },
        },
        create: {
          tenantId: context.tenantId,
          pelangganId: pId,
          ruteId: rId,
          hari: h,
          jam: jam ? String(jam).trim() : null,
          aktif: true,
        },
        update: {
          aktif: true,
          jam: jam ? String(jam).trim() : undefined,
        },
        include: {
          pelanggan: { select: { id: true, nama: true } },
          rute: { select: { id: true, nama: true, hari: true } },
        },
      });
      results.push(res);
    }

    await logAudit("create", "Jadwal", results[0].id, undefined, {
      pelangganId: pId,
      ruteId: rId,
      hari: hariList,
    });

    return NextResponse.json(results.length === 1 ? results[0] : results, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("POST /api/jadwal error:", err);
    return NextResponse.json({ error: "Gagal menambah jadwal" }, { status: 500 });
  }
}
