import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requireTenantContext } from "@/lib/tenant";

const DEFAULT_PAKET = [
  { nama: "Paket A (2x/minggu)", harga: 30000, deskripsi: "Pengangkutan 2 kali seminggu (Senin & Kamis)" },
  { nama: "Paket B (3x/minggu)", harga: 45000, deskripsi: "Pengangkutan 3 kali seminggu (Senin, Rabu, Jumat)" },
  { nama: "Paket C (6x/minggu)", harga: 65000, deskripsi: "Pengangkutan setiap hari kecuali Minggu" },
  { nama: "Paket D (Premium)", harga: 100000, deskripsi: "Pengangkutan setiap hari + prioritas layanan" },
];

/**
 * Seed paket default untuk tenant aktif.
 *
 * SEC-19: sebelumnya `findFirst({ where: { nama } })` dan `create({ data: p })`
 * tanpa `tenantId` — endpoint ini menulis paket global dan menganggap paket
 * tenant lain sebagai "sudah ada". Sekarang seluruh operasi di-scope ke tenant
 * pemanggil.
 */
export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    let created = 0;
    for (const p of DEFAULT_PAKET) {
      const existing = await prisma.paket.findFirst({
        where: { tenantId: context.tenantId, nama: p.nama },
      });
      if (existing) continue;

      const paket = await prisma.paket.create({
        data: { ...p, tenantId: context.tenantId },
      });
      await logAudit("create", "Paket", paket.id, undefined, {
        nama: paket.nama,
        harga: paket.harga,
        seed: true,
      });
      created++;
    }

    return NextResponse.json({ message: `${created} paket berhasil dibuat` });
  } catch {
    return NextResponse.json({ error: "Gagal membuat paket" }, { status: 500 });
  }
}
