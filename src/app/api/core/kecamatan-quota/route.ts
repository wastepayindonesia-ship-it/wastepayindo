import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  allocateMitraSlotInTx,
  getDepokKecamatanSlotSummaries,
  MAX_MITRA_PER_KECAMATAN,
  MIN_MITRA_PER_KECAMATAN,
} from "@/lib/depok-kecamatan";

export const dynamic = "force-dynamic";

/**
 * GET /api/core/kecamatan-quota — Monitor slot 11 kecamatan Depok (Superadmin only).
 */
export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const summaries = await getDepokKecamatanSlotSummaries();
  return NextResponse.json({
    success: true,
    minMitra: MIN_MITRA_PER_KECAMATAN,
    maxMitra: MAX_MITRA_PER_KECAMATAN,
    blankSpotCount: summaries.filter((s) => s.status === "BLANK_SPOT").length,
    openCount: summaries.filter((s) => s.status === "TERBUKA").length,
    fullCount: summaries.filter((s) => s.status === "PENUH").length,
    summaries,
  });
}

/**
 * PATCH /api/core/kecamatan-quota — Tetapkan mitra ke slot kecamatan Depok secara atomik (Superadmin only).
 */
export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session || session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const tenantId = String(body.tenantId || "").trim();
    const kecamatan = String(body.kecamatan || "").trim();
    const kelurahanFokus = body.kelurahanFokus ? String(body.kelurahanFokus).trim() : null;

    if (!tenantId || !kecamatan) {
      return NextResponse.json(
        { error: "tenantId dan kecamatan wajib diisi." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const alloc = await allocateMitraSlotInTx(tx, {
        tenantId,
        kecamatan,
        kelurahanFokus,
      });
      await tx.tenant.update({
        where: { id: tenantId },
        data: { kecamatanUtama: kecamatan },
      });
      return alloc;
    });

    return NextResponse.json({ success: true, allocation: result });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Gagal mengalokasikan slot kecamatan." },
      { status: 500 }
    );
  }
}
