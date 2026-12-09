import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { createPayment, duitkuCallbackUrl, duitkuReturnUrl, truncateRaw } from "@/lib/duitku";
import { resolveTenantPaymentSettings } from "@/lib/duitku-tenant";
import { hitungRincian } from "@/lib/invoice";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import { getTenantFromRequest, buildTenantFilter } from "@/lib/tenant";

const BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

/**
 * POST /api/publik/duitku/transaction
 * Buat transaksi pembayaran online (Duitku) untuk satu tagihan — pola skylite.id.
 * Body: { kode, tagihanId, paymentMethod }
 * Response: { paymentUrl, orderId, reference, pembayaranId }
 *
 * Keamanan: rate limit per IP (pembuatan transaksi jarang dilakukan user
 * sah — limit ketat mencegah spam yang menghabiskan rate limit API Duitku).
 */
export async function POST(request: Request) {
  try {
    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json(
        { error: "Layanan pembayaran online hanya tersedia melalui portal mitra operasional." },
        { status: 403 }
      );
    }
    const tenantFilter = buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot);
    const paymentSettings = await resolveTenantPaymentSettings(tenantCtx.tenant);

    if (!paymentSettings.duitkuAktif) {
      return NextResponse.json(
        { error: "Pembayaran online belum diaktifkan. Hubungi pengelola." },
        { status: 503 }
      );
    }

    // Rate limit per IP — cegah spam pembuatan transaksi (DoS API Duitku)
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const key = `duitku-transaksi:${ip}`;
    if (!(await allowAttempt(key, { max: 10, windowMs: 15 * 60 * 1000 }))) {
      const retry = retryAfterSeconds(key);
      return NextResponse.json(
        { error: `Terlalu banyak permintaan. Coba lagi dalam ${Math.ceil(retry / 60)} menit.` },
        { status: 429, headers: { "Retry-After": String(retry) } }
      );
    }

    const body = await request.json();
    const { kode, tagihanId, paymentMethod, forceNew } = body;
    if (!kode || !tagihanId || !paymentMethod) {
      return NextResponse.json(
        { error: "Data tidak lengkap (kode, tagihanId, paymentMethod wajib)" },
        { status: 400 }
      );
    }

    const pelanggan = await prisma.pelanggan.findFirst({
      where: {
        kodePelanggan: String(kode).trim(),
        ...tenantFilter,
      },
      select: {
        id: true,
        nama: true,
        noTelepon: true,
        deletedAt: true,
        skemaBayar: true,
        indukKolektif: { select: { nama: true } },
      },
    });
    if (!pelanggan || pelanggan.deletedAt) {
      return NextResponse.json({ error: "Kode pelanggan tidak ditemukan" }, { status: 404 });
    }

    // Cegah pembuatan transaksi online untuk anggota kolektif
    if (pelanggan.skemaBayar === "kolektif_anggota") {
      const namaKoordinator = pelanggan.indukKolektif?.nama || "Koordinator Lingkungan";
      return NextResponse.json(
        {
          error: `Tagihan ini dikelola secara kolektif satu pintu oleh ${namaKoordinator}. Pembayaran mandiri online tidak diizinkan.`,
        },
        { status: 403 }
      );
    }

    const tagihan = await prisma.tagihan.findFirst({
      where: {
        id: parseInt(tagihanId),
        ...tenantFilter,
      },
      select: {
        id: true, pelangganId: true, jumlah: true, denda: true,
        status: true, bulan: true, tahun: true,
      },
    });
    if (!tagihan || tagihan.pelangganId !== pelanggan.id) {
      return NextResponse.json({ error: "Tagihan tidak ditemukan" }, { status: 404 });
    }
    if (tagihan.status === "lunas" || tagihan.status === "dibatalkan") {
      return NextResponse.json(
        { error: "Tagihan sudah lunas atau dibatalkan" },
        { status: 400 }
      );
    }

    // Validasi urutan pembayaran (Sequential Billing Rule):
    // Pelanggan harus melunasi tagihan periode sebelumnya terlebih dahulu sebelum membayar periode masa depan.
    const olderUnpaid = await prisma.tagihan.findFirst({
      where: {
        pelangganId: pelanggan.id,
        deletedAt: null,
        status: { in: ["belum_bayar", "tunggakan"] },
        ...tenantFilter,
        OR: [
          { tahun: { lt: tagihan.tahun } },
          { tahun: tagihan.tahun, bulan: { lt: tagihan.bulan } },
        ],
      },
      orderBy: [{ tahun: "asc" }, { bulan: "asc" }],
      select: { id: true, bulan: true, tahun: true, noInvoice: true },
    });

    if (olderUnpaid) {
      return NextResponse.json(
        {
          error: `Harap selesaikan tagihan periode ${olderUnpaid.bulan}/${olderUnpaid.tahun} (${olderUnpaid.noInvoice || "sebelumnya"}) terlebih dahulu sebelum membayar tagihan ini.`,
          olderUnpaidInvoice: olderUnpaid.noInvoice,
        },
        { status: 400 }
      );
    }

    // Cek apakah ada pembayaran manual (transfer/tunai) yang sedang pending menunggu verifikasi
    const existingManualPending = await prisma.pembayaran.findFirst({
      where: {
        tagihanId: tagihan.id,
        metode: { in: ["transfer", "tunai", "ewallet", "virtual_account"] },
        status: "pending",
        ...tenantFilter,
      },
      select: { id: true, metode: true },
    });
    if (existingManualPending) {
      return NextResponse.json(
        {
          error: "Tagihan ini sedang dalam proses verifikasi bukti pembayaran oleh admin. Anda tidak perlu membayar ulang.",
        },
        { status: 409 }
      );
    }

    // Total yang ditagih = jumlah + PPN + denda — sinkron dengan invoice & TenantPaymentConfig
    const totalTagihan = hitungRincian(tagihan.jumlah, tagihan.denda).total;

    const metodeUpper = String(paymentMethod).trim().toUpperCase();
    const isQris = metodeUpper === "QR" || metodeUpper === "SQ" || metodeUpper === "SP";
    const biayaAdmin = isQris ? paymentSettings.qrisAdminFee : 0;
    const total = totalTagihan + biayaAdmin;

    // Reuse transaksi pending yang masih aktif jika metode pembayarannya sama & dibuat dalam 30 menit (kecuali diminta cetak baru: forceNew === true)
    if (!forceNew) {
      const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);
      const existing = await prisma.pembayaran.findFirst({
        where: {
          tagihanId: tagihan.id,
          metode: "duitku",
          status: "pending",
          createdAt: { gte: thirtyMinutesAgo },
          ...tenantFilter,
          duitkuTransaction: {
            is: {
              paymentMethod: metodeUpper,
              // Selama bukan status final gagal/expired ("02"), paymentUrl masih aktif
              NOT: { statusCode: "02" },
            },
          },
        },
        include: { duitkuTransaction: true },
        orderBy: { id: "desc" },
      });
      if (existing?.duitkuTransaction?.paymentUrl) {
        let existingQrString: string | null = null;
        let existingVaNumber: string | null = null;
        if (existing.duitkuTransaction.rawResponse) {
          try {
            const raw = JSON.parse(existing.duitkuTransaction.rawResponse);
            existingQrString = raw.qrString || null;
            existingVaNumber = raw.vaNumber || null;
          } catch {}
        }
        return NextResponse.json({
          paymentUrl: existing.duitkuTransaction.paymentUrl,
          orderId: existing.duitkuTransaction.orderId,
          reference: existing.duitkuTransaction.reference,
          pembayaranId: existing.id,
          reused: true,
          qrString: existingQrString,
          vaNumber: existingVaNumber,
          biayaAdmin,
          totalBayar: existing.duitkuTransaction.amount ?? total,
        });
      }
    }

    // OrderId acak (tidak dapat ditebak/enumerasi) — hindari IDOR via endpoint status publik
    const orderId = `DW-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || undefined;

    // Panggil API Duitku di luar transaksi DB agar tidak menahan connection pool/timeout
    const dt = await createPayment({
      orderId,
      amount: total,
      paymentMethod: metodeUpper,
      productDetails: `Iuran sampah ${BULAN[tagihan.bulan - 1]} ${tagihan.tahun} — ${pelanggan.nama}${biayaAdmin ? ` (termasuk biaya layanan sistem Rp ${biayaAdmin.toLocaleString("id-ID")})` : ""}`,
      customerVaName: pelanggan.nama,
      phoneNumber: pelanggan.noTelepon || undefined,
      callbackUrl: duitkuCallbackUrl(host),
      returnUrl: duitkuReturnUrl(host),
      merchantCodeOverride: paymentSettings.gatewayCreds?.merchantCode,
      apiKeyOverride: paymentSettings.gatewayCreds?.apiKey,
    });

    // Simpan pembayaran pending & detail transaksi Duitku secara atomik
    const hasil = await prisma.$transaction(async (tx) => {
      // Batalkan transaksi gateway pending sebelumnya pada tagihan ini (agar antrean admin tidak menumpuk draf ganda)
      await tx.pembayaran.updateMany({
        where: {
          tagihanId: tagihan.id,
          metode: "duitku",
          status: "pending",
        },
        data: {
          status: "ditolak",
          catatan: `Digantikan sesi pembayaran baru (${metodeUpper})`,
        },
      });

      const p = await tx.pembayaran.create({
        data: {
          tagihanId: tagihan.id,
          pelangganId: pelanggan.id,
          jumlah: total,
          metode: "duitku",
          status: "pending",
          catatan: `Payment Gateway Via Duitku (${metodeUpper})${biayaAdmin ? ` — biaya layanan sistem web Rp ${biayaAdmin.toLocaleString("id-ID")}` : ""}`,
          tenantId: tenantCtx.tenant.id,
        },
      });

      await tx.duitkuTransaction.create({
        data: {
          orderId,
          pembayaranId: p.id,
          paymentUrl: dt.paymentUrl || null,
          reference: dt.reference || null,
          paymentMethod: metodeUpper,
          statusCode: "01", // Default "01" (proses/pending pembayaran di Duitku)
          statusMessage: dt.statusMessage || "PROCESS",
          amount: dt.amount ? Number(dt.amount) : total,
          rawResponse: truncateRaw(dt),
          tenantId: tenantCtx.tenant.id,
        },
      });

      return {
        p,
        orderId,
        reference: dt.reference || null,
        paymentUrl: dt.paymentUrl || "",
        qrString: dt.qrString || null,
        vaNumber: dt.vaNumber || null,
        biayaAdmin,
        totalBayar: total,
      };
    });

    return NextResponse.json(hasil);
  } catch (error) {
    // Detail error (pesan dari API Duitku / stack) hanya untuk log server —
    // jangan diekspos ke client (bisa bocorkan detail konfigurasi internal).
    console.error("Duitku transaction error:", error);
    const msg = error instanceof Error ? error.message : "";
    if (/payment channel not available|channel.*tidak tersedia/i.test(msg)) {
      return NextResponse.json(
        { error: "Metode pembayaran ini tidak tersedia di penyedia — pilih metode lain." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: `Gagal membuat transaksi pembayaran. Detail error: ${msg}` }, { status: 500 });
  }
}
