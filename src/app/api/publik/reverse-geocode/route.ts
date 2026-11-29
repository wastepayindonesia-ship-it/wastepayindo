import { NextResponse } from "next/server";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/publik/reverse-geocode?lat=-6.4251&lng=106.8341
 * Reverse geocoding aman via OpenStreetMap Nominatim.
 * Menghasilkan nama jalan, kelurahan, kecamatan, dan alamat ringkas
 * untuk auto-fill pada form pendaftaran saat GPS diambil.
 */
export async function GET(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  // Rate limit: 30 request per menit per IP
  const key = `reverse-geo:${ip}`;
  if (!(await allowAttempt(key, { max: 30, windowMs: 60 * 1000 }))) {
    const retry = retryAfterSeconds(key);
    return NextResponse.json(
      { error: "Terlalu banyak permintaan geocoding. Coba beberapa saat lagi." },
      { status: 429, headers: { "Retry-After": String(retry) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const lat = parseFloat(searchParams.get("lat") || "");
  const lng = parseFloat(searchParams.get("lng") || "");

  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return NextResponse.json({ error: "Parameter lat dan lng wajib angka valid." }, { status: 400 });
  }

  try {
    const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
    const res = await fetch(nominatimUrl, {
      headers: {
        "User-Agent": "WastePay-UPS-HERU/1.0 (wastepay.depok@gmail.com)",
        "Accept-Language": "id,en;q=0.8",
      },
      next: { revalidate: 3600 }, // Cache 1 jam per koordinat
    });

    if (!res.ok) {
      return NextResponse.json({ ok: false, error: "Gagal mengambil data geocoding." }, { status: 502 });
    }

    const data = await res.json();
    const addr = data.address || {};

    const jalan = addr.road || addr.residential || addr.suburb || addr.neighbourhood || "";
    const nomor = addr.house_number ? `No. ${addr.house_number}` : "";
    const kelurahan = addr.village || addr.quarter || addr.suburb || "";
    const kecamatan = addr.city_district || addr.subdistrict || addr.district || "";
    const kota = addr.city || addr.town || addr.municipality || "Kota Depok";

    // Format alamat ringkas untuk input form
    const parts = [jalan, nomor].filter(Boolean);
    const alamatOtomatis = parts.length > 0 ? parts.join(" ") : data.display_name?.split(",").slice(0, 2).join(", ").trim() || "";

    return NextResponse.json({
      ok: true,
      alamat: alamatOtomatis,
      kelurahan,
      kecamatan,
      kota,
      namaTempat: data.display_name || "",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Kesalahan server geocoding";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
