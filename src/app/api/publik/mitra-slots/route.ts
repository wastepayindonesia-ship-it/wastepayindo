import { NextResponse } from "next/server";
import {
  getDepokKecamatanSlotSummaries,
  MAX_MITRA_PER_KECAMATAN,
  MIN_MITRA_PER_KECAMATAN,
} from "@/lib/depok-kecamatan";

export const dynamic = "force-dynamic";

/**
 * GET /api/publik/mitra-slots
 * Menampilkan status kuota kemitraan 11 kecamatan Kota Depok (minimal 1, maksimal 5 mitra per kecamatan).
 */
export async function GET() {
  const summaries = await getDepokKecamatanSlotSummaries();
  return NextResponse.json({
    success: true,
    kota: "Kota Depok",
    minMitraPerKecamatan: MIN_MITRA_PER_KECAMATAN,
    maxMitraPerKecamatan: MAX_MITRA_PER_KECAMATAN,
    totalKecamatan: summaries.length,
    kecamatans: summaries.map((s) => ({
      kecamatan: s.kecamatan,
      status: s.status,
      occupiedSlots: s.occupiedSlots,
      maxMitra: s.maxMitra,
      minMitra: s.minMitra,
      remainingSlots: s.remainingSlots,
      waitlistCount: s.waitlistCount,
    })),
  });
}
