import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  buildTenantFilter,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";

/**
 * Paket layanan langganan.
 *
 * SEC-19: `GET` sebelumnya mengembalikan paket seluruh tenant, dan `POST`
 * menulis baris tanpa `tenantId`. Sekarang baca di-scope tenant (baris
 * `tenantId = NULL` tetap terlihat sebagai paket default platform) dan tulis
 * selalu menempelkan `tenantId` dari konteks server.
 */
export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  const paket = await prisma.paket.findMany({
    where: buildTenantFilter(context.tenantId, context.isPilot),
    orderBy: { nama: "asc" },
  });
  return NextResponse.json(paket);
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const body = await request.json();
    const { kode, nama, harga, deskripsi } = body;

    if (!nama || !String(nama).trim()) {
      return NextResponse.json({ error: "Nama paket harus diisi" }, { status: 400 });
    }

    let hargaParsed: number | null = null;
    if (harga !== undefined && harga !== null && String(harga).trim() !== "") {
      hargaParsed = parseFloat(harga);
      if (!Number.isFinite(hargaParsed) || hargaParsed < 0) {
        return NextResponse.json({ error: "Harga harus angka tidak negatif" }, { status: 400 });
      }
    }

    const paket = await prisma.paket.create({
      data: {
        tenantId: context.tenantId,
        kode: kode && String(kode).trim() !== "" ? String(kode).trim() : null,
        nama: String(nama).trim(),
        harga: hargaParsed,
        deskripsi: deskripsi ?? null,
      },
    });

    await logAudit("create", "Paket", paket.id, undefined, {
      nama: paket.nama,
      harga: paket.harga,
    });

    return NextResponse.json(paket, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof TenantIsolationError) return handleTenantError(err);
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json({ error: "Kode paket sudah dipakai" }, { status: 409 });
    }
    console.error("POST /api/paket error:", err);
    return NextResponse.json({ error: "Gagal menambah paket" }, { status: 500 });
  }
}
