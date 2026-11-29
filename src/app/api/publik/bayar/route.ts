import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hitungRincian, labelMetodePembayaran } from "@/lib/invoice";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import { isWaEnabled, kirimReportOwner, templateBuktiBayarBaruOwner } from "@/lib/wa";
import { persistBase64Image } from "@/lib/server/media-storage";
import { getTenantFromRequest, buildTenantFilter } from "@/lib/tenant";

const METODE_VALID = ["transfer", "ewallet", "qris", "virtual_account", "tunai"];

/**
 * POST /api/publik/bayar
 * Pelanggan mengirim bukti pembayaran (non-tunai → pending, diverifikasi admin).
 * Body: { kode, tagihanId, metode, buktiBayar?, catatan? }
 */
export async function POST(request: Request) {
  try {
    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json(
        { error: "Layanan pembayaran tagihan hanya tersedia melalui portal mitra operasional." },
        { status: 403 }
      );
    }
    const tenantFilter = buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot);

    // Rate limit per IP — cegah spam unggah bukti (banjir antrian verifikasi admin).
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!(await allowAttempt(`publik-bayar:${ip}`, { max: 10, windowMs: 15 * 60 * 1000 }))) {
      return NextResponse.json(
        { error: "Terlalu banyak percobaan. Coba lagi nanti." },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds(`publik-bayar:${ip}`)) } }
      );
    }

    const body = await request.json();
    const { kode, tagihanId, metode, buktiBayar, catatan } = body;

    if (!kode || !tagihanId || !metode) {
      return NextResponse.json({ error: "Data tidak lengkap" }, { status: 400 });
    }
    if (!METODE_VALID.includes(metode)) {
      return NextResponse.json({ error: "Metode tidak valid" }, { status: 400 });
    }

    const pelanggan = await prisma.pelanggan.findFirst({
      where: {
        kodePelanggan: kode.trim(),
        ...tenantFilter,
      },
      select: {
        id: true,
        nama: true,
        kodePelanggan: true,
        deletedAt: true,
        skemaBayar: true,
        indukKolektif: { select: { nama: true, namaGrupKolektif: true } },
      },
    });
    if (!pelanggan || pelanggan.deletedAt) {
      return NextResponse.json({ error: "Kode pelanggan tidak ditemukan" }, { status: 404 });
    }

    // Cegah double bayar untuk anggota kolektif (hanya boleh satu pintu via induk)
    if (pelanggan.skemaBayar === "kolektif_anggota") {
      const namaKoordinator = pelanggan.indukKolektif?.nama || "Koordinator Lingkungan";
      return NextResponse.json(
        {
          error: `Pelanggan ini terdaftar dalam skema pembayaran kolektif melalui ${namaKoordinator}. Pembayaran mandiri dinonaktifkan untuk mencegah pembayaran ganda.`,
          isKolektif: true,
        },
        { status: 403 }
      );
    }

    const tagihan = await prisma.tagihan.findFirst({
      where: {
        id: parseInt(tagihanId),
        pelangganId: pelanggan.id,
        ...tenantFilter,
      },
      select: {
        id: true,
        pelangganId: true,
        noInvoice: true,
        jumlah: true,
        denda: true,
        status: true,
        bulan: true,
        tahun: true,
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

    // Cegah double input: cek apakah sudah ada pembayaran pending untuk tagihan ini
    const existingPending = await prisma.pembayaran.findFirst({
      where: {
        tagihanId: tagihan.id,
        status: "pending",
        ...tenantFilter,
      },
      select: { id: true, metode: true, createdAt: true },
    });
    if (existingPending) {
      return NextResponse.json(
        {
          error: "Bukti pembayaran untuk tagihan ini sudah dikirim dan sedang menunggu verifikasi admin. Anda tidak perlu mengirim ulang.",
          alreadyPending: true,
          pembayaranId: existingPending.id,
        },
        { status: 409 }
      );
    }

    // Cegah spam: batasi ukuran bukti (data URL base64, max ~2MB)
    if (buktiBayar && typeof buktiBayar === "string" && buktiBayar.length > 2_800_000) {
      return NextResponse.json({ error: "Ukuran bukti terlalu besar (maks 2MB)" }, { status: 400 });
    }
    // Hanya terima data URL gambar (bukan HTML/script/arbitrary text)
    if (buktiBayar && typeof buktiBayar === "string" && !buktiBayar.startsWith("/uploads/") && !buktiBayar.startsWith("data:image/")) {
      return NextResponse.json({ error: "Bukti harus berupa gambar" }, { status: 400 });
    }

    // Simpan ke file storage jika berupa Base64
    const savedBuktiBayar = await persistBase64Image(buktiBayar, "pembayaran");

    // Total yang ditagih = jumlah + PPN 11% + denda — konsisten dengan invoice & Duitku
    const total = hitungRincian(tagihan.jumlah, tagihan.denda).total;

    const pembayaran = await prisma.pembayaran.create({
      data: {
        tagihanId: tagihan.id,
        pelangganId: pelanggan.id,
        jumlah: total,
        metode,
        buktiBayar: savedBuktiBayar || null,
        catatan: catatan || null,
        status: "pending",
        tenantId: tenantCtx.tenant.id,
      },
    });

    // Alert ke Owner & Admin: Ada bukti pembayaran baru yang diunggah
    if (isWaEnabled()) {
      try {
        const tAlert = await templateBuktiBayarBaruOwner({
          noInvoice: tagihan.noInvoice || `#${tagihan.id}`,
          namaPelanggan: pelanggan.nama,
          kodePelanggan: pelanggan.kodePelanggan,
          nominal: total,
          metode: labelMetodePembayaran(metode),
        });
        await kirimReportOwner({
          tipe: "bukti_bayar_masuk",
          judul: tAlert.judul,
          pesan: tAlert.pesan,
          pelangganId: pelanggan.id,
        });
      } catch (err) {
        console.error("[Publik Bayar] Gagal kirim alert ke owner:", err);
      }
    }

    return NextResponse.json(
      {
        message: "Bukti pembayaran diterima. Status pembayaran menunggu verifikasi admin.",
        id: pembayaran.id,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "Gagal memproses pembayaran" }, { status: 500 });
  }
}
