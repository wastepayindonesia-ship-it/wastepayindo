import { NextResponse } from "next/server";
import { updateTunggakan } from "@/lib/tagihan";
import { resolveTenantPaymentSettings } from "@/lib/duitku-tenant";
import { prisma } from "@/lib/prisma";
import {
  getTagihanByNoInvoice,
  hitungRincian,
} from "@/lib/invoice";
import { getPajakDaerahRate } from "@/lib/pengaturan";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import { getTenantFromRequest } from "@/lib/tenant";

/**
 * GET /api/publik/tagihan-detail?invoice=INV/XXX/202606
 * (atau ?merchantOrderId=DW-...)
 * Detail tagihan publik berdasarkan nomor invoice (tanpa auth).
 * Dipakai oleh halaman /bayar-tagihan dan /invoice-tagihan.
 *
 * Keamanan: nomor invoice mengandung kode pelanggan (enumerable), jadi
 * endpoint ini diberi rate limit per IP + Cache-Control no-store agar
 * tidak bisa di-scrape massal. (Data yang diekspos juga dibatasi —
 * alamat & noTelepon tidak dikembalikan.)
 */
export async function GET(request: Request) {
  try {
    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json(
        { error: "Layanan tagihan warga hanya tersedia melalui portal mitra operasional." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const invoiceParam = searchParams.get("invoice")?.trim();
    const merchantOrderId = searchParams.get("merchantOrderId")?.trim();

    // Rate limit per IP DULU (sebelum validasi invoice) — request dengan invoice
    // invalid pun ikut dihitung, sehingga enumerasi nomor invoice tetap terhambat.
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const key = `tagihan-detail:${ip}`;
    if (!(await allowAttempt(key, { max: 60, windowMs: 15 * 60 * 1000 }))) {
      const retry = retryAfterSeconds(key);
      return NextResponse.json(
        { error: `Terlalu banyak permintaan. Coba lagi dalam ${Math.ceil(retry / 60)} menit.` },
        { status: 429, headers: { "Retry-After": String(retry) } }
      );
    }

    let invoice = invoiceParam;

    if (!invoice && merchantOrderId) {
      // Jika kembali dari Duitku, kita dapat merchantOrderId, cari noInvoice-nya
      const dt = await prisma.duitkuTransaction.findUnique({
        where: { orderId: merchantOrderId },
        include: {
          pembayaran: {
            include: { tagihan: true }
          }
        }
      });
      const belongs = dt && (dt.tenantId === tenantCtx.tenant.id || (tenantCtx.isPilot && !dt.tenantId));
      if (belongs && dt?.pembayaran?.tagihan?.noInvoice) {
        invoice = dt.pembayaran.tagihan.noInvoice;
      }
    }

    if (!invoice) {
      return NextResponse.json({ error: "Nomor invoice atau ID order wajib diisi" }, { status: 400 });
    }

    try {
      await updateTunggakan();
    } catch (tunggakanErr) {
      console.warn("[tagihan-detail] updateTunggakan fallback skipped:", tunggakanErr);
    }

    const tagihan = await getTagihanByNoInvoice(invoice, {
      tenantId: tenantCtx.tenant.id,
      isPilot: tenantCtx.isPilot,
    });
    if (!tagihan) {
      return NextResponse.json({ error: `Tagihan tidak ditemukan untuk invoice: ${invoice}` }, { status: 404 });
    }

    const ppnRate = await getPajakDaerahRate();
    const rincian = hitungRincian(tagihan.jumlah, tagihan.denda, ppnRate);
    const paymentSettings = await resolveTenantPaymentSettings(tenantCtx.tenant);
    const pembayaranLunas = tagihan.pembayaran.find(
      (p) => p.status === "terverifikasi" || p.status === "lunas"
    );
    // Hanya pembayaran manual (transfer/tunai) yang butuh review verifikasi admin
    const pembayaranPending = tagihan.pembayaran.find(
      (p) => p.status === "pending" && p.metode !== "duitku"
    );
    // Sesi gateway QRIS/Duitku yang masih aktif (belum dibayar warga)
    const sesiGatewayAktif = tagihan.pembayaran.find(
      (p) => p.status === "pending" && p.metode === "duitku"
    );
    // Transaksi Duitku terakhir (jika ada) untuk fallback pemeriksaan status gateway
    const lastDuitkuPayment = tagihan.pembayaran.find(
      (p) => p.metode === "duitku" && p.duitkuTransaction?.orderId
    );

    // Deteksi apakah pelanggan ini memiliki tunggakan/tagihan belum lunas dari periode sebelumnya
    let olderUnpaidBill: { id: number; bulan: number; tahun: number; noInvoice: string | null } | null = null;
    if (tagihan.status !== "lunas" && tagihan.status !== "dibatalkan") {
      const older = await prisma.tagihan.findFirst({
        where: {
          pelangganId: tagihan.pelanggan.id,
          deletedAt: null,
          status: { in: ["belum_bayar", "tunggakan"] },
          ...(tenantCtx.tenant.id ? { tenantId: tenantCtx.tenant.id } : {}),
          OR: [
            { tahun: { lt: tagihan.tahun } },
            { tahun: tagihan.tahun, bulan: { lt: tagihan.bulan } },
          ],
        },
        orderBy: [{ tahun: "asc" }, { bulan: "asc" }],
        select: { id: true, bulan: true, tahun: true, noInvoice: true },
      });
      if (older) {
        olderUnpaidBill = {
          id: older.id,
          bulan: older.bulan,
          tahun: older.tahun,
          noInvoice: older.noInvoice,
        };
      }
    }

    return NextResponse.json({
      id: tagihan.id,
      noInvoice: tagihan.noInvoice,
      status: tagihan.status,
      bulan: tagihan.bulan,
      tahun: tagihan.tahun,
      jumlah: tagihan.jumlah,
      denda: tagihan.denda || 0,
      ppn: rincian.ppn,
      ppnRate: ppnRate,
      total: rincian.total,
      duitkuAktif: paymentSettings.duitkuAktif,
      paymentInfo: {
        qrisAdminFee: paymentSettings.qrisAdminFee,
        bankName: paymentSettings.bankName,
        bankAccountNumber: paymentSettings.bankAccountNumber,
        bankAccountHolder: paymentSettings.bankAccountHolder,
        hasManualBank: paymentSettings.hasManualBank,
        whatsappAdmin: paymentSettings.whatsappAdmin,
      },
      jatuhTempo: tagihan.jatuhTempo,
      tanggalLunas: tagihan.tanggalLunas,
      keterangan: tagihan.keterangan,
      olderUnpaidBill,
      pelanggan: {
        id: tagihan.pelanggan.id,
        nama: tagihan.pelanggan.nama,
        kodePelanggan: tagihan.pelanggan.kodePelanggan,
        kategori: tagihan.pelanggan.kategori,
        skemaBayar: (tagihan.pelanggan as any).skemaBayar || "mandiri",
        isKolektifAnggota: (tagihan.pelanggan as any).skemaBayar === "kolektif_anggota",
        lockPayment: (tagihan.pelanggan as any).skemaBayar === "kolektif_anggota",
        kolektifInfo: (tagihan.pelanggan as any).skemaBayar === "kolektif_anggota"
          ? {
              namaKoordinator: (tagihan.pelanggan as any).indukKolektif?.nama || "Koordinator Lingkungan",
              namaGrup: (tagihan.pelanggan as any).namaGrupKolektif || (tagihan.pelanggan as any).indukKolektif?.namaGrupKolektif || null,
              noTeleponKoordinator: (tagihan.pelanggan as any).indukKolektif?.noTelepon || null,
            }
          : null,
        // alamat & noTelepon sengaja TIDAK diekspos — endpoint publik, invoice bisa ditebak
      },
      pembayaranLunas: pembayaranLunas
        ? {
            metode: pembayaranLunas.metode,
            jumlah: pembayaranLunas.jumlah,
            tanggal: pembayaranLunas.createdAt,
          }
        : null,
      pembayaranPending: pembayaranPending
        ? {
            id: pembayaranPending.id,
            metode: pembayaranPending.metode,
            jumlah: pembayaranPending.jumlah,
            tanggal: pembayaranPending.createdAt,
            catatan: pembayaranPending.catatan,
          }
        : null,
      sesiGatewayAktif: sesiGatewayAktif
        ? {
            id: sesiGatewayAktif.id,
            metode: sesiGatewayAktif.metode,
            jumlah: sesiGatewayAktif.jumlah,
            tanggal: sesiGatewayAktif.createdAt,
            orderId: sesiGatewayAktif.duitkuTransaction?.orderId || null,
          }
        : null,
      lastGatewayOrderId: lastDuitkuPayment?.duitkuTransaction?.orderId || null,
    }, {
      // Data pribadi tagihan tidak boleh di-cache oleh proxy/CDN mana pun
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[GET /api/publik/tagihan-detail] Error:", error);
    return NextResponse.json(
      { error: "Gagal terhubung ke server database. Silakan coba lagi beberapa saat lagi." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
