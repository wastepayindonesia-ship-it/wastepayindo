import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { requireTenantContext } from "@/lib/tenant";
import { KODE_REGEX, normalizeEstateStatus } from "@/lib/perumahan";
import { withTenantRequestContext } from "@/lib/tenant/authorized-request";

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

  if (context.estateScope === "deny" || (context.estateScope === "single_estate" && !context.estateId)) {
    return NextResponse.json({ error: "Akses perumahan tidak tersedia untuk akun ini." }, { status: 403 });
  }

  const url = new URL(request.url);
  const status = url.searchParams.get("status");

  const result = await withTenantRequestContext(request, context, (tx) =>
    tx.estate.findMany({
      where: {
        tenantId: context.tenantId,
        ...(status ? { status } : {}),
        ...(context.estateScope === "single_estate" ? { id: context.estateId! } : {}),
      },
      include: { _count: { select: { areas: true, houses: true } } },
      orderBy: [{ nama: "asc" }],
    })
  );
  if (!result.ok) return result.response;
  return NextResponse.json(result.data);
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

  if (context.estateScope !== "tenant_all") {
    return NextResponse.json({ error: "Akses pembuatan perumahan ditolak." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const kode = typeof body.kode === "string" ? body.kode.trim().toUpperCase() : "";
    const nama = typeof body.nama === "string" ? body.nama.trim() : "";

    if (!kode || !nama) {
      return NextResponse.json({ error: "Kode dan nama perumahan wajib diisi" }, { status: 400 });
    }
    if (!KODE_REGEX.test(kode)) {
      return NextResponse.json(
        { error: "Kode perumahan hanya boleh huruf, angka, '-' atau '_' (2-32 karakter)" },
        { status: 400 }
      );
    }

    const status = normalizeEstateStatus(body.status) ?? "aktif";
    if (body.status !== undefined && normalizeEstateStatus(body.status) === null) {
      return NextResponse.json(
        { error: "Status perumahan tidak valid (aktif | nonaktif | prospek)" },
        { status: 400 }
      );
    }

    const result = await withTenantRequestContext(request, context, async (tx) => {
    const estate = await tx.estate.create({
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
        status,
        catatan:
          typeof body.catatan === "string" && body.catatan.trim() ? body.catatan.trim() : null,
      },
    });

    await logAudit("create", "Estate", estate.id, null, { kode, nama, status }, { tx, tenantId: context.tenantId });
    return estate;
    });
    if (!result.ok) return result.response;
    return NextResponse.json(result.data, { status: 201 });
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
