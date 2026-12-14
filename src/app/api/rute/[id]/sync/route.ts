import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  sinkronkanPelangganRute,
  getPelangganRuteDetail,
  aturSettingHariPelanggan,
} from "@/lib/rute-sync";
import { checkSchemaReadiness } from "@/lib/db-patch";
import {
  requireTenantContext,
  withTenantWhere,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

/**
 * Sinkronisasi pelanggan ↔ rute.
 *
 * SEC-19: sebelumnya ketiga handler tidak memakai guard sesi/tenant sama sekali
 * dan memanggil `rute-sync` tanpa scope. Akibatnya `GET` mengembalikan daftar
 * pelanggan tenant lain (beserta jadwalnya), `POST` menulis `jadwal` tanpa
 * `tenantId`, dan `PUT` dapat mengubah setting hari milik pelanggan/rute tenant
 * lain.
 *
 * Kini: tenant dari konteks otorisasi, rute wajib milik tenant tersebut, dan
 * scope diteruskan ke seluruh operasi tulis di `rute-sync`.
 */

type Params = { params: Promise<{ id: string }> };

async function requireOwnedRute(
  id: number,
  context: { tenantId: string; isPilot: boolean }
) {
  const rute = await prisma.rute.findFirst({
    where: withTenantWhere({ id }, { tenantId: context.tenantId, isPilot: context.isPilot }),
    select: { id: true, nama: true },
  });
  if (!rute) {
    return NextResponse.json({ error: "Rute tidak ditemukan" }, { status: 404 });
  }
  return rute;
}

export async function GET(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    await checkSchemaReadiness();
    const id = parseInt((await params).id);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID rute tidak valid" }, { status: 400 });
    }

    const owned = await requireOwnedRute(id, context);
    if (owned instanceof NextResponse) return owned;

    const detail = await getPelangganRuteDetail(id, {
      tenantId: context.tenantId,
      isPilot: context.isPilot,
    });
    return NextResponse.json(detail);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("GET /api/rute/[id]/sync error:", err);
    return NextResponse.json({ error: "Gagal mengambil daftar pelanggan rute" }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    await checkSchemaReadiness();
    const id = parseInt((await params).id);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID rute tidak valid" }, { status: 400 });
    }

    const owned = await requireOwnedRute(id, context);
    if (owned instanceof NextResponse) return owned;

    const result = await sinkronkanPelangganRute(id, {
      tenantId: context.tenantId,
      isPilot: context.isPilot,
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("POST /api/rute/[id]/sync error:", err);
    return NextResponse.json({ error: "Gagal menyinkronkan rute" }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    await checkSchemaReadiness();
    const id = parseInt((await params).id);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID rute tidak valid" }, { status: 400 });
    }

    const owned = await requireOwnedRute(id, context);
    if (owned instanceof NextResponse) return owned;

    const body = await request.json();
    const rawHari = body.hariList || body.hari;
    const hariList: string[] | null = Array.isArray(rawHari)
      ? rawHari.map((h: unknown) => String(h).trim()).filter(Boolean)
      : typeof rawHari === "string"
      ? rawHari.split(",").map((s: string) => s.trim()).filter(Boolean)
      : null;
    const { pelangganId, jam } = body;

    const parsedPelangganId = parseInt(String(pelangganId), 10);
    if (!Number.isInteger(parsedPelangganId) || !hariList) {
      return NextResponse.json(
        { error: "pelangganId dan daftar hari (hari/hariList) wajib diisi" },
        { status: 400 }
      );
    }

    const result = await aturSettingHariPelanggan({
      ruteId: id,
      pelangganId: parsedPelangganId,
      hariList,
      jam: jam ?? null,
      scope: { tenantId: context.tenantId, isPilot: context.isPilot },
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    console.error("PUT /api/rute/[id]/sync error:", err);
    return NextResponse.json({ error: "Gagal memperbarui setting hari pelanggan" }, { status: 500 });
  }
}
