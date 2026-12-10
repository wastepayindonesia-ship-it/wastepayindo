import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { recordCommissionLedgerTx } from "@/lib/commission";
import { hitungRincian, labelMetodePembayaran } from "@/lib/invoice";
import { getSession } from "@/lib/auth";
import { getPetugasKelurahan, PETUGAS_SCOPE_ALL } from "@/lib/scope";
import {
  buildTagihanWa,
  isWaEnabled,
  kirimNotifikasi,
  kirimReportOwner,
  templateLaporanPembayaranOwner,
  templatePembayaranDiterima,
} from "@/lib/wa";
import { persistBase64Image } from "@/lib/server/media-storage";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { tagihanId, pelangganId, jumlah, metode, catatan, buktiBayar } = body;

    if (!tagihanId || !pelangganId || !jumlah || !metode) {
      return NextResponse.json(
        { error: "Data tidak lengkap" },
        { status: 400 }
      );
    }

    // Petugas boleh mencatat pembayaran tunai hanya jika punya jabatan tagih
    const session = await getSession();
    if (session && session.role === "petugas") {
      const profil = await prisma.petugas.findUnique({
        where: { userId: session.id },
        select: { jabatan: true },
      });
      const jabatan = (profil?.jabatan || "").split(",");
      if (!jabatan.includes("tagih")) {
        return NextResponse.json(
          { error: "Jabatan Anda tidak berwenang mencatat pembayaran" },
          { status: 403 }
        );
      }
      if (metode !== "tunai") {
        return NextResponse.json(
          { error: "Petugas tagih hanya bisa mencatat pembayaran tunai — non-tunai lewat unggah bukti/gateway" },
          { status: 403 }
        );
      }
    }

    const tagihan = await prisma.tagihan.findUnique({
      where: { id: parseInt(tagihanId) },
      include: {
        pelanggan: {
          select: {
            id: true,
            tenantId: true,
            nama: true,
            noTelepon: true,
            kodePelanggan: true,
            kelurahanId: true,
            sumberAkuisisi: true,
            komisiRate: true,
          },
        },
      },
    });

    if (!tagihan) {
      return NextResponse.json({ error: "Tagihan tidak ditemukan" }, { status: 404 });
    }
    if (tagihan.pelangganId !== parseInt(pelangganId)) {
      return NextResponse.json(
        { error: "Tagihan tidak cocok dengan pelanggan" },
        { status: 400 }
      );
    }

    // Petugas tagih hanya boleh mencatat pembayaran pelanggan di kelurahannya sendiri
    // (nonaktif sementara — PETUGAS_SCOPE_ALL = semua kelurahan).
    if (session && session.role === "petugas" && !PETUGAS_SCOPE_ALL) {
      const kelurahanId = await getPetugasKelurahan(session.id);
      if (!kelurahanId || tagihan.pelanggan.kelurahanId !== kelurahanId) {
        return NextResponse.json(
          { error: "Pelanggan di luar wilayah Anda" },
          { status: 403 }
        );
      }
    }

    if (tagihan.status === "lunas" || tagihan.status === "dibatalkan") {
      return NextResponse.json(
        { error: `Tagihan sudah ${tagihan.status === "lunas" ? "lunas" : "dibatalkan"}` },
        { status: 400 }
      );
    }

    // Nominal minimal = jumlah + PPN 11% + denda (konsisten dengan invoice & gateway)
    const nominal = parseFloat(jumlah);
    const totalTagihan = hitungRincian(tagihan.jumlah, tagihan.denda).total;
    if (nominal < totalTagihan) {
      return NextResponse.json(
        { error: `Nominal kurang: minimal ${totalTagihan}` },
        { status: 400 }
      );
    }

    // Jika admin yang catat tunai -> langsung lunas.
    // Jika petugas yang catat tunai -> pending (menunggu rekonsiliasi & setor bukti ke admin di kantor).
    // Non-tunai selalu pending menunggu verifikasi.
    const metodeTunai = metode === "tunai";
    const isAdmin = session?.role === "admin" || session?.role === "superadmin";
    const autoApproveTunai = metodeTunai && isAdmin;

    const pembayaran = await prisma.$transaction(async (tx) => {
      const savedBuktiBayar = await persistBase64Image(buktiBayar, "pembayaran");
      const created = await tx.pembayaran.create({
        data: {
          tagihanId: parseInt(tagihanId),
          pelangganId: parseInt(pelangganId),
          tenantId: tagihan.tenantId ?? tagihan.pelanggan.tenantId ?? session?.tenantId ?? null,
          jumlah: nominal,
          metode,
          buktiBayar: savedBuktiBayar || null,
          catatan: catatan || null,
          status: autoApproveTunai ? "terverifikasi" : "pending",
          // Siapa yang mencatat/menerima — penting utk rekonsiliasi kas harian
          verifiedById: autoApproveTunai ? (session?.id ?? null) : null, // hanya diverifikasi otomatis jika admin
        },
      });

      if (autoApproveTunai) {
        const updateResult = await tx.tagihan.updateMany({
          where: { id: parseInt(tagihanId), status: { notIn: ["lunas", "dibatalkan"] } },
          data: { status: "lunas", tanggalLunas: new Date() },
        });
        if (updateResult.count === 0) {
          throw new Error("Tagihan sudah lunas atau dibatalkan");
        }
        const effectiveTenantId =
          tagihan.tenantId ?? tagihan.pelanggan.tenantId ?? session?.tenantId ?? null;
        if (effectiveTenantId) {
          await recordCommissionLedgerTx(tx, {
            tenantId: effectiveTenantId,
            pembayaranId: created.id,
            tarif: tagihan.jumlah,
            sumberAkuisisi: tagihan.pelanggan.sumberAkuisisi,
            komisiRateOverride: tagihan.pelanggan.komisiRate,
            isOnlinePoolPayment: false,
            metodeLabel: metode,
          });
        }
      }

      return created;
    });

    await logAudit("create", "Pembayaran", pembayaran.id, undefined, {
      tagihanId: pembayaran.tagihanId,
      pelangganId: pembayaran.pelangganId,
      jumlah: pembayaran.jumlah,
      metode: pembayaran.metode,
      status: pembayaran.status,
    });

    // Jika admin mencatat pembayaran tunai langsung lunas, kirim WA ke pelanggan & report owner
    if (autoApproveTunai && isWaEnabled()) {
      try {
        const labelMetode = labelMetodePembayaran(pembayaran.metode);
        if (tagihan.pelanggan.noTelepon) {
          const tWa = buildTagihanWa(
            {
              noInvoice: tagihan.noInvoice,
              bulan: tagihan.bulan,
              tahun: tagihan.tahun,
              jumlah: tagihan.jumlah,
              denda: tagihan.denda,
              jatuhTempo: tagihan.jatuhTempo,
            },
            tagihan.pelanggan.nama
          );
          const totalBayar = pembayaran.jumlah || tagihan.jumlah;
          const adminGateway = Math.max(0, totalBayar - tagihan.jumlah);
          const tPelanggan = await templatePembayaranDiterima(tWa, labelMetode, {
            pokok: tagihan.jumlah,
            biayaAdmin: adminGateway,
            totalBayar: totalBayar,
          });
          await kirimNotifikasi({
            tipe: "pembayaran_diterima",
            ...tPelanggan,
            pelangganId: tagihan.pelanggan.id,
            noTelepon: tagihan.pelanggan.noTelepon,
            tenantId: tagihan.tenantId ?? tagihan.pelanggan.tenantId ?? null,
          });
        }

        const tOwner = await templateLaporanPembayaranOwner({
          noInvoice: tagihan.noInvoice || `#${tagihan.id}`,
          namaPelanggan: tagihan.pelanggan.nama,
          kodePelanggan: tagihan.pelanggan.kodePelanggan,
          nominal: pembayaran.jumlah,
          metode: labelMetode,
          waktu: new Date(),
          keterangan: catatan || "Pembayaran tunai dicatat admin di kantor",
        });
        await kirimReportOwner({
          tipe: "laporan_pembayaran_owner",
          judul: tOwner.judul,
          pesan: tOwner.pesan,
          pelangganId: tagihan.pelanggan.id,
        });
      } catch (err) {
        console.error("[Pembayaran Tunai] Gagal kirim WA:", err);
      }
    }

    return NextResponse.json(
      {
        ...pembayaran,
        message: autoApproveTunai
          ? "Pembayaran tunai dicatat dan tagihan lunas"
          : "Pembayaran dicatat, menunggu verifikasi admin setelah rekonsiliasi setor kas",
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Gagal mencatat pembayaran" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tagihanId = searchParams.get("tagihanId");
  const pelangganId = searchParams.get("pelangganId");
  const status = searchParams.get("status");
  // ?saya=1 → petugas tagih: pembayaran pelanggan di wilayahnya
  const saya = searchParams.get("saya") === "1";

  // Validasi status enum
  const STATUS_VALID = ["pending", "terverifikasi", "ditolak"];
  if (status && !STATUS_VALID.includes(status)) {
    return NextResponse.json({ error: "Status tidak valid" }, { status: 400 });
  }

  const where: Prisma.PembayaranWhereInput = {};
  if (tagihanId) where.tagihanId = parseInt(tagihanId);
  if (pelangganId) where.pelangganId = parseInt(pelangganId);
  if (status) where.status = status;
  if (saya) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!PETUGAS_SCOPE_ALL) {
      const kelurahanId = await getPetugasKelurahan(session.id);
      if (!kelurahanId) {
        return NextResponse.json({ error: "Akun belum ter-link ke kelurahan petugas" }, { status: 403 });
      }
      where.pelanggan = { kelurahanId };
    }
  }

  const pembayaran = await prisma.pembayaran.findMany({
    where,
    include: {
      pelanggan: { select: { id: true, nama: true, kodePelanggan: true } },
      tagihan: { select: { bulan: true, tahun: true, jumlah: true } },
      duitkuTransaction: {
        select: { orderId: true, statusCode: true, paymentUrl: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // Normalisasi buktiBayar agar hemat bandwidth jika berupa base64 besar,
  // dan pastikan URL disk / uploads dapat langsung diakses
  const mapped = pembayaran.map((p) => {
    let bukti = p.buktiBayar;
    if (bukti) {
      const trimmed = bukti.trim();
      const isBase64Payload =
        trimmed.startsWith("data:image/") ||
        trimmed.startsWith("/9j/") ||
        trimmed.startsWith("/9j+") ||
        (!trimmed.startsWith("/") && !trimmed.startsWith("http") && trimmed.length > 200);

      if (trimmed.startsWith("uploads/")) {
        bukti = `/${trimmed}`;
      } else if (isBase64Payload) {
        // Base64 dialihkan ke endpoint on-demand agar response JSON tidak membengkak
        bukti = `/api/pembayaran/${p.id}/bukti`;
      }
    }
    return { ...p, buktiBayar: bukti };
  });

  return NextResponse.json(mapped);
}
