/**
 * Helper format invoice — murni (tanpa import server-only seperti prisma/pg),
 * aman dipakai dari komponen client ("use client").
 *
 * Fungsi yang butuh database (getTagihanByNoInvoice dkk) tetap ada di
 * src/lib/invoice.ts dan hanya aman dipakai dari Server Components.
 */
import { duitkuChannelLabel } from "./duitku-channels";
import { resolveTenantByHost } from "./tenant/config";
import { getBrandConfig } from "./brand";

/** Persen Pajak Daerah (default 0, bisa diatur di Pengaturan) */
export const PAJAK_DAERAH_RATE_DEFAULT = 0;

/**
 * Info perusahaan pada invoice — diatur via env atau tenant resolver.
 *   COMPANY_NAME / COMPANY_ADDRESS / COMPANY_WHATSAPP / COMPANY_EMAIL
 */
export function companyInfo(host?: string | null) {
  const brand = getBrandConfig();
  if (host) {
    const ctx = resolveTenantByHost(host);
    return {
      nama: ctx.tenant.branding.namaMitra,
      unit: ctx.tenant.branding.tagline,
      alamat: ctx.tenant.branding.alamat || brand.address,
      whatsapp: ctx.tenant.branding.whatsappKontak || brand.whatsapp,
      email: ctx.tenant.branding.emailKontak || brand.email,
      kota: ctx.tenant.branding.kota || brand.city,
      latitude: -6.424838,
      longitude: 106.832667,
    };
  }

  return {
    nama: brand.name,
    unit: brand.unitName,
    alamat: brand.address,
    whatsapp: brand.whatsapp,
    email: brand.email,
    kota: brand.isCustomBrand ? brand.city : "Kota Depok, Jawa Barat 16414",
    latitude: -6.424838,
    longitude: 106.832667,
  };
}

export const BULAN_INDO = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

/** Kunci periode: YYYYMM (mis. Juni 2026 → "202606") */
export function bulanTahunKey(bulan: number, tahun: number): string {
  return `${tahun}${String(bulan).padStart(2, "0")}`;
}

/** Sanitasi kode pelanggan untuk nomor invoice (huruf/angka saja, uppercase) */
export function sanitasiKodePelanggan(kode: string): string {
  return kode.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

/** Generate nomor invoice: INV/{kodePelanggan}/{YYYYMM} */
export function generateNoInvoice(kodePelanggan: string, bulan: number, tahun: number): string {
  return `INV/${sanitasiKodePelanggan(kodePelanggan)}/${bulanTahunKey(bulan, tahun)}`;
}

/** Format rupiah ala skylite: Rp123.200,- (titik ribuan, koma, strip) */
export function formatRupiahSkylite(amount: number): string {
  const rounded = Math.round(amount);
  const str = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `Rp${str},-`;
}

/** Format tanggal ala skylite: "25 Juni 2026" */
export function formatTanggalIndo(date: Date | string): string {
  const d = new Date(date);
  return `${d.getDate()} ${BULAN_INDO[d.getMonth()]} ${d.getFullYear()}`;
}

/** Format tanggal + jam: "28 Juni 2026 | 00:00" */
export function formatTanggalWaktuIndo(date: Date | string): string {
  const d = new Date(date);
  const jam = String(d.getHours()).padStart(2, "0");
  const menit = String(d.getMinutes()).padStart(2, "0");
  return `${formatTanggalIndo(d)} | ${jam}:${menit}`;
}

/**
 * Hitung rincian nominal invoice.
 * PPN dan Denda telah dihapuskan dari sistem.
 */
export function hitungRincian(jumlah: number, denda?: number | null, pajakRate: number = 0) {
  const base = jumlah;
  return { base, ppn: 0, subTotalPpn: base, denda: 0, total: base };
}

/** Label metode pembayaran (O2W + Duitku) */
export function labelMetodePembayaran(metode?: string | null): string {
  if (!metode) return "-";
  const base = metode.replace(/^duitku\s*[:|-]?\s*/i, "");
  const map: Record<string, string> = {
    tunai: "Tunai",
    transfer: "Transfer Bank",
    ewallet: "E-Wallet",
    qris: "QRIS",
    virtual_account: "Virtual Account",
    duitku: "Payment Gateway",
  };
  return map[base] || map[metode] || duitkuChannelLabel(base);
}

/**
 * Konversi angka nominal rupiah ke ejaan terbilang bahasa Indonesia.
 * Contoh: 22200 -> "Dua Puluh Dua Ribu Dua Ratus"
 */
export function terbilang(angka: number): string {
  const nominal = Math.abs(Math.round(angka));
  const huruf = [
    "", "Satu", "Dua", "Tiga", "Empat", "Lima",
    "Enam", "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas"
  ];
  if (nominal < 12) return huruf[nominal];
  if (nominal < 20) return `${terbilang(nominal - 10)} Belas`;
  if (nominal < 100) return `${terbilang(Math.floor(nominal / 10))} Puluh ${terbilang(nominal % 10)}`.trim();
  if (nominal < 200) return `Seratus ${terbilang(nominal - 100)}`.trim();
  if (nominal < 1000) return `${terbilang(Math.floor(nominal / 100))} Ratus ${terbilang(nominal % 100)}`.trim();
  if (nominal < 2000) return `Seribu ${terbilang(nominal - 1000)}`.trim();
  if (nominal < 1000000) return `${terbilang(Math.floor(nominal / 1000))} Ribu ${terbilang(nominal % 1000)}`.trim();
  if (nominal < 1000000000) return `${terbilang(Math.floor(nominal / 1000000))} Juta ${terbilang(nominal % 1000000)}`.trim();
  if (nominal < 1000000000000) return `${terbilang(Math.floor(nominal / 1000000000))} Milyar ${terbilang(nominal % 1000000000)}`.trim();
  return String(nominal);
}

/**
 * Ejaan nominal rupiah lengkap: e.g. "Dua Puluh Dua Ribu Dua Ratus Rupiah"
 */
export function terbilangRupiah(amount: number): string {
  if (amount === 0) return "Nol Rupiah";
  return `${terbilang(amount)} Rupiah`;
}

/**
 * Buat tautan WhatsApp Direct Link (wa.me) dengan pesan rincian tagihan siap kirim.
 * Format ramah & terstruktur, mencakup no invoice, periode, nominal, dan tautan pembayaran online resmi.
 */
export function buildDirectWaLinkTagihan(t: {
  noInvoice?: string | null;
  bulan: number;
  tahun: number;
  jumlah: number;
  denda?: number | null;
  status: string;
  jatuhTempo?: string | Date | null;
  pelanggan: {
    nama: string;
    noTelepon?: string | null;
    kodePelanggan?: string | null;
  };
}, host?: string | null): string {
  if (!t.pelanggan.noTelepon) return "";
  const phone = t.pelanggan.noTelepon.replace(/\D/g, "").replace(/^0/, "62");
  if (!phone) return "";

  const ctx = resolveTenantByHost(host);
  const baseUrl = ctx.baseUrl;
  const brandName = ctx.tenant.branding.namaMitra;

  const total = t.jumlah + (t.denda || 0);
  const invoice =
    t.noInvoice ||
    (t.pelanggan.kodePelanggan ? generateNoInvoice(t.pelanggan.kodePelanggan, t.bulan, t.tahun) : "-");
  const safeInvoice = invoice.trim().replace(/[^a-zA-Z0-9_\-\/]/g, "");
  const payUrl = `${baseUrl}/bayar-tagihan?invoice=${safeInvoice}`;
  const periode = `${BULAN_INDO[t.bulan - 1] || ""} ${t.tahun}`;
  const totalFormatted = formatRupiahSkylite(total);
  const jtFormatted = t.jatuhTempo ? formatTanggalIndo(t.jatuhTempo) : "-";

  let lines: string[];
  if (t.status === "tunggakan") {
    lines = [
      `*TAGIHAN MENUNGGAK — ${brandName.toUpperCase()}*`,
      ``,
      `Halo Bapak/Ibu *${t.pelanggan.nama}*,`,
      `Tagihan iuran sampah periode *${periode}* Anda telah melewati batas jatuh tempo.`,
      ``,
      `📄 No. Tagihan : ${invoice}`,
      `💰 Total Tagihan : ${totalFormatted}`,
      ...(t.denda ? [`⚠️ Termasuk denda : ${formatRupiahSkylite(t.denda)}`] : []),
      ``,
      `💳 *Bayar Online Langsung Lunas Otomatis:*`,
      `${payUrl}`,
      `*(Bisa bayar via QRIS BCA, Mandiri, BRI, BNI, DANA, GoPay, OVO, ShopeePay)*`,
      ``,
      `📢 Butuh bantuan atau pengaduan? ${baseUrl}/pengaduan`,
      `Terima kasih! 🙏`,
      ``,
      `— *${brandName}*`,
      `🌐 ${baseUrl}`,
    ];
  } else {
    lines = [
      `*PENGINGAT TAGIHAN — ${brandName.toUpperCase()}*`,
      ``,
      `Halo Bapak/Ibu *${t.pelanggan.nama}*,`,
      `Berikut rincian tagihan iuran sampah periode *${periode}*:`,
      ``,
      `📄 No. Tagihan : ${invoice}`,
      `💰 Total Tagihan : ${totalFormatted}`,
      `📅 Jatuh Tempo : ${jtFormatted}`,
      ``,
      `💳 *Bayar Online Langsung Lunas Otomatis:*`,
      `${payUrl}`,
      `*(Bisa bayar via QRIS BCA, Mandiri, BRI, BNI, DANA, GoPay, OVO, ShopeePay)*`,
      ``,
      `📢 Butuh bantuan atau pengaduan? ${baseUrl}/pengaduan`,
      `Terima kasih! 🙏`,
      ``,
      `— *${brandName}*`,
      `🌐 ${baseUrl}`,
    ];
  }

  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
}
