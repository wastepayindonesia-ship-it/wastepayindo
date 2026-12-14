import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import {
  assertTenantOwnership,
  buildTenantFilter,
  handleTenantError,
  requireTenantContext,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function GET(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;

    const where = context.isCore
      ? {}
      : buildTenantFilter(context.tenantId, context.isPilot);

    const categories = await db.kategoriPickup.findMany({
      where,
      orderBy: { id: "asc" },
      include: {
        _count: {
          select: { pesananPickup: true },
        },
      },
    });

    return NextResponse.json({ ok: true, data: categories }, { headers: buildCorsHeaders(request) });
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error fetching admin kategori pickup:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memuat kategori pickup" },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}

export async function POST(request: Request) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;

    const body = await request.json();
    const { kode, nama, deskripsi, satuanMuatan, tarifDasar, tarifPerUnit, armadaStandar, icon, aktif } = body;

    if (!kode || !nama || !satuanMuatan || tarifDasar === undefined) {
      return NextResponse.json(
        { ok: false, error: "Kode, nama, satuan muatan, dan tarif dasar wajib diisi." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const cleanKode = kode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (!cleanKode) {
      return NextResponse.json(
        { ok: false, error: "Format kode tidak valid. Gunakan huruf kecil, angka, atau tanda minus/garis bawah." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const existing = await db.kategoriPickup.findUnique({
      where: { kode: cleanKode },
    });
    if (existing) {
      assertTenantOwnership(existing, context.tenantId, "Kategori Pickup", context.isPilot);
      return NextResponse.json(
        { ok: false, error: `Kode '${cleanKode}' sudah digunakan oleh kategori lain.` },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const parsedTarifDasar = Number(tarifDasar);
    if (!Number.isFinite(parsedTarifDasar) || parsedTarifDasar < 0) {
      return NextResponse.json(
        { ok: false, error: "Tarif dasar harus berupa angka valid >= 0." },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    let parsedTarifPerUnit: number | null = null;
    if (tarifPerUnit !== undefined && tarifPerUnit !== null && tarifPerUnit !== "") {
      const num = Number(tarifPerUnit);
      if (!Number.isFinite(num) || num < 0) {
        return NextResponse.json(
          { ok: false, error: "Tarif per unit harus berupa angka valid >= 0." },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      parsedTarifPerUnit = num;
    }

    const created = await db.kategoriPickup.create({
      data: {
        kode: cleanKode,
        nama: nama.trim(),
        deskripsi: deskripsi?.trim() || null,
        satuanMuatan: satuanMuatan.trim(),
        tarifDasar: parsedTarifDasar,
        tarifPerUnit: parsedTarifPerUnit,
        armadaStandar: armadaStandar || "pickup",
        icon: icon || "Hammer",
        aktif: aktif !== undefined ? Boolean(aktif) : true,
        tenantId: context.tenantId,
      },
    });

    await logAudit("create", "KategoriPickup", created.id, undefined, {
      kode: created.kode,
      nama: created.nama,
      tarifDasar: created.tarifDasar,
    });

    return NextResponse.json(
      { ok: true, message: "Kategori pickup baru berhasil ditambahkan", data: created },
      { status: 201, headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error creating admin kategori pickup:", error);
    return NextResponse.json(
      { ok: false, error: "Terjadi kesalahan server saat menambah kategori pickup." },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
