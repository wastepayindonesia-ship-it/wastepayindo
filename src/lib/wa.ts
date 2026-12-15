/**
 * Modul WhatsApp — kirim tagihan & notifikasi otomatis (pola billing ISP: skylite.id/Skymedia).
 *
 * - Satu pintu kirim: `kirimNotifikasi()` → kirim WA via provider API + simpan record Notifikasi.
 * - Template terstruktur per tipe dengan payment link ke /bayar-tagihan?invoice=... (skylite pattern).
 * - Anti-spam: delay antar pesan saat blast (`WA_BLAST_DELAY_MS`, default 1200ms).
 * - Fallback: jika WA_API_KEY kosong → record `pending` + link wa.me untuk kirim manual.
 *
 * Env:
 *   WA_API_KEY / WA_API_URL        — provider (Fonnte-style). Kosong → mode manual (wa.me).
 *   NEXT_PUBLIC_APP_URL / APP_URL  — base URL untuk payment link absolut di pesan WA.
 *   WA_BLAST_DELAY_MS              — delay antar pesan (ms).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { configuredAppMode } from "./demo/config";
import {
  formatRupiahSkylite,
  formatTanggalIndo,
  formatTanggalWaktuIndo,
  BULAN_INDO,
  hitungRincian,
  companyInfo,
} from "./invoice";

export function getWaApiKey(): string {
  return process.env.WA_API_KEY?.trim() || "";
}

const WA_API_URL = process.env.WA_API_URL?.trim() || "https://api.fonnte.com/send";

/**
 * Validasi live nomor WhatsApp via Fonnte Gateway.
 * Memeriksa apakah nomor benar-benar aktif dan terdaftar di server WhatsApp.
 */
export async function validateWaNumber(phone: string): Promise<{ checked: boolean; active: boolean; statusText: string }> {
  if (configuredAppMode() === "demo") {
    return { checked: true, active: true, statusText: "Simulasi Demo: validasi WhatsApp eksternal dinonaktifkan" };
  }
  const apiKey = getWaApiKey();
  if (!apiKey) return { checked: false, active: true, statusText: "API key tidak tersedia" };

  try {
    const rawClean = phone.replace(/[^\d]/g, "");
    const target = rawClean.startsWith("0") ? `62${rawClean.slice(1)}` : rawClean;
    const res = await fetch("https://api.fonnte.com/validate", {
      method: "POST",
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        target,
        countryCode: "62",
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) return { checked: false, active: true, statusText: `HTTP error ${res.status}` };
    const data = await res.json();
    if (data && data.status) {
      const reg = Array.isArray(data.registered) && data.registered.length > 0;
      const notReg = Array.isArray(data.not_registered) && data.not_registered.length > 0;
      if (notReg) return { checked: true, active: false, statusText: "Nomor tidak terdaftar di WhatsApp" };
      if (reg) return { checked: true, active: true, statusText: "Nomor aktif di WhatsApp" };
    }
    return { checked: false, active: true, statusText: "Respon tidak dapat diurai" };
  } catch (err: any) {
    return { checked: false, active: true, statusText: err?.message || "Koneksi gateway gagal" };
  }
}

/** Nama perusahaan untuk tanda tangan pesan WA (dari env COMPANY_NAME). */
export const NAMA = () => companyInfo().nama;

/** Nomor WhatsApp owner untuk notifikasi & laporan utama */
export function ownerPhone(): string {
  return process.env.OWNER_PHONE?.trim() || "";
}

/** Nomor WhatsApp admin/superadmin untuk notifikasi internal (format 08xx atau 628xx). */
export function adminPhone(): string {
  return process.env.ADMIN_PHONE?.trim() || "";
}

/** Bersihkan target: jika WhatsApp Group (@g.us), pertahankan; jika no HP, bersihkan digit */
export function cleanTarget(target: string): string {
  const trimmed = target.trim();
  if (trimmed.includes("@g.us")) {
    return trimmed;
  }
  // Hilangkan suffix JID multi-device (misal :1 atau @s.whatsapp.net / @c.us) sebelum ekstrak digit
  const base = trimmed.split("@")[0].split(":")[0];
  return base.replace(/[^\d]/g, "").replace(/^62/, "0");
}

/**
 * Mendapatkan daftar nomor WhatsApp internal (Owner & Superadmin) untuk penerima report.
 */
export function getInternalReportPhones(): string[] {
  const sources = [
    process.env.REPORT_PHONES?.trim(),
    process.env.OWNER_PHONE?.trim(),
    process.env.ADMIN_PHONE?.trim(),
  ].filter(Boolean) as string[];

  const cleaned = new Set<string>();
  for (const src of sources) {
    const parts = src.split(/[,;\s]+/);
    for (const part of parts) {
      const target = cleanTarget(part);
      if (target.length >= 9) {
        cleaned.add(target);
      }
    }
  }
  return Array.from(cleaned);
}

/**
 * Target penerima Laporan Pembayaran:
 * - Grup WhatsApp via env WA_GROUP_PEMBAYARAN_ID
 * - Nomor Internal Owner & Admin
 */
export function getPembayaranReportTargets(): string[] {
  const sources = [
    process.env.WA_GROUP_PEMBAYARAN_ID?.trim(),
    ...getInternalReportPhones(),
  ].filter(Boolean) as string[];

  const cleaned = new Set<string>();
  for (const src of sources) {
    const parts = src.split(/[,;\s]+/);
    for (const part of parts) {
      const target = cleanTarget(part);
      if (target.length >= 9) {
        cleaned.add(target);
      }
    }
  }
  return Array.from(cleaned);
}

/**
 * Target penerima Laporan Pembayaran via Aplikasi & Payment Gateway:
 * - Grup WhatsApp via env WA_GROUP_PEMBAYARAN_APP_ID
 * - Nomor Internal Owner & Admin
 */
export function getPembayaranAppReportTargets(): string[] {
  const sources = [
    process.env.WA_GROUP_PEMBAYARAN_APP_ID?.trim(),
    ...getInternalReportPhones(),
  ].filter(Boolean) as string[];

  const cleaned = new Set<string>();
  for (const src of sources) {
    const parts = src.split(/[,;\s]+/);
    for (const part of parts) {
      const target = cleanTarget(part);
      if (target.length >= 9) {
        cleaned.add(target);
      }
    }
  }
  return Array.from(cleaned);
}

/**
 * Target penerima Laporan Pendaftaran Baru:
 * - Grup WhatsApp via env WA_GROUP_PENDAFTARAN_ID
 * - Nomor Internal Owner & Admin
 */
export function getPendaftaranReportTargets(): string[] {
  const sources = [
    process.env.WA_GROUP_PENDAFTARAN_ID?.trim(),
    ...getInternalReportPhones(),
  ].filter(Boolean) as string[];

  const cleaned = new Set<string>();
  for (const src of sources) {
    const parts = src.split(/[,;\s]+/);
    for (const part of parts) {
      const target = cleanTarget(part);
      if (target.length >= 9) {
        cleaned.add(target);
      }
    }
  }
  return Array.from(cleaned);
}

export const DEFAULT_GROUP_PENGADUAN_ID = process.env.WA_GROUP_PENGADUAN_ID?.trim() || "";

/**
 * Target penerima Laporan Pengaduan Masuk:
 * - Grup WhatsApp via env WA_GROUP_PENGADUAN_ID
 * - Nomor internal & petugas dari env
 */
export function getPengaduanReportPhones(): string[] {
  const sources = [
    process.env.WA_GROUP_PENGADUAN_ID?.trim(),
    process.env.REPORT_PENGADUAN_PHONES?.trim(),
    process.env.PETUGAS_PENGADUAN_PHONE?.trim(),
    ...getInternalReportPhones(),
  ].filter(Boolean) as string[];

  const cleaned = new Set<string>();
  for (const src of sources) {
    const parts = src.split(/[,;\s]+/);
    for (const part of parts) {
      const target = cleanTarget(part);
      if (target.length >= 9) {
        cleaned.add(target);
      }
    }
  }
  return Array.from(cleaned);
}

export function isWaEnabled(): boolean {
  return Boolean(getWaApiKey() && WA_API_URL);
}

/** Delay antar pesan saat blast (ms). Default 1200ms — hindari flag spam gateway. */
export function blastDelayMs(): number {
  const v = Number(process.env.WA_BLAST_DELAY_MS);
  return Number.isFinite(v) && v >= 0 ? v : 1200;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Base URL aplikasi untuk link pembayaran di pesan WA (multi-tenant aware). */
export function appBaseUrl(host?: string): string {
  if (host) {
    const { getTenantAppUrl } = require("@/lib/tenant");
    return getTenantAppUrl(host);
  }
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    const allowVercel = process.env.ALLOW_VERCEL_APP_URL === "true";
    // Larang domain vercel.app secara default kecuali diizinkan eksplisit via ALLOW_VERCEL_APP_URL=true
    if (envUrl.includes("vercel.app") && !allowVercel) {
      return "https://upsheru.com";
    }
    // Izinkan localhost hanya saat development lokal
    if (process.env.NODE_ENV === "development" && envUrl.includes("localhost")) {
      return envUrl.replace(/\/+$/, "");
    }
    // Khusus testing atau jika disetel eksplisit ke domain resmi mitra/core / PRIMARY_TENANT_HOST
    const primaryHost = process.env.PRIMARY_TENANT_HOST?.trim();
    if (
      allowVercel ||
      (primaryHost && envUrl.includes(primaryHost)) ||
      envUrl.includes("upsheru.com") ||
      envUrl.includes("o2whero.com") ||
      process.env.NODE_ENV === "test"
    ) {
      return envUrl.replace(/\/+$/, "");
    }
  }
  return "https://upsheru.com";
}

/** Link halaman tagihan publik untuk satu invoice (absolut jika APP_URL diisi). */
export function paymentLink(noInvoice: string): string {
  // Gunakan format bersih tanpa meng-encode '/' menjadi '%2F' agar tautan WhatsApp tidak terpotong
  const safeInvoice = noInvoice.trim().replace(/[^a-zA-Z0-9_\-\/]/g, "");
  const q = `?invoice=${safeInvoice}`;
  const base = appBaseUrl();
  return base ? `${base}/bayar-tagihan${q}` : `/bayar-tagihan${q}`;
}

/** Kirim WA via provider API. Mengembalikan { ok, error? }. */
export async function kirimWhatsApp(
  noTelepon: string,
  pesan: string,
  options?: { delay?: string | number; apiKey?: string; apiUrl?: string }
): Promise<{ ok: boolean; error?: string }> {
  if (configuredAppMode() === "demo") {
    return { ok: true };
  }
  const apiKey = options?.apiKey || getWaApiKey();
  const targetApiUrl = options?.apiUrl || WA_API_URL;
  if (!apiKey || !targetApiUrl) {
    return { ok: false, error: "WA_API_KEY belum dikonfigurasi" };
  }
  try {
    const delayVal = options?.delay !== undefined ? String(options.delay) : "0";
    const res = await fetch(targetApiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: apiKey,
      },
      body: JSON.stringify({
        // Format umum provider (Fonnte/WhatsApp Business API)
        target: noTelepon,
        message: pesan,
        countryCode: "62",
        delay: delayVal,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data && data.status !== false) return { ok: true };
    return { ok: false, error: data?.reason || data?.message || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error" };
  }
}

/** Link wa.me untuk kirim manual (fallback). */
function waMeLink(noTelepon: string, pesan: string): string {
  return `https://wa.me/${noTelepon.replace(/^0/, "62")}?text=${encodeURIComponent(pesan)}`;
}

/** Periode Indonesia: "Agustus 2026" */
export function periodeIndo(bulan: number, tahun: number): string {
  return `${BULAN_INDO[bulan - 1]} ${tahun}`;
}

/**
 * Info tagihan yang dipakai template pesan (total sudah termasuk PPN + denda).
 */
export type TagihanWa = {
  noInvoice: string;
  nama: string;
  periode: string;
  total: number;
  denda: number;
  jatuhTempo: Date | string;
  link: string;
  kodePelanggan?: string;
  paket?: string;
};


let templateCache: Record<string, string> | null = null;
let lastFetch = 0;
export async function getCachedTemplates() {
  if (templateCache && Date.now() - lastFetch < 60000) return templateCache;
  const recs = await prisma.pengaturan.findMany({ where: { key: { startsWith: 'WA_TEMPLATE_' } } });
  const map: Record<string, string> = {};
  for (const r of recs) map[r.key] = r.value;
  templateCache = map;
  lastFetch = Date.now();
  return map;
}

export function replaceTpl(tpl: string, data: Record<string, any>) {
  return tpl.replace(/\[(.*?)\]/g, (match, p1) => {
    return data[p1] !== undefined ? String(data[p1]) : match;
  });
}

export function buildTagihanWa(tagihan: {
  noInvoice: string | null;
  bulan: number;
  tahun: number;
  jumlah: number;
  denda: number | null;
  jatuhTempo: Date | string;
  kodePelanggan?: string | null;
  paket?: string | null;
}, nama: string): TagihanWa {
  const { total } = hitungRincian(tagihan.jumlah, tagihan.denda);
  return {
    noInvoice: tagihan.noInvoice || "-",
    nama,
    periode: periodeIndo(tagihan.bulan, tagihan.tahun),
    total,
    denda: 0,
    jatuhTempo: tagihan.jatuhTempo,
    link: paymentLink(tagihan.noInvoice || ""),
    kodePelanggan: tagihan.kodePelanggan || undefined,
    paket: tagihan.paket || undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Template pesan (skylite-style: bold judul + emoji + payment link)   */
/* ------------------------------------------------------------------ */

export async function templateTagihanBaru(t: TagihanWa): Promise<{ judul: string; pesan: string }> {
  const baris = [
    `Halo Bapak/Ibu *${t.nama}*,`,
    ``,
    `Berikut rincian tagihan iuran sampah Anda:`,
    `• Periode: *${t.periode}*`,
    `• Total: *${formatRupiahSkylite(t.total)}*`,
    `• Batas Bayar: ${formatTanggalIndo(t.jatuhTempo)}`,
    ``,
    `👉 *Klik untuk bayar langsung (QRIS):*`,
    t.link,
    ``,
    `_Bisa bayar lewat BCA, Mandiri, BRI, DANA, GoPay, dll. Langsung lunas otomatis!_`,
    ``,
    `Ada kendala sampah? Lapor di: https://upsheru.com/pengaduan`,
    `Terima kasih! 🙏`,
    `— *${NAMA()}*`,
  ].filter((x): x is string => Boolean(x));
  return { judul: `Tagihan ${t.periode} — ${NAMA()}`, pesan: baris.join("\n") };
}

export async function templateReminder(t: TagihanWa, sisaHari: number): Promise<{ judul: string; pesan: string }> {
  const label =
    sisaHari <= 1
      ? "BESOK adalah batas akhir pembayaran"
      : `${sisaHari} HARI LAGI batas akhir pembayaran`;
  return {
    judul: `Pengingat Tagihan ${t.periode} — ${NAMA()}`,
    pesan: [
      `🌿 *Pengingat Tagihan Sampah — ${NAMA()}*`,
      ``,
      `Halo Bapak/Ibu *${t.nama}*,`,
      `Mengingatkan bahwa ${label} untuk iuran sampah periode *${t.periode}*:`,
      ``,
      `• No. Tagihan : ${t.noInvoice}`,
      `• Total       : *${formatRupiahSkylite(t.total)}*`,
      `• Jatuh Tempo : ${formatTanggalIndo(t.jatuhTempo)}`,
      ``,
      `👉 *Bayar langsung di sini (QRIS):*`,
      t.link,
      ``,
      `_Bisa pakai BCA, Mandiri, BRI, DANA, GoPay, dll. Otomatis lunas!_`,
      `Ketik *CARA BAYAR* jika butuh panduan.`,
      ``,
      `Terima kasih! 🙏`,
      `_(Abaikan pesan ini jika sudah membayar)_.`,
    ].join("\n"),
  };
}

export async function templateTunggakan(t: TagihanWa): Promise<{ judul: string; pesan: string }> {
  const infoDenda = t.denda > 0 ? formatRupiahSkylite(t.denda) : "Rp0 (Bebas Denda)";
  return {
    judul: `Tagihan ${t.periode} Menunggak — ${NAMA()}`,
    pesan: [
      `⚠️ *Tagihan Sampah Menunggak — ${NAMA()}*`,
      ``,
      `Halo Bapak/Ibu *${t.nama}*,`,
      `Tagihan iuran sampah periode *${t.periode}* belum tercatat pembayaran:`,
      ``,
      `• No. Tagihan : ${t.noInvoice}`,
      `• Total       : *${formatRupiahSkylite(t.total)}*`,
      `• Info Denda  : ${infoDenda}`,
      ``,
      `👉 *Bayar langsung sekarang:*`,
      t.link,
      ``,
      `_Bisa lewat QRIS semua bank & dompet digital._`,
      `Ketik *CARA BAYAR* jika butuh bantuan.`,
      ``,
      `Terima kasih! 🙏`,
      `_(Abaikan pesan ini jika sudah membayar)_.`,
    ].join("\n"),
  };
}

export async function templatePembayaranDiterima(
  t: TagihanWa,
  metode: string,
  rincian?: {
    pokok?: number;
    biayaAdmin?: number;
    totalBayar?: number;
  }
): Promise<{ judul: string; pesan: string }> {
  const pokok = rincian?.pokok ?? t.total;
  const admin = rincian?.biayaAdmin ?? 0;
  const total = rincian?.totalBayar ?? (admin > 0 ? pokok + admin : t.total);

  const rincianLines = admin > 0
    ? [
        `💵 Iuran Pokok   : ${formatRupiahSkylite(pokok)}`,
        `⚡ Biaya Layanan : ${formatRupiahSkylite(admin)}`,
        `💰 Total Dibayar : *${formatRupiahSkylite(total)}*`,
      ]
    : [
        `💵 Total Diterima: *${formatRupiahSkylite(total)}*`,
      ];

  return {
    judul: `Pembayaran Diterima — ${NAMA()}`,
    pesan: [
      `*PEMBAYARAN DITERIMA ✅*`,
      ``,
      `Halo ${t.nama},`,
      `Pembayaran tagihan iuran sampah ${t.periode} telah kami terima via ${metode}.`,
      ``,
      ...rincianLines,
      ``,
      `📄 No. Tagihan : ${t.noInvoice}`,
      `📄 Lihat bukti : ${t.link}`,
      ``,
      `📢 Pusat pengaduan sampah: https://upsheru.com/pengaduan`,
      `Terima kasih! 🙏`,
      ``,
      `— ${NAMA()}`,
      `🌐 www.upsheru.com`,
    ].join("\n"),
  };
}

export async function templatePembayaranGagal(t: TagihanWa): Promise<{ judul: string; pesan: string }> {
  return {
    judul: `Transaksi Belum Selesai — ${NAMA()}`,
    pesan: [
      `*TRANSAKSI BELUM SELESAI ⏳*`,
      ``,
      `Halo ${t.nama},`,
      `Transaksi pembayaran tagihan ${t.periode} (${t.noInvoice}) sebesar ${formatRupiahSkylite(t.total)} gagal atau kadaluarsa.`,
      ``,
      `Silakan ulangi pembayaran: ${t.link}`,
      ``,
      `— ${NAMA()}`,
      `🌐 www.upsheru.com`,
].join("\n"),
  };
}

export type LaporanPembayaranOwner = {
  noInvoice: string;
  namaPelanggan: string;
  kodePelanggan?: string | null;
  nominal: number;
  metode: string;
  waktu?: Date | string;
  keterangan?: string | null;
};

export async function templateLaporanPembayaranOwner(
  p: LaporanPembayaranOwner
): Promise<{ judul: string; pesan: string }> {
  const waktuStr = p.waktu ? formatTanggalIndo(p.waktu) : formatTanggalIndo(new Date());
  const baris = [
    `💰 *LAPORAN PEMBAYARAN MASUK — ${NAMA().toUpperCase()}*`,
    ``,
    `Halo Pengelola / Owner,`,
    `Pembayaran tagihan pelanggan telah berhasil diterima & tercatat di sistem:`,
    ``,
    `📄 *No. Invoice*   : ${p.noInvoice}`,
    `👤 *Pelanggan*     : ${p.namaPelanggan}${p.kodePelanggan ? ` (${p.kodePelanggan})` : ""}`,
    `💵 *Total Diterima* : *${formatRupiahSkylite(p.nominal)}*`,
    `💳 *Metode*        : ${p.metode}`,
    `📅 *Waktu*         : ${waktuStr}`,
  ];
  if (p.keterangan) {
    baris.push(`📝 *Catatan*       : ${p.keterangan}`);
  }
  baris.push(
    ``,
    `📊 *Pantau Dashboard*:`,
    `👉 ${appBaseUrl()}/tagihan`,
    ``,
    `— Sistem Notifikasi ${NAMA()}`
  );
  return {
    judul: `Laporan Pembayaran: ${p.noInvoice} - ${p.namaPelanggan}`,
    pesan: baris.join("\n"),
  };
}

export async function templateBuktiBayarBaruOwner(p: {
  noInvoice: string;
  namaPelanggan: string;
  kodePelanggan?: string | null;
  nominal: number;
  metode: string;
}): Promise<{ judul: string; pesan: string }> {
  const baris = [
    `🔔 *BUKTI PEMBAYARAN BARU — ${NAMA().toUpperCase()}*`,
    ``,
    `Pelanggan telah mengunggah bukti pembayaran baru (${p.metode}) dan menunggu verifikasi admin:`,
    ``,
    `📄 *No. Invoice*   : ${p.noInvoice}`,
    `👤 *Pelanggan*     : ${p.namaPelanggan}${p.kodePelanggan ? ` (${p.kodePelanggan})` : ""}`,
    `💵 *Nominal*       : *${formatRupiahSkylite(p.nominal)}*`,
    `💳 *Metode*        : ${p.metode}`,
    ``,
    `Silakan verifikasi pembayaran ini di dashboard:`,
    `👉 ${appBaseUrl()}/pembayaran`,
    ``,
    `— Sistem Notifikasi ${NAMA()}`,
  ];
  return {
    judul: `Bukti Bayar Baru Menunggu Verifikasi: ${p.noInvoice}`,
    pesan: baris.join("\n"),
  };
}

export async function templatePendaftaranDiterima(nama: string, kode: string): Promise<{ judul: string; pesan: string }> {
  return {
    judul: `Pendaftaran Diterima — ${NAMA()}`,
    pesan: [
      `*PENDAFTARAN DITERIMA ✅*`,
      ``,
      `Halo ${nama},`,
      `Terima kasih, data pendaftaran Anda sudah kami terima dan sedang menunggu konfirmasi pengelola.`,
      ``,
      `🆔 Kode Pelanggan: ${kode}`,
      ``,
      `💡 *Informasi Layanan Web ${NAMA()}*:`,
      `Melalui website kami (www.upsheru.com), nantinya Anda dapat:`,
      `- Mengecek tagihan dan riwayat pembayaran`,
      `- Melakukan pembayaran secara online (Otomatis terverifikasi)`,
      `- Melihat jadwal penjemputan sampah`,
      `- Menyampaikan laporan / pengaduan sampah: https://upsheru.com/pengaduan`,
      ``,
      `Mohon ditunggu, Anda akan dihubungi jika pendaftaran disetujui.`,
      ``,
      `— ${NAMA()}`,
      `🌐 www.upsheru.com`,
].join("\n"),
  };
}

export async function templatePendaftaranPelangganOlehPetugas(p: PendaftaranAdmin): Promise<{ judul: string; pesan: string }> {
  const baris = [
    "📩 *PENDAFTARAN PELANGGAN BARU*",
    "",
    `👤 *Nama*: ${p.nama}`,
    `🆔 *Kode*: _${p.kodePelanggan}_`,
    `📱 *WhatsApp*: _${p.noTelepon}_`,
    `📍 *Alamat*: ${p.alamat}`,
  ];
  if (p.nominalTagihan) {
    baris.push(`💰 *Nominal Tagihan*: _${formatRupiahSkylite(p.nominalTagihan)}_`);
  }
  if (p.kategori) baris.push(`🗂 *Kategori*: ${p.kategori}`);
  
  baris.push(
    "",
    `💡 *Informasi Layanan Web ${NAMA()}*:`,
    `Melalui website kami (www.upsheru.com), nantinya Anda dapat:`,
    `- Mengecek tagihan dan riwayat pembayaran`,
    `- Melakukan pembayaran secara online (Otomatis terverifikasi)`,
    `- Melihat jadwal penjemputan sampah`,
    `- Menyampaikan keluhan atau komplain terkait layanan`,
    ``,
    `Mohon ditunggu, Anda akan dihubungi jika pendaftaran disetujui.`,
    ``,
    `— *${NAMA()}*`,
    `🌐 _www.upsheru.com_`
  );

  return { judul: `Pendaftaran Diterima — ${NAMA()}`, pesan: baris.join("\n") };
}

/* ------------------------------------------------------------------ */
/* Template: pendaftaran baru → admin/helpdesk (pola skylite:          */
/* data registrasi diteruskan ke helpdesk via WA)                      */
/* ------------------------------------------------------------------ */

export type PendaftaranAdmin = {
  nama: string;
  kodePelanggan: string;
  noTelepon: string;
  alamat: string;
  kategori?: string | null;
  paket?: string | null;
  nominalTagihan?: number | null;
  patokanLokasi?: string | null;
  referal?: string | null;
  tanggalPenagihanCustom?: string | null;
  jadwalHari?: string | null;
};

export async function templatePendaftaranAdmin(p: PendaftaranAdmin): Promise<{ judul: string; pesan: string }> {
  const baris = [
    "📩 *PENDAFTARAN PELANGGAN BARU*",
    "",
    `👤 Nama: ${p.nama}`,
    `🆔 Kode: ${p.kodePelanggan}`,
    `📱 WhatsApp: ${p.noTelepon}`,
    `📍 Alamat: ${p.alamat}`,
  ];
  if (p.nominalTagihan) {
    baris.push(`💰 Nominal Tagihan: ${formatRupiahSkylite(p.nominalTagihan)}`);
  }
  if (p.kategori) baris.push(`🗂 Kategori: ${p.kategori}`);
  if (p.tanggalPenagihanCustom) baris.push(`🗓 Req Tgl Penagihan: ${p.tanggalPenagihanCustom}`);
  if (p.jadwalHari) baris.push(`🗓 Req Hari Jemput: ${p.jadwalHari}`);
  if (p.patokanLokasi) baris.push(`🧭 Patokan: ${p.patokanLokasi}`);
  if (p.referal) baris.push(`🤝 Referal: ${p.referal}`);
  baris.push(
    "",
    `📋 Kelola & Konfirmasi di Dashboard:`,
    `👉 ${appBaseUrl()}/pelanggan`,
    "",
    `Segera konfirmasi di aplikasi ${NAMA()}.`,
    `— ${NAMA()}`
  );
  return { judul: `Pendaftaran Baru: ${p.nama}`, pesan: baris.join("\n") };
}

export type LaporanPengaduan = {
  idKomplain?: number;
  namaPelanggan: string;
  kodePelanggan: string;
  noTelepon: string;
  alamat: string;
  patokanLokasi?: string | null;
  googleMapsUrl?: string | null;
  zonaAngkut?: string | null;
  statusTagihan?: string | null;
  jenisPengaduan?: string | null;
  deskripsi: string;
  waktu: Date | string;
};

export async function templatePengaduanAdmin(
  p: LaporanPengaduan
): Promise<{ judul: string; pesan: string }> {
  const waktuStr = formatTanggalWaktuIndo(p.waktu) + " WIB";

  const baris = [
    `📢 *PENGADUAN BARU — ${NAMA().toUpperCase()}*`,
    ``,
    `👤 *Nama*: ${p.namaPelanggan}`,
    `🆔 *Kode*: ${p.kodePelanggan}`,
    `📱 *WhatsApp*: ${p.noTelepon}`,
    `📍 *Alamat*: ${p.alamat}`,
  ];

  if (p.patokanLokasi) {
    baris.push(`🧭 *Patokan*: ${p.patokanLokasi}`);
  }
  if (p.zonaAngkut) {
    baris.push(`🚛 *Zona Angkut*: ${p.zonaAngkut}`);
  }
  if (p.googleMapsUrl) {
    baris.push(`🗺️ *Titik Maps*: ${p.googleMapsUrl}`);
  }
  if (p.statusTagihan) {
    baris.push(`💳 *Status Tagihan*: ${p.statusTagihan}`);
  }
  if (p.jenisPengaduan) {
    baris.push(`⚠️ *Jenis*: ${p.jenisPengaduan}`);
  }

  baris.push(
    `🗓️ *Waktu Lapor*: ${waktuStr}`,
    ``,
    `📝 *Isi Keluhan*:`,
    `"${p.deskripsi}"`,
    ``,
    `📋 *Tindak Lanjuti di Dashboard*:`,
    `👉 ${appBaseUrl()}/pengaduan`,
    ``,
    `— Sistem Operasional ${NAMA()}`
  );

  return {
    judul: `Pengaduan: ${p.namaPelanggan} (${p.kodePelanggan})`,
    pesan: baris.join("\n"),
  };
}

export type DisposisiKomplain = {
  idKomplain: number;
  namaPetugas: string;
  namaPelanggan: string;
  kodePelanggan?: string | null;
  noTeleponPelanggan?: string | null;
  alamatPelanggan: string;
  patokanLokasi?: string | null;
  zonaWilayah?: string | null;
  googleMapsUrl?: string | null;
  petaPdfUrl?: string | null;
  fotoKeluhanUrl?: string | null;
  jenisKomplain: string;
  deskripsi: string;
  catatanAdmin?: string | null;
  waktuKomplain?: Date | string;
  selesaiUrl?: string | null;
};

export function templateDisposisiKomplainPetugas(
  p: DisposisiKomplain
): { judul: string; pesan: string } {
  const waktuStr = p.waktuKomplain
    ? formatTanggalWaktuIndo(p.waktuKomplain) + " WIB"
    : formatTanggalWaktuIndo(new Date()) + " WIB";

  const baris = [
    `🚛 *TUGAS JEMPUT SAMPAH (#KMP-${p.idKomplain})*`,
    `Petugas: *${p.namaPetugas}*`,
    ``,
    `👤 *${p.namaPelanggan}*${p.kodePelanggan ? ` (${p.kodePelanggan})` : ""}${p.noTeleponPelanggan ? ` • ${p.noTeleponPelanggan}` : ""}`,
    `📍 ${p.alamatPelanggan}${p.patokanLokasi ? `\n🧭 *Patokan*: ${p.patokanLokasi}` : ""}${p.zonaWilayah && p.zonaWilayah !== "-" ? `\n🚛 *Wilayah*: ${p.zonaWilayah}` : ""}`,
    ``,
    `⚠️ *Masalah*: ${p.jenisKomplain}`,
    `💬 "${p.deskripsi}"`,
  ];

  if (p.catatanAdmin && p.catatanAdmin.trim()) {
    baris.push(`📋 *Catatan*: ${p.catatanAdmin.trim()}`);
  }

  const linkBantuan: string[] = [];
  if (p.googleMapsUrl) linkBantuan.push(`🗺️ Maps: ${p.googleMapsUrl}`);
  if (p.petaPdfUrl) linkBantuan.push(`📄 Foto Rumah: ${p.petaPdfUrl}`);
  if (p.fotoKeluhanUrl) linkBantuan.push(`📸 Foto Keluhan: ${p.fotoKeluhanUrl}`);

  if (linkBantuan.length > 0) {
    baris.push(``, `📌 *BANTUAN LOKASI:*`, ...linkBantuan);
  }

  const selesaiLink = p.selesaiUrl || `${appBaseUrl()}/pengaduan`;
  baris.push(
    ``,
    `━━━━━━━━━━━━━━━━━━━━━`,
    `✅ *JIKA SUDAH DIANGKUT, KLIK:*`,
    `👉 ${selesaiLink}`,
    `*(Status otomatis selesai & warga ternotifikasi)*`,
    `━━━━━━━━━━━━━━━━━━━━━`,
    `🗓️ *Waktu Lapor*: ${waktuStr}`
  );

  return {
    judul: `Disposisi Komplain #KMP-${p.idKomplain} ke ${p.namaPetugas}`,
    pesan: baris.join("\n"),
  };
}

/**
 * Template WhatsApp konfirmasi tiket masuk kepada Warga Pelapor.
 */
export function templateKonfirmasiPengaduanPelanggan(params: {
  tiketId: number;
  namaPelanggan: string;
  jenisPengaduan: string;
  deskripsi: string;
  namaPetugas?: string | null;
  namaMitra?: string;
  baseUrl?: string;
}): { judul: string; pesan: string } {
  const brand = params.namaMitra || NAMA();
  const baseUrl = params.baseUrl || appBaseUrl();
  const baris = [
    `✅ *LAPORAN PENGADUAN DITERIMA — ${brand.toUpperCase()}*`,
    `Nomor Tiket: *#KMP-${params.tiketId}*`,
    ``,
    `Halo Bapak/Ibu *${params.namaPelanggan}*,`,
    `Terima kasih telah menyampaikan laporan kendala pengangkutan sampah Anda. Laporan Anda telah tercatat dan otomatis diteruskan ke tim armada lapangan untuk penanganan ke lokasi.`,
    ``,
    `⚠️ *Kategori Masalah*: ${params.jenisPengaduan}`,
    `📝 *Isi Laporan*:`,
    `"${params.deskripsi}"`,
    ...(params.namaPetugas ? [``, `🚛 *Armada Penjemput*: ${params.namaPetugas}`] : []),
    ``,
    `Anda dapat memantau perkembangan status penanganan melalui portal:`,
    `🌐 ${baseUrl}/pengaduan`,
    ``,
    `Terima kasih atas kerja samanya dalam menjaga kebersihan lingkungan bersama. 🙏`,
    `Salam,`,
    `*Customer Service ${brand}*`,
  ];
  return {
    judul: `Konfirmasi Tiket Pengaduan #KMP-${params.tiketId}`,
    pesan: baris.join("\n"),
  };
}

/* ------------------------------------------------------------------ */
/* Kirim + record                                                      */
/* ------------------------------------------------------------------ */

export type KirimNotifParams = {
  tipe: string;
  judul: string;
  pesan: string;
  pelangganId?: number | null;
  noTelepon?: string | null;
  createdById?: number | null;
  /** Override auto-send (default: isWaEnabled()). */
  autoSend?: boolean;
  /** Dukungan Multi-Tenant: ID Tenant pengirim */
  tenantId?: string | null;
  /** Pemilihan Nomor WhatsApp Mitra: "primary" (Nomor 1 - Bot/Tagihan) atau "cs" (Nomor 2 - Layanan/Pengaduan) */
  deviceType?: "primary" | "cs";
};

export type KirimNotifResult = {
  status: "terkirim" | "pending" | "gagal";
  error?: string;
  /** Link wa.me saat mode manual (fallback). */
  link?: string;
};

export type TenantWaDispatchContext = {
  autoSend: boolean;
  apiKey?: string;
};

/**
 * Resolusi konteks pengiriman WA per-tenant untuk perangkat "primary" (Bot/Tagihan)
 * atau "cs" (Layanan Warga & Pengaduan):
 * - Gagal dekripsi "enc:..." TIDAK pernah mengembalikan ciphertext sebagai token.
 * - Menghormati `cfg.autoSendEnabled === false`.
 * - Tenant non-pilot dalam mode `dedicated_mitra` tanpa token tidak meminjam token default pilot.
 */
export async function resolveTenantWaDispatch(
  tenantId?: string | null,
  deviceType: "primary" | "cs" = "primary"
): Promise<TenantWaDispatchContext> {
  if (!tenantId) {
    return { autoSend: true, apiKey: undefined };
  }
  const isPilot = tenantId === "tenant-pilot-upsheru";
  try {
    const cfg = await prisma.tenantWhatsAppConfig?.findUnique?.({
      where: { tenantId },
    });
    if (!cfg) {
      return { autoSend: true, apiKey: undefined };
    }
    if (cfg.autoSendEnabled === false) {
      return { autoSend: false, apiKey: undefined };
    }

    const { decryptCredential } = await import("./credential-vault");
    const decryptStrict = (raw?: string | null): string | undefined => {
      const trimmed = raw?.trim();
      if (!trimmed) return undefined;
      if (trimmed.startsWith("enc:")) {
        const dec = decryptCredential(trimmed)?.trim();
        return dec && !dec.startsWith("enc:") ? dec : undefined;
      }
      return trimmed;
    };

    const preferred =
      deviceType === "cs"
        ? decryptStrict(cfg.waApiKey2) || decryptStrict(cfg.waApiKey1)
        : decryptStrict(cfg.waApiKey1);

    if (preferred) {
      return { autoSend: true, apiKey: preferred };
    }

    // Jika mode dedicated_mitra untuk tenant non-pilot belum memiliki token valid, hentikan auto-send agar tidak meminjam device pilot
    if (!isPilot && cfg.gatewayMode === "dedicated_mitra") {
      return { autoSend: false, apiKey: undefined };
    }
  } catch {
    // Fail-closed untuk non-pilot saat query DB gagal agar tidak memakai device pilot
    if (!isPilot) {
      return { autoSend: false, apiKey: undefined };
    }
  }
  return { autoSend: true, apiKey: undefined };
}

/**
 * Resolusi API key WA Fonnte per-tenant secara aman (mengembalikan undefined jika gagal dekripsi).
 */
export async function resolveTenantWaApiKey(
  tenantId?: string | null,
  deviceType: "primary" | "cs" = "primary"
): Promise<string | undefined> {
  const ctx = await resolveTenantWaDispatch(tenantId, deviceType);
  return ctx.autoSend ? ctx.apiKey : undefined;
}

/**
 * Kirim satu notifikasi WA + simpan record.
 * - autoSend on  → kirim via provider, status terkirim/gagal.
 * - autoSend off → status pending + link wa.me (kirim manual).
 */
export async function kirimNotifikasi(
  params: KirimNotifParams
): Promise<KirimNotifResult> {
  const tenantWa = await resolveTenantWaDispatch(
    params.tenantId,
    params.deviceType === "cs" ? "cs" : "primary"
  );
  const autoSend = (params.autoSend ?? isWaEnabled()) && tenantWa.autoSend;
  let status: KirimNotifResult["status"] = "pending";
  let error: string | undefined;
  let dikirimPada: Date | null = null;
  let link: string | undefined;

  const customApiKey = tenantWa.apiKey;

  if (params.noTelepon) {
    if (autoSend) {
      try {
        const hasil = await kirimWhatsApp(params.noTelepon, params.pesan, {
          apiKey: customApiKey,
        });
        if (hasil.ok) {
          status = "terkirim";
          dikirimPada = new Date();

          // Increment Kuota Terkirim Tenant jika tenantId tersedia
          if (params.tenantId) {
            try {
              await prisma.tenantQuotaUsage.updateMany({
                where: { tenantId: params.tenantId },
                data: { pesanTerkirim: { increment: 1 } },
              });
            } catch {
              // Non-blocking
            }
          }
        } else {
          status = "gagal";
          error = hasil.error;
        }
      } catch (e) {
        status = "gagal";
        error = e instanceof Error ? e.message : "Error kirim WA";
      }
    } else {
      link = waMeLink(params.noTelepon, params.pesan);
    }
  } else {
    status = "gagal";
    error = "No telepon pelanggan tidak tersedia";
  }

  await prisma.notifikasi.create({
    data: {
      tenantId: params.tenantId || null,
      tipe: params.tipe,
      judul: params.judul,
      pesan: params.pesan,
      penerima: params.noTelepon || "-",
      status,
      error,
      dikirimPada,
      pelangganId: params.pelangganId ?? null,
      createdById: params.createdById ?? null,
    },
  });

  return { status, error, link };
}

/**
 * Kirim notifikasi / report pembayaran ke Grup WA "Laporan Iuran via Transfer", Owner, dan Superadmin.
 */
export async function kirimReportPembayaran(params: {
  tipe: string;
  judul: string;
  pesan: string;
  pelangganId?: number | null;
  createdById?: number | null;
  tenantId?: string | null;
}): Promise<void> {
  const targets = getPembayaranReportTargets();
  for (const target of targets) {
    try {
      await kirimNotifikasi({
        tipe: params.tipe,
        judul: params.judul,
        pesan: params.pesan,
        noTelepon: target,
        pelangganId: params.pelangganId ?? null,
        createdById: params.createdById ?? null,
        tenantId: params.tenantId ?? null,
      });
    } catch (err) {
      console.error(`[WA Report Pembayaran] Gagal kirim ke ${target}:`, err);
    }
  }
}

/**
 * Kirim notifikasi / report pembayaran via App / Payment Gateway ke Grup WA "UPS HERU PEMBAYARAN VIA APP", Owner, dan Superadmin.
 */
export async function kirimReportPembayaranApp(params: {
  tipe: string;
  judul: string;
  pesan: string;
  pelangganId?: number | null;
  createdById?: number | null;
  tenantId?: string | null;
}): Promise<void> {
  const targets = getPembayaranAppReportTargets();
  for (const target of targets) {
    try {
      await kirimNotifikasi({
        tipe: params.tipe,
        judul: params.judul,
        pesan: params.pesan,
        noTelepon: target,
        pelangganId: params.pelangganId ?? null,
        createdById: params.createdById ?? null,
        tenantId: params.tenantId ?? null,
      });
    } catch (err) {
      console.error(`[WA Report Pembayaran App] Gagal kirim ke ${target}:`, err);
    }
  }
}

/**
 * Kirim notifikasi / report pendaftaran ke Grup WA "Hala Kita Sude", Owner, dan Superadmin.
 */
export async function kirimReportPendaftaran(params: {
  tipe: string;
  judul: string;
  pesan: string;
  pelangganId?: number | null;
  createdById?: number | null;
  tenantId?: string | null;
}): Promise<void> {
  const targets = getPendaftaranReportTargets();
  for (const target of targets) {
    try {
      await kirimNotifikasi({
        tipe: params.tipe,
        judul: params.judul,
        pesan: params.pesan,
        noTelepon: target,
        pelangganId: params.pelangganId ?? null,
        createdById: params.createdById ?? null,
        tenantId: params.tenantId ?? null,
      });
    } catch (err) {
      console.error(`[WA Report Pendaftaran] Gagal kirim ke ${target}:`, err);
    }
  }
}

/**
 * Kirim notifikasi / report ke Owner & Admin internal (serta grup pembayaran terkait).
 */
export async function kirimReportOwner(params: {
  tipe: string;
  judul: string;
  pesan: string;
  pelangganId?: number | null;
  createdById?: number | null;
  tenantId?: string | null;
}): Promise<void> {
  return kirimReportPembayaran(params);
}

/**
 * Kirim notifikasi / report pengaduan ke Owner, Superadmin, dan Petugas Lapangan Pengaduan.
 */
export async function kirimReportPengaduan(params: {
  tipe: string;
  judul: string;
  pesan: string;
  pelangganId?: number | null;
  createdById?: number | null;
  tenantId?: string | null;
}): Promise<void> {
  const targets = getPengaduanReportPhones();
  for (const noHp of targets) {
    try {
      await kirimNotifikasi({
        tipe: params.tipe,
        judul: params.judul,
        pesan: params.pesan,
        noTelepon: noHp,
        pelangganId: params.pelangganId ?? null,
        createdById: params.createdById ?? null,
        tenantId: params.tenantId ?? null,
      });
    } catch (err) {
      console.error(`[WA Report Pengaduan] Gagal kirim ke ${noHp}:`, err);
    }
  }
}

export type TargetWa = {
  pelangganId: number;
  nama: string;
  noTelepon: string | null;
  /** Tenant pemilik target; dipakai agar record notifikasi tersimpan ter-scope. */
  tenantId?: string | null;
};

export type BlastWaLink = {
  pelangganId: number;
  nama: string;
  noTelepon: string;
  link: string;
};

export type BlastWaResult = {
  terkirim: number;
  pending: number;
  gagal: number;
  failures: string[];
  links: BlastWaLink[];
};

/**
 * Kirim pesan ke banyak pelanggan dengan delay antar pesan (anti-spam).
 * `buatPesan(t)` mengembalikan { judul, pesan } per target.
 */
export async function kirimBlastWa(
  targets: TargetWa[],
  tipe: string,
  buatPesan: (t: TargetWa) => Promise<{ judul: string; pesan: string }>,
  opts?: { createdById?: number | null; autoSend?: boolean; tenantId?: string | null }
): Promise<BlastWaResult> {
  const hasil: BlastWaResult = { terkirim: 0, pending: 0, gagal: 0, failures: [], links: [] };
  const delay = blastDelayMs();

  for (const t of targets) {
    const { judul, pesan } = await buatPesan(t);
    const r = await kirimNotifikasi({
      tipe,
      judul,
      pesan,
      pelangganId: t.pelangganId,
      noTelepon: t.noTelepon,
      createdById: opts?.createdById ?? null,
      autoSend: opts?.autoSend,
      tenantId: opts?.tenantId ?? t.tenantId ?? null,
    });
    if (r.status === "terkirim") hasil.terkirim++;
    else if (r.status === "pending") {
      hasil.pending++;
      if (r.link) {
        hasil.links.push({
          pelangganId: t.pelangganId,
          nama: t.nama,
          noTelepon: t.noTelepon || "",
          link: r.link,
        });
      }
    } else {
      hasil.gagal++;
      hasil.failures.push(`${t.nama}: ${r.error || "gagal"}`);
    }
    if (delay > 0) await sleep(delay);
  }

  return hasil;
}

/**
 * Cek apakah notifikasi dengan tipe + kata kunci tertentu sudah pernah dikirim
 * untuk pelanggan yang sama (dedup idempoten, mis. webhook Duitku dobel).
 */
export async function sudahKirimWa(
  tipe: string,
  pelangganId: number,
  kataKunci: string,
  opts: { maxAgeDays?: number; tx?: Prisma.TransactionClient } = {}
): Promise<boolean> {
  const maxAgeDays = opts.maxAgeDays ?? 60;
  const sejak = new Date(Date.now() - maxAgeDays * 24 * 3600 * 1000);
  // D3: di bawah RLS, pembacaan Notifikasi hanya sah di dalam transaksi
  // ber-konteks tenant. Pemanggil yang sudah punya `tx` wajib meneruskannya.
  const client = opts.tx ?? prisma;
  const ada = await client.notifikasi.findFirst({
    where: {
      tipe,
      pelangganId,
      createdAt: { gte: sejak },
      // Nomor invoice berada di isi pesan, bukan judul
      pesan: { contains: kataKunci },
    },
    select: { id: true },
  });
  return Boolean(ada);
}

export async function templatePendaftaranDisetujui(nama: string, kode: string): Promise<{ judul: string; pesan: string }> {
  return {
    judul: `Pendaftaran Disetujui — ${NAMA()}`,
    pesan: [
      `*PENDAFTARAN DISETUJUI ✅*`,
      ``,
      `Halo ${nama},`,
      `Selamat! Pendaftaran berlangganan Anda telah disetujui.`,
      ``,
      `🆔 Kode Pelanggan: ${kode}`,
      ``,
      `💡 *Informasi Layanan Web ${NAMA()}*:`,
      `Melalui website kami (${appBaseUrl()}), Anda dapat:`,
      `- Mengecek tagihan dan riwayat pembayaran`,
      `- Melakukan pembayaran secara online (Otomatis terverifikasi)`,
      `- Melihat jadwal penjemputan sampah`,
      `- Menyampaikan laporan / pengaduan sampah: ${appBaseUrl()}/pengaduan`,
      ``,
      `Anda dapat menggunakan nomor WhatsApp Anda atau kode pelanggan untuk masuk ke sistem kami.`,
      `Terima kasih telah bergabung.`,
      ``,
      `— ${NAMA()}`,
      `🌐 ${appBaseUrl()}`,
    ].join("\n"),
  };
}

/**
 * Template WhatsApp untuk Notifikasi Operasional Pengangkutan Sampah kepada Pelanggan.
 * Menginformasikan status real-time: diambil, tidak_diangkut (beserta kendala), atau kosong.
 */
export function templateKonfirmasiPengangkutanPelanggan(params: {
  namaPelanggan: string;
  status: "diambil" | "tidak_diangkut" | "kosong" | string;
  namaPetugas?: string | null;
  catatan?: string | null;
}): string {
  const tanggalStr = formatTanggalWaktuIndo(new Date());

  if (params.status === "diambil") {
    return [
      `🚛 *KONFIRMASI PENGANGKUTAN SAMPAH — ${NAMA()}* ✅`,
      ``,
      `Halo Bapak/Ibu *${params.namaPelanggan}*,`,
      `Sampah di lokasi Anda telah *BERHASIL DIANGKUT* oleh armada petugas kami hari ini pada ${tanggalStr}.`,
      ...(params.namaPetugas ? [`Petugas Armada: *${params.namaPetugas}*`] : []),
      ``,
      `Terima kasih telah menyiapkan wadah sampah dengan rapi. Mari bersama wujudkan lingkungan Kota Depok yang bersih, sehat, dan asri. ♻️`,
      ``,
      `Salam hangat,`,
      `*Tim Operasional ${NAMA()}*`,
    ].join("\n");
  }

  if (params.status === "tidak_diangkut") {
    return [
      `⚠️ *INFO KENDALA PENGANGKUTAN SAMPAH — ${NAMA()}*`,
      ``,
      `Halo Bapak/Ibu *${params.namaPelanggan}*,`,
      `Petugas armada kami telah mengunjungi titik lokasi Anda pada ${tanggalStr}, namun sampah *BELUM DAPAT DIANGKUT* karena kendala di lapangan.`,
      ...(params.catatan ? [``, `📝 *Keterangan Kendala:*`, `"${params.catatan}"`] : []),
      ``,
      `Tim pengawas kami sedang menindaklanjuti kendala ini. Jika ada pertanyaan atau konfirmasi akses jalan/pagar, silakan hubungi Customer Service kami atau balas pesan ini.`,
      ``,
      `Mohon maaf atas ketidaknyamanan yang terjadi. 🙏`,
      `Salam,`,
      `*Customer Service ${NAMA()}*`,
    ].join("\n");
  }

  if (params.status === "kosong") {
    return [
      `ℹ️ *LAPORAN PENGECEKAN SAMPAH — ${NAMA()}*`,
      ``,
      `Halo Bapak/Ibu *${params.namaPelanggan}*,`,
      `Armada penjemput kami telah melintasi lokasi Anda pada ${tanggalStr}. Wadah/tong sampah terdata *KOSONG / TIDAK DITARUH DI LUAR*.`,
      ...(params.catatan ? [``, `📝 *Catatan Petugas:* "${params.catatan}"`] : []),
      ``,
      `Pengangkutan berikutnya akan dilakukan sesuai jadwal rutin mingguan Anda. Terima kasih! 🙏`,
      ``,
      `Salam,`,
      `*Tim Operasional ${NAMA()}*`,
    ].join("\n");
  }

  return `Layanan pengangkutan sampah tercatat: ${params.status} pada ${tanggalStr}.`;
}

/**
 * Template WhatsApp untuk Notifikasi Pembaruan Status Komplain / Tiket Pengaduan kepada Pelanggan.
 */
export function templateUpdateKomplainPelanggan(params: {
  tiketId: number;
  namaPelanggan: string;
  status: string; // "baru" | "proses" | "selesai" | "ditolak"
  tanggapan?: string | null;
  namaMitra?: string;
  baseUrl?: string;
}): string {
  const labelStatus: Record<string, string> = {
    baru: "Laporan Diterima 📋",
    proses: "Sedang Ditindaklanjuti Tim Lapangan 🚛",
    selesai: "Selesai / Sudah Tertangani ✅",
    ditolak: "Laporan Tidak Dapat Diproses ℹ️",
  };
  const statusStr = labelStatus[params.status] || params.status;
  const baseUrl = params.baseUrl || appBaseUrl();
  const brand = params.namaMitra || NAMA();

  const lines = [
    `📢 *PEMBARUAN STATUS PENGADUAN (#KMP-${params.tiketId})*`,
    ``,
    `Halo Bapak/Ibu *${params.namaPelanggan}*,`,
    `Keluhan/pengaduan Anda dengan nomor tiket *#KMP-${params.tiketId}* saat ini berstatus:`,
    `👉 *${statusStr}*`,
    ``,
  ];

  if (params.tanggapan) {
    lines.push(`📝 *Tanggapan Petugas:*`, `"${params.tanggapan}"`, ``);
  }

  lines.push(
    `Anda dapat memantau perkembangan lebih lanjut melalui portal resmi kami:`,
    `🌐 ${baseUrl}/pengaduan`,
    ``,
    `Terima kasih telah membantu kami meningkatkan kualitas kebersihan lingkungan.`,
    `Salam,`,
    `*Customer Service ${brand}*`
  );

  return lines.join("\n");
}
