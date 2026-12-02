import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { kirimNotifUpdateKomplainPelanggan } from "@/lib/server/komplain-notif";

const normalizeKomplainStatus = (s?: string | null) => (s === "diproses" ? "proses" : s || "");

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = parseInt((await params).id, 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID komplain tidak valid" }, { status: 400 });
    }

    const body = await request.json();
    const { status, tanggapan } = body;

    // Normalisasi: jika ada input "diproses", petakan ke "proses"
    const normalizedStatus = status === "diproses" ? "proses" : status;

    // Status valid
    const STATUS_VALID = ["baru", "proses", "selesai", "ditolak"];
    if (normalizedStatus && !STATUS_VALID.includes(normalizedStatus)) {
      return NextResponse.json({ error: "Status tidak valid" }, { status: 400 });
    }

    const existing = await prisma.komplain.findUnique({
      where: { id },
      select: { id: true, status: true, tanggapan: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Komplain tidak ditemukan" }, { status: 404 });
    }

    // resolvedById dari session — bukan dari body (anti spoofing)
    const session = await getSession();

    const statusChanged = Boolean(
      normalizedStatus && normalizeKomplainStatus(normalizedStatus) !== normalizeKomplainStatus(existing.status)
    );

    let komplain;
    let shouldNotify = false;

    if (normalizedStatus === "selesai") {
      // Atomic claim untuk mencegah pengiriman notif selesai ganda jika terjadi klik ganda / paralel
      const claimed = await prisma.komplain.updateMany({
        where: { id, status: { not: "selesai" } },
        data: {
          status: "selesai",
          ...(tanggapan !== undefined ? { tanggapan } : {}),
          resolvedById: session?.id ?? null,
        },
      });

      if (claimed.count > 0) {
        shouldNotify = true;
        komplain = await prisma.komplain.findUnique({
          where: { id },
          include: {
            pelanggan: { select: { id: true, nama: true, noTelepon: true } },
          },
        });
      } else {
        komplain =
          tanggapan !== undefined && tanggapan !== existing.tanggapan
            ? await prisma.komplain.update({
                where: { id },
                data: { tanggapan },
                include: {
                  pelanggan: { select: { id: true, nama: true, noTelepon: true } },
                },
              })
            : await prisma.komplain.findUnique({
                where: { id },
                include: {
                  pelanggan: { select: { id: true, nama: true, noTelepon: true } },
                },
              });
      }
    } else {
      komplain = await prisma.komplain.update({
        where: { id },
        data: {
          ...(normalizedStatus ? { status: normalizedStatus } : {}),
          ...(tanggapan !== undefined ? { tanggapan } : {}),
          ...(normalizedStatus === "ditolak" ? { resolvedById: session?.id ?? null } : {}),
        },
        include: {
          pelanggan: {
            select: { id: true, nama: true, noTelepon: true },
          },
        },
      });
      shouldNotify = statusChanged;
    }

    if (!komplain) {
      return NextResponse.json({ error: "Komplain tidak ditemukan" }, { status: 404 });
    }

    // Kirim notifikasi WA ke pelanggan hanya saat status benar-benar berubah (dan idempoten untuk "selesai")
    if (shouldNotify && komplain.pelanggan?.noTelepon) {
      try {
        await kirimNotifUpdateKomplainPelanggan({
          tiketId: komplain.id,
          pelangganId: komplain.pelanggan.id,
          namaPelanggan: komplain.pelanggan.nama,
          noTelepon: komplain.pelanggan.noTelepon,
          status: komplain.status,
          tanggapan: tanggapan ?? komplain.tanggapan,
          tenantId: komplain.tenantId,
        });
      } catch (err) {
        console.error("[Komplain WA Notification Error]:", err);
      }
    }

    await logAudit("update", "Komplain", id, { id }, { status: komplain.status });
    return NextResponse.json(komplain);
  } catch {
    return NextResponse.json({ error: "Gagal mengupdate komplain" }, { status: 500 });
  }
}
