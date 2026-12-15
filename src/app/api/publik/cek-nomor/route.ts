import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalisasiTelepon } from "@/lib/daftar";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import { getTenantFromRequest, buildTenantFilter } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * Validasi live nomor WhatsApp melalui Fonnte Gateway.
 * Memeriksa apakah nomor benar-benar aktif di server WhatsApp.
 */
async function checkWaActive(phone: string): Promise<{ checked: boolean; active: boolean }> {
  const apiKey = process.env.WA_API_KEY_HERU || process.env.WA_API_KEY || "yZeWGJymbrnTpub2x5rL";
  if (!apiKey) return { checked: false, active: true };

  try {
    const res = await fetch("https://api.fonnte.com/validate", {
      method: "POST",
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        target: phone,
        countryCode: "62",
      }),
      signal: AbortSignal.timeout(4000), // Timeout 4 detik agar UI tetap gesit
    });

    if (!res.ok) return { checked: false, active: true };
    const data = await res.json();
    if (data && data.status) {
      const reg = Array.isArray(data.registered) && data.registered.length > 0;
      const notReg = Array.isArray(data.not_registered) && data.not_registered.length > 0;
      if (notReg) return { checked: true, active: false };
      if (reg) return { checked: true, active: true };
    }
    return { checked: false, active: true };
  } catch {
    return { checked: false, active: true }; // Fallback toleran jika gateway offline
  }
}

export async function GET(request: Request) {
  const tenantCtx = await getTenantFromRequest(request);
  if (!tenantCtx.isValid || tenantCtx.isCore) {
    return NextResponse.json(
      { error: "Layanan pengecekan nomor hanya tersedia pada portal mitra operasional." },
      { status: 403 }
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  if (!(await allowAttempt(`cek-nomor:${ip}`, { max: 30, windowMs: 60 * 1000 }))) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan. Silakan coba beberapa saat lagi." },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSeconds(`cek-nomor:${ip}`)) },
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const telp = searchParams.get("telp");
  const mode = searchParams.get("mode") || "baru"; // "baru" | "lama"

  if (!telp) {
    return NextResponse.json({ error: "Nomor telepon tidak diberikan." }, { status: 400 });
  }

  const rawClean = normalisasiTelepon(telp).replace(/^\+/, "");
  const localNum = rawClean.startsWith("62") ? `0${rawClean.slice(2)}` : rawClean;
  const intlNum = localNum.startsWith("0") ? `62${localNum.slice(1)}` : localNum;
  const phoneCandidates = Array.from(new Set([rawClean, localNum, intlNum].filter(Boolean)));

  // Validasi format nomor seluler Indonesia: awalan 08 dan panjang 10-13 digit
  const isValidIndoMobile = /^08[1-9][0-9]{7,11}$/.test(localNum);
  if (!isValidIndoMobile && mode !== "lama") {
    return NextResponse.json({
      terdaftar: false,
      formatValid: false,
      waAktif: false,
      pesan: "Format nomor tidak valid. Pastikan diawali 08 dan terdiri dari 10-13 digit angka.",
    });
  }

  try {
    const tenantScope = buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot);

    // Cari data pelanggan di database
    const pelanggan = await prisma.pelanggan.findFirst({
      where: {
        ...tenantScope,
        deletedAt: null,
        OR: [
          ...phoneCandidates.map((n) => ({ noTelepon: n })),
          { kodePelanggan: telp.trim() },
        ],
      },
      include: {
        kelurahan: true,
      },
    });

    // Pengecekan status WhatsApp live ke server Fonnte
    const waCheck = await checkWaActive(localNum);

    if (mode === "lama") {
      // Mode pencarian pelanggan lama untuk update foto & GPS
      if (!pelanggan) {
        return NextResponse.json({
          terdaftar: false,
          formatValid: isValidIndoMobile,
          waAktif: waCheck.active,
          pesan: "Nomor atau ID Pelanggan tidak ditemukan di database WastePay.id. Silakan pilih 'Pelanggan Baru'.",
        });
      }

      return NextResponse.json({
        terdaftar: true,
        formatValid: true,
        waAktif: waCheck.active,
        pesan: `Data ditemukan atas nama ${pelanggan.nama}.`,
        dataPelanggan: {
          id: pelanggan.id,
          kodePelanggan: pelanggan.kodePelanggan,
          nama: pelanggan.nama,
          noTelepon: pelanggan.noTelepon,
          alamat: pelanggan.alamat,
          rtRw: pelanggan.rtRw || "",
          patokanLokasi: pelanggan.patokanLokasi || "",
          latitude: pelanggan.latitude,
          longitude: pelanggan.longitude,
          fotoRumah: pelanggan.fotoRumah || "",
          paketId: pelanggan.paketId,
          kategori: pelanggan.kategori,
          kelurahan: pelanggan.kelurahan?.nama || "",
          kecamatan: pelanggan.kelurahan?.kecamatan || "",
          indukKolektifId: pelanggan.indukKolektifId,
          skemaBayar: pelanggan.skemaBayar,
        },
      });
    }

    // Mode pendaftaran baru: cegah duplikat & cek live WA
    if (pelanggan) {
      return NextResponse.json({
        terdaftar: true,
        formatValid: true,
        waAktif: waCheck.active,
        pesan:
          pelanggan.status === "calon"
            ? "Nomor WhatsApp ini sudah terdaftar dan sedang menunggu verifikasi admin (Calon Warga)."
            : "Nomor WhatsApp ini sudah terdaftar. Silakan pilih tab 'Pelanggan Lama' jika ingin memperbarui titik rumah.",
      });
    }

    if (waCheck.checked && !waCheck.active) {
      return NextResponse.json({
        terdaftar: false,
        formatValid: true,
        waAktif: false,
        pesan: "Nomor tidak terdaftar di WhatsApp. Pastikan nomor WhatsApp aktif untuk menerima barcode & struk.",
      });
    }

    return NextResponse.json({
      terdaftar: false,
      formatValid: true,
      waAktif: true,
      pesan: "Nomor WhatsApp aktif dan siap didaftarkan.",
    });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan sistem saat memeriksa nomor." }, { status: 500 });
  }
}
