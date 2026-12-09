import { resolveTenantByHost } from "./config";
import { TenantConfig } from "./types";
import { getBrandConfig } from "@/lib/brand";

/**
 * Mendapatkan Base URL aplikasi berdasarkan host request atau default pilot tenant
 */
export function getTenantAppUrl(host?: string | null): string {
  const context = resolveTenantByHost(host);
  return context.baseUrl;
}

/**
 * Mendapatkan Nama Mitra/Pengelola Sampah
 */
export function getTenantName(host?: string | null): string {
  const context = resolveTenantByHost(host);
  return context.tenant.branding.namaMitra;
}

/**
 * Mendapatkan Tagline Mitra
 */
export function getTenantTagline(host?: string | null): string {
  const context = resolveTenantByHost(host);
  return context.tenant.branding.tagline;
}

/**
 * Mendapatkan Nomor WhatsApp Kontak/Admin
 */
export function getTenantSupportPhone(host?: string | null): string {
  const context = resolveTenantByHost(host);
  return context.tenant.branding.whatsappKontak || getBrandConfig().whatsapp;
}

/**
 * Mendapatkan Nomor WhatsApp Petugas Pengaduan
 */
export function getTenantPengaduanPhone(host?: string | null): string {
  const context = resolveTenantByHost(host);
  return context.tenant.branding.nomorPengaduan || "0895385058054";
}

/**
 * Mendapatkan Email Kontak
 */
export function getTenantEmail(host?: string | null): string {
  const context = resolveTenantByHost(host);
  return context.tenant.branding.emailKontak || getBrandConfig().email;
}

/**
 * Link Portal Pembayaran
 */
export function getTenantBayarUrl(host?: string | null, invoiceNo?: string): string {
  const baseUrl = getTenantAppUrl(host);
  if (invoiceNo) {
    return `${baseUrl}/bayar-tagihan?invoice=${encodeURIComponent(invoiceNo)}`;
  }
  return `${baseUrl}/bayar-tagihan`;
}

/**
 * Link Cetak/Detail Faktur Tagihan
 */
export function getTenantInvoiceUrl(invoiceNo: string, host?: string | null): string {
  const baseUrl = getTenantAppUrl(host);
  return `${baseUrl}/invoice-tagihan?invoice=${encodeURIComponent(invoiceNo)}`;
}

/**
 * Link Pengaduan Sampah
 */
export function getTenantPengaduanUrl(host?: string | null): string {
  const baseUrl = getTenantAppUrl(host);
  return `${baseUrl}/pengaduan`;
}

/**
 * Link Pendaftaran Baru
 */
export function getTenantDaftarUrl(host?: string | null, ref?: string): string {
  const baseUrl = getTenantAppUrl(host);
  if (ref) {
    return `${baseUrl}/daftar?ref=${encodeURIComponent(ref)}`;
  }
  return `${baseUrl}/daftar`;
}

/**
 * Memeriksa apakah suatu hostname adalah domain platform O2W HERO (Core SaaS Control Tower)
 */
export function isCoreHostname(rawHost?: string | null): boolean {
  if (!rawHost) return false;
  const h = rawHost.toLowerCase().trim().replace(/^https?:\/\//, "").split(":")[0];
  const extraHosts = (process.env.NEXT_PUBLIC_CORE_HOSTS || process.env.CORE_HOSTS || "")
    .split(",")
    .map((s) => s.toLowerCase().trim())
    .filter(Boolean);
  return (
    h === "bersihinid.vercel.app" ||
    h === "bersihin.id" ||
    h === "www.bersihin.id" ||
    h === "core.bersihin.id" ||
    h === "o2whero.com" ||
    h === "www.o2whero.com" ||
    h === "core.o2whero.com" ||
    extraHosts.includes(h) ||
    h.startsWith("bersihin-") ||
    h.startsWith("o2w-") ||
    h.startsWith("core.")
  );
}
