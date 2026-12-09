import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import { getTenantFromRequest } from "@/lib/tenant";

const HapusAkunSchema = z.object({
  nama: z.string().trim().min(2, "Nama wajib diisi minimal 2 karakter").max(120),
  noTelepon: z.string().trim().min(8, "Nomor WhatsApp / Telepon tidak valid").max(25),
  kategoriAkun: z.enum(["pelanggan", "petugas", "mitra"]),
  kodePelanggan: z.string().trim().max(50).optional(),
  alasan: z.string().trim().max(500).optional(),
});

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const key = `hapus-akun:${ip}`;
    if (!(await allowAttempt(key, { max: 5, windowMs: 60 * 60 * 1000 }))) {
      const retry = retryAfterSeconds(key);
      return NextResponse.json(
        { error: `Terlalu banyak permintaan. Silakan coba lagi dalam ${Math.ceil(retry / 60)} menit.` },
        { status: 429, headers: { "Retry-After": String(retry) } }
      );
    }

    const body = await request.json();
    const parsed = HapusAkunSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data permohonan tidak lengkap." },
        { status: 400 }
      );
    }

    const tenantCtx = await getTenantFromRequest(request);
    const ticketRef = `DEL-${Date.now().toString(36).toUpperCase()}`;

    await prisma.auditLog.create({
      data: {
        aksi: "REQUEST_HAPUS_AKUN",
        entitas:
          parsed.data.kategoriAkun === "petugas"
            ? "Petugas"
            : parsed.data.kategoriAkun === "mitra"
            ? "Tenant"
            : "Pelanggan",
        entitasId: 0,
        dataBaru: JSON.stringify({
          ticketRef,
          nama: parsed.data.nama,
          noTelepon: parsed.data.noTelepon,
          kategoriAkun: parsed.data.kategoriAkun,
          kodePelanggan: parsed.data.kodePelanggan || null,
          alasan: parsed.data.alasan || null,
          ipAddress: ip,
        }),
        tenantId: tenantCtx.isValid && !tenantCtx.isCore ? tenantCtx.tenant.id : null,
      },
    });

    return NextResponse.json({
      ok: true,
      ticketRef,
      message:
        "Permohonan penghapusan akun dan data pribadi telah tercatat. Tim admin akan memverifikasi kepemilikan nomor dan menyelesaikan penghapusan maksimal dalam 7 hari kerja.",
    });
  } catch (error) {
    console.error("Error submitting account deletion request:", error);
    return NextResponse.json(
      { error: "Gagal mencatat permohonan penghapusan akun." },
      { status: 500 }
    );
  }
}
