import { NextResponse } from "next/server";
import { isIP } from 'node:net';
import type { NextRequest } from "next/server";
import { verifySessionToken } from "@/lib/auth";
import { COOKIE_NAME } from "@/lib/secret";
import { auditRequestDisposition, isRestrictedAuditDeployment, isApprovedReadOnlyDeployment, readOnlyRequestAllowed } from '@/lib/deployment-access';
import { configuredAppMode, demoCanonicalOrigin, demoExternalEffectBlocked, demoOrigin, demoRequestUrl, isDemoPath } from '@/lib/demo/config';
import { loadDemoKeys } from '@/lib/demo/security';
import { extractOrigin, isSameOriginRequest } from "@/lib/csrf";
import { ROLE_HIERARCHY, type Role } from "@/lib/rbac";
import { applyDemoPreviewTenant } from "@/lib/tenant/demo-host";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import {
  resolveTenantByHost,
  resolveTenantWithDbFallback,
  ALLOWED_INTERNAL_HOSTS,
  CORE_TENANT,
  PILOT_TENANT,
  normalizeHost,
  isFeatureEnabled,
  type TenantFeatureKey,
} from "@/lib/tenant";

// Role hierarchy — single source of truth di src/lib/rbac.ts
// (ROLE_HIERARCHY diimpor agar tidak ada dua definisi yang bisa divergen).

// Page access by minimum role level
const PAGE_ROLES: Record<string, number> = {
  "/platform": 100,
  "/mitra-dashboard": 50,
  "/dashboard": 20, // kasir+
  "/ai-command": 20, // kasir+ & admin: AI Command Hub & Approval Queue
  "/registrasi": 50, // admin+
  "/survei": 10, // petugas survei (calon → aktif + foto/geo tag)
  "/kendaraan": 50, // admin: kendaraan & titik transit
  "/sticker": 20, // kasir+: cetak sticker nomor pelanggan
  "/pelanggan": 20, // kasir+
  "/tagihan": 10, // semua role
  "/tagihan-cetak": 10, // semua role (petugas di-scope kelurahan)
  "/rekap-rt-cetak": 20, // kasir+: rekap penagihan RT
  "/kwitansi": 10, // semua role: cetak kwitansi pembayaran
  "/petugas": 50, // admin+
  "/rute": 50, // admin+
  "/jadwal": 10, // semua role
  "/pengangkutan": 10, // semua role
  "/surat-jalan": 10, // semua role: manifest pengangkutan harian
  "/komplain": 10, // semua role
  "/absensi": 10, // petugas: absen masuk/selesai
  "/klaim": 10, // petugas: klaim tunjangan
  "/klaim-cetak": 10, // petugas+: slip klaim dana lapangan
  "/manajemen-tarif": 50, // admin+: kelola tarif & paket
  "/transit": 50, // admin+: kelola titik transit (petugas melihat via peta, bukan halaman ini)
  "/pengeluaran": 50, // admin+
  "/pengeluaran-cetak": 50, // admin+: slip pengeluaran operasional
  "/laporan": 20, // kasir+
  "/laporan-cetak": 20,
  "/laporan-pembayaran-cetak": 20,
  "/pelanggan-cetak": 20,
  "/absensi-cetak": 50,
  "/pengumuman": 50, // admin+
  "/pengaturan": 50, // admin+
  "/notifikasi": 20, // kasir+
  "/rekonsiliasi": 50, // admin+
  "/rekonsiliasi-cetak": 50, // admin+: berita acara rekonsiliasi kas
  "/tpa": 50, // admin+
  "/chat": 50, // admin+: chat petugas ↔ admin
  "/users": 100, // superadmin only
  "/audit-log": 100, // superadmin only
  "/tenants": 100, // superadmin only: manajemen mitra & database
  "/ecosystem-map": 100, // superadmin only: peta persebaran mitra
  "/notifikasi-saas": 100, // superadmin only: alert & notifikasi tenant
  "/subscriptions": 100, // superadmin only: paket & langganan
  "/saas-billing": 100, // superadmin only: invoice & tagihan saas
  "/revenue": 100, // superadmin only: intelligence finansial & fee
  "/tenant-roi": 100, // superadmin only: performa & ROI mitra
  "/crm-prospek": 100, // superadmin only: pipeline lead calon mitra
  "/environmental-impact": 100, // superadmin only: dampak lingkungan & DLH
  "/platform-settings": 100, // superadmin only: monitoring & setting platform
  "/manajemen-artikel": 50, // admin+: artikel & berita edukasi
  "/data-kontrol": 50, // admin+: kontrol data kontak hp admin & petugas
  "/manajemen-marketplace": 50, // admin+: kelola toko resmi & pesanan
  "/pickup-insidental": 20, // kasir+: kelola layanan & cash register pickup sampah
  "/pickup-cetak": 20, // kasir+: cetak nota / kwitansi pickup insidental
  "/driver/peta": 10, // petugas+ / driver OSRM map
};

// API routes that require specific roles.
// Key yang diakhiri "/" berlaku untuk semua sub-path (mis. /api/pelanggan/5).
// Route yang tidak terdaftar di sini akan ditolak (fail-closed).
const API_ROLE_MAP: Record<string, number> = {
  // AI Command Hub & Approval Gate (Kasir+ & Admin)
  "GET:/api/ai-command": 20,
  "POST:/api/ai-command": 20,

  // Auth & public (diizinkan di proxy, dicek di handler masing-masing)
  // /api/auth/* dan /api/publik/* — lihat whitelist di bawah

  // Users (admin+ kelola staf tenant sendiri; superadmin kelola semua akun & platform core)
  "GET:/api/users": 50,
  "POST:/api/users": 50,
  "PUT:/api/users": 50,
  "DELETE:/api/users": 50,

  // Tenants & Mitra Multi-Tenant Core (superadmin only, kecuali current/settings milik admin tenant sendiri)
  "GET:/api/core/tenants": 100,
  "GET:/api/core/tenants/current/settings": 50,
  "PUT:/api/core/tenants/current/settings": 50,
  "POST:/api/core/tenants/current/check-wa-device": 50,
  "GET:/api/core/tenants/": 100,
  "POST:/api/core/tenants": 100,
  "POST:/api/core/tenants/": 100,
  "PUT:/api/core/tenants/": 100,
  "PATCH:/api/core/tenants/": 100,
  "DELETE:/api/core/tenants": 100,
  "DELETE:/api/core/tenants/": 100,
  "GET:/api/core/control-tower": 100,
  "POST:/api/core/control-tower": 100,
  "GET:/api/core/subscriptions/reports": 100,
  "GET:/api/core/payouts": 50,
  "POST:/api/core/payouts": 50,
  "PATCH:/api/core/payouts": 100,
  "GET:/api/core/billing": 100,
  "POST:/api/core/billing": 100,
  "GET:/api/core/crm": 100,
  "POST:/api/core/crm": 100,
  "PATCH:/api/core/crm": 100,
  "GET:/api/core/mitra/register": 100,
  "PATCH:/api/core/mitra/register": 100,
  "GET:/api/core/kecamatan-quota": 100,
  "PATCH:/api/core/kecamatan-quota": 100,

  // Data Kontrol Kontak WA & Blast Calon Pelanggan (admin+)
  "GET:/api/data-kontrol": 50,
  "POST:/api/data-kontrol/blast": 50,

  // Audit log (superadmin only)
  "GET:/api/audit-log": 100,

  // Absensi — petugas absen masuk/selesai, admin lihat semua
  "GET:/api/absensi": 10,
  "POST:/api/absensi": 10,

  // Klaim petugas — petugas ajukan, admin/superadmin proses (PUT)
  "GET:/api/klaim": 10,
  "POST:/api/klaim": 10,
  "PUT:/api/klaim": 50,

  // Auth seed (superadmin only) — DI LUAR /api/auth agar tidak kena bypass proxy
  "POST:/api/seed/admin": 100,

  // Duitku status (admin+)
  "GET:/api/duitku/status": 50,

  // Integrasi Google Contacts (admin+)
  "GET:/api/integrasi/google-contacts": 50,
  "POST:/api/integrasi/google-contacts": 50,
  "PUT:/api/integrasi/google-contacts": 50,
  "DELETE:/api/integrasi/google-contacts": 50,
  "GET:/api/pelanggan/export-google-contacts": 10,

  // Pelanggan — PUT dibuka utk petugas survei (guard jabatan di handler)
  "GET:/api/pelanggan": 10,
  "GET:/api/pelanggan/": 10,
  "POST:/api/pelanggan": 50,
  "POST:/api/pelanggan/cek-wa": 20,
  "POST:/api/pelanggan/import": 50,
  "PUT:/api/pelanggan/": 10,
  "DELETE:/api/pelanggan/": 50,

  // Survei petugas — detail pendaftar (read-only, tanpa data keuangan)
  "GET:/api/survei/": 10,

  // Petugas
  "GET:/api/petugas": 10,
  "GET:/api/petugas/": 10,
  "POST:/api/petugas": 50,
  "PUT:/api/petugas/": 50,
  "DELETE:/api/petugas/": 50,

  // Lokasi realtime petugas (petugas kirim posisi, semua lihat di peta)
  "GET:/api/petugas/lokasi": 10,
  "POST:/api/petugas/lokasi": 10,
  "GET:/api/petugas/me": 10,

  // Kendaraan (dump truck / pickup) — pengemudi kirim lokasi, semua lihat
  "GET:/api/kendaraan": 10,
  "GET:/api/kendaraan/": 10,
  "POST:/api/kendaraan": 50,
  "PUT:/api/kendaraan/": 50,
  "DELETE:/api/kendaraan/": 50,
  "GET:/api/kendaraan/lokasi": 10,
  "POST:/api/kendaraan/lokasi": 10,

  // Titik transit (lapak)
  "GET:/api/transit": 10,
  "POST:/api/transit": 50,
  "PUT:/api/transit": 50,
  "DELETE:/api/transit": 50,
  "GET:/api/transit/": 10,
  "PUT:/api/transit/": 50,
  "DELETE:/api/transit/": 50,

  // Rute
  "GET:/api/rute": 10,
  "GET:/api/rute/": 10,
  "POST:/api/rute": 50,
  "POST:/api/rute/": 50,
  "PUT:/api/rute/": 50,
  "DELETE:/api/rute/": 50,

  // Jadwal
  "GET:/api/jadwal": 10,
  "GET:/api/jadwal/": 10,
  "POST:/api/jadwal": 50,
  "POST:/api/jadwal/": 50,
  "PUT:/api/jadwal/": 50,
  "DELETE:/api/jadwal/": 50,

  // Pengangkutan — petugas di lapangan boleh mencatat/update pengangkutan
  "GET:/api/pengangkutan": 10,
  "POST:/api/pengangkutan": 10,
  "PUT:/api/pengangkutan/": 10,
  "DELETE:/api/pengangkutan/": 50,

  // Lapor angkut cepat (input kode pelanggan) — petugas lapangan
  "GET:/api/pengangkutan/lapor": 10,
  "POST:/api/pengangkutan/lapor": 10,

  // Chat petugas ↔ admin
  "GET:/api/chat": 10,
  "POST:/api/chat": 10,
  "POST:/api/chat/read": 10,

  // Komplain
  "GET:/api/komplain": 10,
  "POST:/api/komplain": 10,
  "POST:/api/komplain/teruskan": 20,
  "PUT:/api/komplain/": 20,
  "DELETE:/api/komplain/": 50,

  // Tagihan
  "GET:/api/tagihan": 10,
  "POST:/api/tagihan": 50,
  "POST:/api/tagihan/": 20, // kasir+ (mis. /api/tagihan/[id]/check-gateway, bayar-multi)
  "PUT:/api/tagihan/": 50,
  "DELETE:/api/tagihan/": 50,
  // Denda juga ditambahkan ke daftar API_ROLE_MAP
  "POST:/api/tagihan/generate": 50,
  "POST:/api/tagihan/tunggakan": 50,
  "POST:/api/tagihan/blast-rt": 20,
  "POST:/api/tagihan/bayar-multi": 20,
  "GET:/api/tagihan/bayar-kolektif": 20,
  "POST:/api/tagihan/bayar-kolektif": 20,

  // Pembayaran — kasir boleh mencatat, verifikasi/reset hanya admin+
  // Pembayaran — petugas tagih boleh mencatat & memverifikasi (guard jabatan di handler)
  "GET:/api/pembayaran": 10,
  "POST:/api/pembayaran": 10,
  "PUT:/api/pembayaran/": 50,
  "DELETE:/api/pembayaran/": 50,

  // Pengeluaran
  "GET:/api/pengeluaran": 50,
  "POST:/api/pengeluaran": 50,
  "PUT:/api/pengeluaran/": 50,
  "DELETE:/api/pengeluaran/": 50,


  // Pengaturan Template
  "GET:/api/pengaturan/": 50,
  "POST:/api/pengaturan/": 50,

  // Pengumuman
  "GET:/api/pengumuman": 10,
  "POST:/api/pengumuman": 50,
  "PUT:/api/pengumuman/": 50,
  "DELETE:/api/pengumuman/": 50,

  // Notifikasi
  "GET:/api/notifikasi/summary": 10,
  "GET:/api/notifikasi": 20,
  "POST:/api/notifikasi": 20,
  "DELETE:/api/notifikasi/": 50,

  // Laporan & ekspor CSV
  "GET:/api/laporan/": 20,

  // Rekonsiliasi
  "GET:/api/rekonsiliasi": 50,
  "POST:/api/rekonsiliasi": 50,
  "DELETE:/api/rekonsiliasi/": 100,

  // TPA
  "GET:/api/tpa": 10,
  "POST:/api/tpa": 50,
  "PUT:/api/tpa/": 50,
  "DELETE:/api/tpa/": 50,

  // Wilayah
  "GET:/api/wilayah": 10,
  "GET:/api/wilayah/": 10,
  "POST:/api/wilayah": 50,
  "PUT:/api/wilayah/": 50,
  "DELETE:/api/wilayah/": 50,
  "GET:/api/wilayah/dedup": 50,
  "POST:/api/wilayah/dedup": 50,

  // Kelurahan & Kecamatan — master referensi wilayah
  "GET:/api/kelurahan": 10,
  "GET:/api/kelurahan/": 10,
  "POST:/api/kelurahan": 50,
  "PUT:/api/kelurahan/": 50,
  "DELETE:/api/kelurahan/": 50,

  // Zona angkut — pembagian area pengambilan sampah per kelurahan
  "GET:/api/zona": 10,
  "GET:/api/zona/": 10,
  "POST:/api/zona": 50,
  "PUT:/api/zona/": 50,
  "DELETE:/api/zona/": 50,

  // Perumahan (estate) — modul layanan perumahan di dalam tenant.
  // PENTING: entri prefix (`/api/perumahan/`) dipakai sebagai fallback untuk
  // sub-path bertingkat seperti `/api/perumahan/{id}/unit`. `POST` pada prefix
  // WAJIB terdaftar, jika tidak route tersebut ditolak fail-closed di bawah.
  "GET:/api/perumahan": 10,
  "POST:/api/perumahan": 50,
  "GET:/api/perumahan/": 10,
  "POST:/api/perumahan/": 50,
  "PUT:/api/perumahan/": 50,

  // Kategori tarif & paket
  "GET:/api/kategori-tarif": 10,
  "POST:/api/kategori-tarif": 50,
  "PUT:/api/kategori-tarif/": 50,
  "DELETE:/api/kategori-tarif/": 50,
  "GET:/api/paket": 10,
  "POST:/api/paket": 50,
  "PUT:/api/paket/": 50,
  "DELETE:/api/paket/": 50,
  "POST:/api/paket/seed": 100,

  // Artikel & Edukasi Publik
  "GET:/api/artikel": 50,
  "GET:/api/artikel/": 50,
  "POST:/api/artikel": 50,
  "PUT:/api/artikel/": 50,
  "DELETE:/api/artikel/": 50,

  // Admin Artikel Namespace
  "GET:/api/admin/artikel": 50,
  "POST:/api/admin/artikel": 50,
  "PUT:/api/admin/artikel/": 50,
  "DELETE:/api/admin/artikel/": 50,

  // Admin Marketplace
  "GET:/api/admin/marketplace": 50,
  "GET:/api/admin/marketplace/": 50,
  "POST:/api/admin/marketplace": 50,
  "POST:/api/admin/marketplace/": 50,
  "PUT:/api/admin/marketplace/": 50,
  "PATCH:/api/admin/marketplace/": 50,
  "DELETE:/api/admin/marketplace/": 50,

  // Admin & Kasir Pickup Insidental
  "GET:/api/admin/pickup": 20,
  "GET:/api/admin/pickup/": 20,
  "POST:/api/admin/pickup": 20,
  "POST:/api/admin/pickup/": 20,
  "PUT:/api/admin/pickup/": 50,
  "PATCH:/api/admin/pickup/": 20,
  "DELETE:/api/admin/pickup/": 50,

  // Peta Pins Ringan (Petugas+)
  "GET:/api/peta": 10,
  "GET:/api/peta/": 10,

  // Protected Seeding & Batch Import (Superadmin only)
  "POST:/api/fill": 100,

  // Ekspor Rekapitulasi Pelanggan (Kasir+)
  "GET:/api/pelanggan/export": 20,

  // Offline Sync Master & Delta (Petugas / Admin+)
  "GET:/api/sync/master": 10,
  "GET:/api/sync/delta": 10,
  "GET:/api/sync/": 10,

  // Mobile Armada, Komplain, & Pickup Task (Petugas / Driver)
  "GET:/api/m/report-armada": 10,
  "GET:/api/m/komplain-armada": 10,
  "POST:/api/m/komplain-armada": 10,
  "GET:/api/m/pickup/tugas": 10,
  "POST:/api/m/pickup/selesai": 10,
  "GET:/api/m/pickup/": 10,
  "POST:/api/m/pickup/": 10,

  // Upload Foto Lapangan (Petugas / Admin)
  "POST:/api/upload": 10,

  // Pengaturan & Notifikasi Tambahan
  "GET:/api/pengaturan": 50,
  "POST:/api/pengaturan": 50,
  "POST:/api/notifikasi/retry": 20,

  // Pelanggan Bulk & Master Pembayaran
  "POST:/api/pelanggan/bulk": 50,
  "GET:/api/pembayaran/": 10,
  "GET:/api/survei": 10,
};

/**
 * Resolusi level role minimum untuk sebuah pasangan method+path API.
 *
 * Diekspor agar bisa diuji tanpa menjalankan middleware Next penuh — bug
 * "POST /api/perumahan/{id}/unit selalu 403" hanya bisa tertangkap bila logika
 * pencocokan prefix ini diuji langsung.
 *
 * Mengembalikan `null` bila rute tidak terdaftar (pemanggil wajib fail-closed).
 */
export function resolveRequiredApiRole(
  method: string,
  pathname: string
): number | null {
  const apiKey = `${method}:${pathname}`;
  const normalizedApiKey = apiKey.endsWith("/") ? apiKey.slice(0, -1) : apiKey;
  const apiKeyWithSlash = apiKey.endsWith("/") ? apiKey : `${apiKey}/`;
  let requiredLevel = API_ROLE_MAP[apiKey] ?? API_ROLE_MAP[normalizedApiKey] ?? API_ROLE_MAP[apiKeyWithSlash];

  // Fallback: prefix match untuk route /[id]
  if (!requiredLevel) {
    for (const [key, level] of Object.entries(API_ROLE_MAP)) {
      if (key.endsWith("/") && (apiKeyWithSlash.startsWith(key) || apiKey.startsWith(key))) {
        requiredLevel = level;
        break;
      }
    }
  }

  return requiredLevel ?? null;
}

const STATIC_PUBLIC_ASSET_PATHS = new Set([
  "/favicon.ico",
  "/robots.txt",
  "/sitemap.xml",
  "/manifest.webmanifest",
  "/bca.svg",
  "/file.svg",
  "/globe.svg",
  "/next.svg",
  "/o2w-logo.svg",
  "/qris.svg",
  "/vercel.svg",
  "/window.svg",
]);

function isStaticPublicAsset(pathname: string, method: string): boolean {
  if (method !== "GET" && method !== "HEAD") return false;
  if (pathname.includes("..") || pathname.includes("\\")) return false;
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/images/") ||
    pathname.startsWith("/icons/") ||
    STATIC_PUBLIC_ASSET_PATHS.has(pathname)
  );
}

function getRoleLevel(role: string): number {
  return ROLE_HIERARCHY[role as Role] ?? 0;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const mode = configuredAppMode();
  const isDemo = mode === 'demo';
  if (isDemoPath(pathname)) return new NextResponse(null, { status: 404 });

  if (isDemo) {
    const url = demoRequestUrl(request.url, request.headers.get('host'));
    if (!demoOrigin(process.env, url)) {
      return NextResponse.json(
        { error: 'Misdirected Request', message: 'Host demo tidak valid.' },
        { status: 421, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } }
      );
    }
    if (!loadDemoKeys()) {
      return NextResponse.json(
        { error: 'Demo belum dikonfigurasi.' },
        { status: 503, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } }
      );
    }
    if (demoExternalEffectBlocked(pathname, request.method)) {
      return NextResponse.json(
        { error: 'Efek eksternal dan webhook dinonaktifkan dalam mode demo.' },
        { status: 503, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } }
      );
    }
  } else {
    // A legacy audit-only deployment is not an implicit live deployment. Do not
    // allow the application's shell/readonly exceptions to grant it live access.
    const legacyAudit = process.env.WASTEPAY_BUILD_PROFILE !== 'demo' && process.env.WASTEPAY_APP_MODE === undefined && process.env.WASTEPAY_DEMO_ENABLED === undefined &&
      (process.env.WASTEPAY_DEPLOYMENT_MODE === 'audit' || (process.env.VERCEL_ENV === 'preview' && !isApprovedReadOnlyDeployment())) &&
      process.env.WASTEPAY_DEPLOYMENT_MODE !== 'application-shell';
    if (mode !== 'live' && !legacyAudit) {
      return NextResponse.json({ error: 'Mode aplikasi belum dikonfigurasi.' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    }
    // Run before host resolution, authentication, cron exemptions or public API
    // handling: even read endpoints can write or contact a customer/provider.
    if (isRestrictedAuditDeployment()) {
      const disposition = auditRequestDisposition(pathname, request.method);
      const response = disposition === 'allow' ? NextResponse.next()
        : disposition === 'redirect' ? NextResponse.redirect(new URL(process.env.WASTEPAY_DEPLOYMENT_MODE === 'application-shell' ? '/login' : '/preview-audit', request.url))
        : NextResponse.json({ error: 'Restricted audit deployment: data access and mutations are disabled' }, { status: 503 });
      response.headers.set('Cache-Control', 'private, no-store');
      response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
      return response;
    }

    if (isApprovedReadOnlyDeployment() && !readOnlyRequestAllowed(pathname, request.method)) {
      const response = pathname.startsWith('/api/') || request.method !== 'GET'
        ? NextResponse.json({ error: 'Kapabilitas belum diaktifkan dalam mode baca saja.' }, { status: 403 })
        : NextResponse.redirect(new URL('/login', request.url));
      response.headers.set('Cache-Control', 'private, no-store');
      return response;
    }

    if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET?.trim()) {
      return NextResponse.json({ error: 'Autentikasi aplikasi live belum dikonfigurasi.' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    }
  }

  // 1. Validasi Keamanan Host & Resolusi Tenant Context (Tolak domain liar & spoofing)
  const hasProxyHeader = Boolean(request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip"));
  const forwardedHost = request.headers.get("x-forwarded-host");
  const hostHeader = request.headers.get("host") || "";
  const rawHost = (hasProxyHeader && forwardedHost) ? forwardedHost : (hostHeader || forwardedHost || "");

  // Di produksi, tolak akses langsung melalui raw IP VPS (wajib melalui domain resmi / reverse proxy)
  if (process.env.NODE_ENV === "production") {
    const cleanHost = normalizeHost(rawHost);
    if (isIP(cleanHost.replace(/^\[|\]$/g, '')) !== 0) {
      return new NextResponse(
        JSON.stringify({
          error: "Misdirected Request",
          message: "Akses langsung melalui IP VPS mentah dilarang pada mode produksi. Gunakan domain resmi.",
          host: rawHost,
        }),
        { status: 421, headers: { "Content-Type": "application/json" } }
      );
    }
  }

  let tenantCtx = await resolveTenantWithDbFallback(rawHost);

  if (!tenantCtx.isValid) {
    const isSuspended = Boolean(tenantCtx.isSuspended);
    return new NextResponse(
      JSON.stringify({
        error: isSuspended ? "Tenant Suspended" : "Misdirected Request",
        message: tenantCtx.rejectionReason || "Domain tidak terdaftar dalam jaringan resmi WastePay.id.",
        host: rawHost,
      }),
      {
        status: isSuspended ? 403 : 421,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const reqHeaders = new Headers(request.headers);
  reqHeaders.set("x-tenant-slug", tenantCtx.tenant.slug);
  reqHeaders.set("x-tenant-id", tenantCtx.tenant.id);
  reqHeaders.set("x-is-core", tenantCtx.isCore ? "1" : "0");

const TENANT_ONLY_PUBLIC_PATHS = [
  "/bayar",
  "/bayar-tagihan",
  "/daftar",
  "/tarif",
  "/pengaduan",
  "/lacak",
  "/coverage",
  "/pickup",
  "/marketplace",
  "/artikel",
  "/unduh",
  "/peta",
  "/peta-lapangan",
  "/petalapangan",
  "/live",
  "/driver",
  "/invoice-tagihan",
  "/kwitansi",
];

function isTenantOnlyPublicPath(lowerPath: string): boolean {
  return TENANT_ONLY_PUBLIC_PATHS.some(
    (prefix) => lowerPath === prefix || lowerPath.startsWith(prefix + "/")
  );
}

  const lowerPath = pathname.toLowerCase();
  if (tenantCtx.isCore && lowerPath === "/sitemap.xml") {
    const coreBase = tenantCtx.baseUrl || "https://o2whero.com";
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${coreBase}</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>\n  <url><loc>${coreBase}/mitra</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>\n</urlset>`;
    return new NextResponse(xml, { status: 200, headers: { "Content-Type": "application/xml; charset=utf-8" } });
  }
  if (tenantCtx.isCore && lowerPath === "/robots.txt") {
    const coreBase = tenantCtx.baseUrl || "https://o2whero.com";
    const txt = `User-Agent: *\nAllow: /\nAllow: /mitra\nDisallow: /dashboard\nDisallow: /tenants\nDisallow: /crm-prospek\nDisallow: /subscriptions\nDisallow: /saas-billing\nDisallow: /revenue\nDisallow: /tenant-roi\nDisallow: /platform-settings\nDisallow: /api/\nDisallow: /login\nSitemap: ${coreBase}/sitemap.xml\n`;
    return new NextResponse(txt, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (tenantCtx.isCore && lowerPath === "/manifest.webmanifest") {
    return NextResponse.json({
      name: "WastePay.id — Platform Pengelolaan Sampah",
      short_name: "WastePay.id",
      description: "Platform SaaS Multi-Tenant Pengelolaan Sampah & Retribusi Digital",
      start_url: "/",
      display: "standalone",
      background_color: "#020617",
      theme_color: "#020617",
      icons: [{ src: "/images/wastepay-indonesia-logo.svg", sizes: "any", type: "image/svg+xml" }],
    });
  }
  // Serve public/static assets without authenticated page/role redirects or no-store overrides.
  if (isStaticPublicAsset(pathname, request.method)) {
    return NextResponse.next({ request: { headers: reqHeaders } });
  }
  if (tenantCtx.isCore && !isDemo && isTenantOnlyPublicPath(lowerPath)) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Halaman publik
  // /peta dan /peta-lapangan dapat diakses langsung oleh petugas lapangan / publik tanpa perlu login.
  // /peta/tv dilindungi token TV (env TV_VIEW_TOKEN) di dalam page-nya sendiri.
  if (
    lowerPath === "/" ||
    lowerPath === "/login" ||
    lowerPath === "/login/" ||
    lowerPath === "/bayar" ||
    lowerPath === "/bayar/" ||
    lowerPath.startsWith("/bayar/") ||
    lowerPath === "/bayar-tagihan" ||
    lowerPath.startsWith("/bayar-tagihan/") ||
    lowerPath === "/daftar" ||
    lowerPath.startsWith("/daftar/") ||
    lowerPath === "/tarif" ||
    lowerPath.startsWith("/tarif/") ||
    lowerPath === "/pengaduan" ||
    lowerPath.startsWith("/pengaduan/") ||
    lowerPath === "/lacak" ||
    lowerPath.startsWith("/lacak/") ||
    lowerPath === "/coverage" ||
    lowerPath.startsWith("/coverage/") ||
    lowerPath === "/privasi" ||
    lowerPath.startsWith("/privasi/") ||
    lowerPath === "/syarat-ketentuan" ||
    lowerPath.startsWith("/syarat-ketentuan/") ||
    lowerPath === "/hapus-akun" ||
    lowerPath.startsWith("/hapus-akun/") ||
    lowerPath === "/pickup" ||
    lowerPath.startsWith("/pickup/") ||
    lowerPath === "/marketplace" ||
    lowerPath.startsWith("/marketplace/") ||
    lowerPath === "/artikel" ||
    lowerPath.startsWith("/artikel/") ||
    lowerPath === "/unduh" ||
    lowerPath.startsWith("/unduh/") ||
    lowerPath === "/mitra" ||
    lowerPath.startsWith("/mitra/") ||
    lowerPath === "/peta" ||
    lowerPath === "/peta/" ||
    lowerPath.startsWith("/peta/") ||
    lowerPath === "/peta-lapangan" ||
    lowerPath === "/peta-lapangan/" ||
    lowerPath.startsWith("/peta-lapangan/") ||
    lowerPath === "/petalapangan" ||
    lowerPath === "/petalapangan/" ||
    lowerPath.startsWith("/petalapangan/") ||
    lowerPath.startsWith("/live")
  ) {
    const publicRes = NextResponse.next({ request: { headers: reqHeaders } });
    if (isDemo) {
      publicRes.headers.set('Cache-Control', 'private, no-store');
      publicRes.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    return publicRes;
  }

  // Rate limit untuk pendaftaran mitra publik (maksimal 3 permintaan / jam per IP)
  if (pathname === "/api/core/mitra/register" && request.method === "POST") {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const key = `mitra-register:${ip}`;
    if (!(await allowAttempt(key, { max: 3, windowMs: 60 * 60 * 1000 }))) {
      const retry = retryAfterSeconds(key);
      return NextResponse.json(
        { error: `Terlalu banyak permintaan pendaftaran mitra. Coba lagi dalam ${Math.ceil(retry / 60)} menit.` },
        { status: 429, headers: { "Retry-After": String(retry) } }
      );
    }
    return NextResponse.next({ request: { headers: reqHeaders } });
  }

  // Auth API, publik API, dan API mobile (background GPS) — dicek di handler masing-masing.
  // /api/mobile/tracking memakai token header (x-tracking-token), bukan cookie sesi,
  // karena dipanggil dari service native Android yang tidak membawa cookie + Origin header.
  if (
    pathname === "/api/health" ||
    pathname.startsWith("/api/cron") ||
    pathname.startsWith("/api/platform/demo-") ||
    (pathname.startsWith("/api/auth") && pathname !== "/api/auth/demo-reset") ||
    pathname.startsWith("/api/publik") ||
    pathname.startsWith("/api/public") ||
    pathname.startsWith("/api/mobile") ||
    pathname.startsWith("/api/marketplace") ||
    pathname.startsWith("/api/pickup") ||
    pathname.startsWith("/api/pembayaran/search") ||
    pathname.startsWith("/api/integrasi/google-contacts/callback")
  ) {
    return NextResponse.next({ request: { headers: reqHeaders } });
  }

  // A shared map/TV token is not a tenant membership or an export grant.
  // Map, location and PDF APIs continue through normal session authorization.

  // ---- CSRF: proteksi request mutasi pada API ber-cookie ----
  // API publik & auth di-skip: stateless (tanpa sesi), bukan target CSRF.
  // Permintaan dengan header Authorization: Bearer (aplikasi mobile) bebas CSRF karena tidak mengandalkan cookie otomatis browser.
  const authHeader = request.headers.get("authorization");
  const isBearerAuth = Boolean(authHeader && authHeader.toLowerCase().startsWith("bearer "));

  const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
  if (MUTATING_METHODS.has(request.method) && pathname.startsWith("/api") && !isBearerAuth) {
    const allowedOriginsSet = new Set<string>([
      new URL(request.url).origin,
      "https://localhost",
      "http://localhost",
      "http://localhost:3000",
      "https://localhost:3000",
      "https://127.0.0.1",
      "http://127.0.0.1",
      "http://127.0.0.1:3000",
      "https://127.0.0.1:3000",
      "capacitor://localhost",
    ]);

    // Host internal / VPS IP
    for (const internalHost of ALLOWED_INTERNAL_HOSTS) {
      allowedOriginsSet.add(`http://${internalHost}`);
      allowedOriginsSet.add(`https://${internalHost}`);
      allowedOriginsSet.add(`http://${internalHost}:3000`);
      allowedOriginsSet.add(`https://${internalHost}:3000`);
    }

    // Domain Core Platform & Pilot
    for (const d of CORE_TENANT.domains) {
      allowedOriginsSet.add(`https://${d}`);
      allowedOriginsSet.add(`http://${d}`);
    }
    for (const d of PILOT_TENANT.domains) {
      allowedOriginsSet.add(`https://${d}`);
      allowedOriginsSet.add(`http://${d}`);
    }

    // Host dari request header (rawHost, Host, X-Forwarded-Host)
    const forwardedHost = request.headers.get("x-forwarded-host");
    const hostHeader = request.headers.get("host");
    for (const h of [forwardedHost, hostHeader, rawHost]) {
      if (h) {
        const clean = normalizeHost(h);
        allowedOriginsSet.add(`http://${h}`);
        allowedOriginsSet.add(`https://${h}`);
        allowedOriginsSet.add(`http://${clean}`);
        allowedOriginsSet.add(`https://${clean}`);
        allowedOriginsSet.add(`http://${clean}:3000`);
        allowedOriginsSet.add(`https://${clean}:3000`);
      }
    }

    // Domain tenant aktif yang ter-resolusi
    if (tenantCtx.isValid && tenantCtx.tenant) {
      if (tenantCtx.baseUrl) {
        try {
          allowedOriginsSet.add(new URL(tenantCtx.baseUrl).origin);
        } catch {}
      }
      if (tenantCtx.tenant.primaryDomain) {
        allowedOriginsSet.add(`https://${tenantCtx.tenant.primaryDomain}`);
        allowedOriginsSet.add(`http://${tenantCtx.tenant.primaryDomain}`);
      }
      if (Array.isArray(tenantCtx.tenant.domains)) {
        for (const d of tenantCtx.tenant.domains) {
          allowedOriginsSet.add(`https://${d}`);
          allowedOriginsSet.add(`http://${d}`);
        }
      }
    }

    const envAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
    if (envAppUrl) {
      const envOrigin = extractOrigin(envAppUrl);
      if (envOrigin) allowedOriginsSet.add(envOrigin);
    }
    if (isDemo) {
      const demoCanonical = demoCanonicalOrigin(process.env);
      if (demoCanonical) allowedOriginsSet.add(demoCanonical);
    }

    const allowedOrigins = Array.from(allowedOriginsSet);
    const ok = isSameOriginRequest(
      request.headers.get("origin"),
      request.headers.get("referer"),
      allowedOrigins
    );
    if (!ok) {
      return NextResponse.json(
        { error: "Forbidden: asal permintaan tidak dikenali" },
        { status: 403 }
      );
    }
  }

  // ---- Halaman invoice publik: anti-enumerasi ----
  // noInvoice berformat INV/{kodePelanggan}/{YYYYMM} (kode pelanggan sequential),
  // jadi halaman ini bisa di-scrape massal. Rate limit per IP — halaman sah
  // (via QR scan) tetap bisa dibuka, enumerator terhambat.
  if (pathname === "/invoice-tagihan") {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const key = `invoice-page:${ip}`;
    if (!(await allowAttempt(key, { max: 60, windowMs: 15 * 60 * 1000 }))) {
      const retry = retryAfterSeconds(key);
      return new NextResponse(
        `Terlalu banyak permintaan. Coba lagi dalam ${Math.ceil(retry / 60)} menit.`,
        { status: 429, headers: { "Retry-After": String(retry) } }
      );
    }
  }

  const token =
    (isBearerAuth && authHeader ? authHeader.slice(7).trim() : null) ||
    request.cookies.get(COOKIE_NAME)?.value ||
    request.cookies.get("__Host-session")?.value ||
    request.cookies.get("session")?.value;
  const user = token ? await verifySessionToken(token) : null;

  // Di host Demo kanonik, sesi preview membawa tenant sintetisnya sendiri.
  if (isDemo && user) {
    tenantCtx = applyDemoPreviewTenant(tenantCtx, user);
    reqHeaders.set("x-tenant-slug", tenantCtx.tenant.slug);
    reqHeaders.set("x-tenant-id", tenantCtx.tenant.id);
    reqHeaders.set("x-is-core", tenantCtx.isCore ? "1" : "0");
  }

  if (user?.role === 'superadmin' && !tenantCtx.isCore && !isDemo) {
    // A tenant hostname is not a support-access grant.
    return pathname.startsWith('/api/')
      ? NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      : new NextResponse('Forbidden', { status: 403 });
  }

  // ---- API Routes ----
  if (pathname.startsWith("/api")) {
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Isolasi Tenant Boundary untuk API (Single Unified WastePay Platform)
    if (user.role !== "superadmin") {
      if (tenantCtx.isCore) {
        // Mitra di platform utama WastePay wajib terikat ke tenant mitra valid (bukan core)
        if (!user.tenantId || user.tenantId === "tenant-core-o2w") {
          return NextResponse.json(
            { error: "Forbidden: Akun mitra harus terikat ke mitra aktif WastePay." },
            { status: 403 }
          );
        }
      } else if (!user.tenantId || user.tenantId !== tenantCtx.tenant.id) {
        return NextResponse.json(
          { error: "Forbidden: Akun Anda tidak memiliki izin pada tenant ini." },
          { status: 403 }
        );
      }
    }

    if (pathname === "/api/auth/demo-reset") {
      if (!isDemo || request.method !== "POST") {
        return NextResponse.json({ error: "Not Found" }, { status: 404 });
      }
      return NextResponse.next({ request: { headers: reqHeaders } });
    }

    // Khusus Superadmin di portal Control Hub WastePay: pisahkan dari endpoint operasional lokal
    if ((tenantCtx.isCore || isDemo) && user.role === "superadmin") {
      const isAllowedCoreApi =
        pathname.startsWith("/api/auth") ||
        pathname.startsWith("/api/core") ||
        pathname.startsWith("/api/users") ||
        pathname.startsWith("/api/audit-log") ||
        pathname.startsWith("/api/notifikasi/summary") ||
        pathname.startsWith("/api/ai-command");

      if (!isAllowedCoreApi) {
        return NextResponse.json(
          { error: "Forbidden: Endpoint operasional lokal hanya untuk akun operasional mitra." },
          { status: 403 }
        );
      }
    }

    if (user.role === 'kasir') {
      const read = request.method === 'GET' && (['/api/tagihan', '/api/pembayaran', '/api/rekonsiliasi'].includes(pathname) || /^\/api\/pembayaran\/\d+(?:\/bukti)?$/.test(pathname));
      const write = request.method === 'POST' && pathname === '/api/pembayaran';
      if (!read && !write) return NextResponse.json({ error: 'Forbidden: cashier capability denied' }, { status: 403 });
    }
    if (user.role === 'petugas') {
      const read = request.method === 'GET' && (
        ['/api/pengangkutan', '/api/pengangkutan/lapor', '/api/pelanggan', '/api/peta', '/api/peta/foto-rumah', '/api/petugas/me', '/api/absensi', '/api/klaim', '/api/m/komplain-armada', '/api/m/report-armada', '/api/m/pickup/tugas'].includes(pathname) ||
        /^\/api\/pelanggan\/\d+(?:\/foto)?$/.test(pathname)
      );
      const write = (request.method === 'POST' && ['/api/pengangkutan/lapor', '/api/absensi', '/api/klaim', '/api/m/komplain-armada', '/api/m/pickup/selesai'].includes(pathname)) ||
        (request.method === 'PUT' && /^\/api\/pengangkutan\/\d+$/.test(pathname));
      if (!read && !write) return NextResponse.json({ error: 'Forbidden: driver assignment capability denied' }, { status: 403 });
    }

    // Non-hierarchical principals get exact endpoint capabilities, never a
    // numeric rank that accidentally unlocks cashier/driver/admin APIs.
    if (user.role === 'operasional' || user.role === 'pelanggan') {
      const endpoint = user.role === 'operasional' ? '/api/operasional/tugas' : '/api/portal/tagihan';
      return (request.method === 'GET' || request.method === 'POST') && pathname === endpoint
        ? NextResponse.next()
        : NextResponse.json({ error: 'Forbidden: principal capability denied' }, { status: 403 });
    }

    const requiredLevel = resolveRequiredApiRole(request.method, pathname);

    // Fail-closed: route API yang tidak terdaftar ditolak
    if (!requiredLevel) {
      return NextResponse.json(
        { error: "Forbidden: rute tidak terdaftar" },
        { status: 403 }
      );
    }

    if (getRoleLevel(user.role) < requiredLevel) {
      return NextResponse.json(
        { error: "Forbidden: Anda tidak memiliki akses ke fitur ini" },
        { status: 403 }
      );
    }

    return NextResponse.next();
  }

  // ---- Page Routes ----
  if (!token) {
    if (pathname === "/komplain" || pathname.startsWith("/komplain/")) {
      return NextResponse.redirect(new URL("/pengaduan", request.url));
    }

    const isAdminPage =
      Object.keys(PAGE_ROLES).some(
        (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
      ) ||
      ["/operasional", "/kasir", "/driver", "/portal"].some(
        (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
      );

    if (isAdminPage) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    return NextResponse.next();
  }

  // User dengan cookie ada — cek revoke/aktif juga untuk halaman
  // (sesi lama setelah ganti password diarahkan ke login).
  const pageUser = user;
  if (!pageUser) {
    const url = new URL("/login", request.url);
    url.searchParams.set("error", "sesi");
    return NextResponse.redirect(url);
  }

  // Isolasi Tenant Boundary untuk Halaman (Single Unified WastePay Platform)
  if (pageUser.role !== "superadmin") {
    if (tenantCtx.isCore) {
      if (!pageUser.tenantId || pageUser.tenantId === "tenant-core-o2w") {
        const url = new URL("/login", request.url);
        url.searchParams.set("error", "tenant_mismatch");
        return NextResponse.redirect(url);
      }
    } else if (!pageUser.tenantId || pageUser.tenantId !== tenantCtx.tenant.id) {
      const url = new URL("/login", request.url);
      url.searchParams.set("error", "tenant_mismatch");
      return NextResponse.redirect(url);
    }
  }

  const finalizeDemo = (res: NextResponse) => {
    if (isDemo) {
      res.headers.set('Cache-Control', 'private, no-store');
      res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    return res;
  };

  if (pageUser.role === 'kasir') {
    return finalizeDemo(pathname === '/kasir' ? NextResponse.next() : NextResponse.redirect(new URL('/kasir', request.url)));
  }
  if (pageUser.role === 'petugas') {
    return finalizeDemo(pathname === '/driver' ? NextResponse.next() : NextResponse.redirect(new URL('/driver', request.url)));
  }
  if (pageUser.role === 'operasional' || pageUser.role === 'pelanggan') {
    const workspace = pageUser.role === 'operasional' ? '/operasional' : '/portal';
    return finalizeDemo(
      pathname === workspace
        ? NextResponse.next()
        : NextResponse.redirect(new URL(workspace, request.url))
    );
  }
  if (pathname === '/operasional' || pathname === '/portal' || pathname === '/driver' || pathname === '/kasir') return finalizeDemo(new NextResponse('Forbidden', { status: 403 }));

  const isSuperadminControlMode = (tenantCtx.isCore || isDemo) && pageUser.role === "superadmin";
  if (isSuperadminControlMode && (pathname === '/mitra-dashboard' || pathname.startsWith('/mitra-dashboard/'))) {
    return new NextResponse('Forbidden', { status: 403 });
  }
  if (!isSuperadminControlMode && (pathname === '/platform' || pathname.startsWith('/platform/'))) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  // Khusus Mode Control Tower WastePay (Superadmin di host utama):
  // Hanya izinkan halaman kontrol & AI Hub, bukan data operasional mikro satu mitra.
  if (isSuperadminControlMode) {
    const isAllowedCorePage =
      pathname === "/" ||
      pathname === "/login" ||
      pathname === "/platform" ||
      pathname.startsWith("/platform/") ||
      pathname === "/mitra" ||
      pathname.startsWith("/mitra/") ||
      pathname === "/dashboard" ||
      pathname.startsWith("/dashboard/") ||
      pathname === "/ai-command" ||
      pathname.startsWith("/ai-command/") ||
      pathname === "/tenants" ||
      pathname.startsWith("/tenants/") ||
      pathname === "/ecosystem-map" ||
      pathname.startsWith("/ecosystem-map/") ||
      pathname === "/notifikasi-saas" ||
      pathname.startsWith("/notifikasi-saas/") ||
      pathname === "/subscriptions" ||
      pathname.startsWith("/subscriptions/") ||
      pathname === "/saas-billing" ||
      pathname.startsWith("/saas-billing/") ||
      pathname === "/revenue" ||
      pathname.startsWith("/revenue/") ||
      pathname === "/tenant-roi" ||
      pathname.startsWith("/tenant-roi/") ||
      pathname === "/crm-prospek" ||
      pathname.startsWith("/crm-prospek/") ||
      pathname === "/environmental-impact" ||
      pathname.startsWith("/environmental-impact/") ||
      pathname === "/platform-settings" ||
      pathname.startsWith("/platform-settings/") ||
      pathname === "/users" ||
      pathname.startsWith("/users/") ||
      pathname === "/audit-log" ||
      pathname.startsWith("/audit-log/") ||
      pathname.startsWith("/profil");

    if (!isAllowedCorePage) {
      const url = new URL(isDemo ? "/platform" : "/dashboard", request.url);
      url.searchParams.set("notice", "tenant_scope_only");
      return NextResponse.redirect(url);
    }
  }

  // Khusus Mitra Operasional: blokir modul Kontrol Pusat WastePay (tenants, revenue, crm-prospek, dll).
  if (!isSuperadminControlMode) {
    const isCoreOnlyPage =
      pathname === "/tenants" ||
      pathname.startsWith("/tenants/") ||
      pathname === "/subscriptions" ||
      pathname.startsWith("/subscriptions/") ||
      pathname === "/saas-billing" ||
      pathname.startsWith("/saas-billing/") ||
      pathname === "/revenue" ||
      pathname.startsWith("/revenue/") ||
      pathname === "/tenant-roi" ||
      pathname.startsWith("/tenant-roi/") ||
      pathname === "/crm-prospek" ||
      pathname.startsWith("/crm-prospek/") ||
      pathname === "/environmental-impact" ||
      pathname.startsWith("/environmental-impact/") ||
      pathname === "/platform-settings" ||
      pathname.startsWith("/platform-settings/") ||
      pathname === "/ecosystem-map" ||
      pathname.startsWith("/ecosystem-map/") ||
      pathname === "/notifikasi-saas" ||
      pathname.startsWith("/notifikasi-saas/");

    if (isCoreOnlyPage) {
      const url = new URL(isDemo ? "/mitra-dashboard" : "/dashboard", request.url);
      url.searchParams.set("notice", "core_scope_only");
      return NextResponse.redirect(url);
    }

    // Proteksi Feature Flags per Tenant
    const FEATURE_PAGE_MAP: Record<string, TenantFeatureKey> = {
      "/manajemen-marketplace": "marketplace",
      "/manajemen-artikel": "artikel",
      "/ai-command": "ai_command",
      "/pickup-insidental": "pickup_incidental",
      "/sticker": "sticker",
      "/transit": "transit_tpa",
      "/tpa": "transit_tpa",
      "/chat": "chat_internal",
      "/absensi": "absensi_klaim",
      "/klaim": "absensi_klaim",
    };

    for (const [prefix, featKey] of Object.entries(FEATURE_PAGE_MAP)) {
      if (pathname === prefix || pathname.startsWith(prefix + "/")) {
        if (!isFeatureEnabled(tenantCtx.tenant, featKey)) {
          const url = new URL("/dashboard", request.url);
          url.searchParams.set("notice", "feature_disabled");
          return NextResponse.redirect(url);
        }
        break;
      }
    }
  }

  // Check page-specific role requirements
  for (const [pagePrefix, minLevel] of Object.entries(PAGE_ROLES)) {
    if (pathname === pagePrefix || pathname.startsWith(pagePrefix + "/")) {
      if (getRoleLevel(pageUser.role) < minLevel) {
        const fallbackPath = pageUser.role === "petugas" ? "/peta" : "/dashboard";
        const url = new URL(fallbackPath, request.url);
        url.searchParams.set("error", "akses");
        return NextResponse.redirect(url);
      }
      break;
    }
  }

  const res = NextResponse.next();
  if (isDemo) {
    res.headers.set('Cache-Control', 'private, no-store');
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  return res;
}

export const config = {
  matcher: ['/:path*'],
};
