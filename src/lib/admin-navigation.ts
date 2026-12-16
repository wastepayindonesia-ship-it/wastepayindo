import type React from "react";
import {
  LayoutDashboard,
  Bot,
  UserPlus,
  Users,
  MapPin,
  Layers,
  Tag,
  Receipt,
  UserCheck,
  Route,
  Calendar,
  Truck,
  MessageSquareWarning,
  MessageCircle,
  Car,
  Navigation,
  Wallet,
  BarChart3,
  Megaphone,
  Newspaper,
  BellRing,
  Scale,
  Clock,
  HandCoins,
  Landmark,
  Settings,
  ShieldCheck,
  FileText,
  Building2,
  Smartphone,
  PackageCheck,
  ShoppingBag,
  Globe,
  AlertTriangle,
  Package,
  CreditCard,
  TrendingUp,
  Activity,
  Leaf,
  Sliders,
  ClipboardCheck,
  FlaskConical,
} from "lucide-react";
import { getAllowedMenus } from "@/lib/rbac";
import { isFeatureEnabled, type TenantFeatureKey } from "@/lib/tenant/features";
import type { TenantConfig } from "@/lib/tenant/types";

export type NavIconComponent = React.ComponentType<{
  className?: string;
  size?: number;
  strokeWidth?: number;
}>;

export type AdminNavItemDef = {
  key: string;
  label: string;
  desc: string;
  href: string;
  icon: NavIconComponent;
  keywords: string[];
  badge?: string;
  /** Sembunyikan item ini di menu utama bila modul induk bertab sudah tersedia bagi role tsb. */
  hideWhenParentPresent?: string;
};

export type AdminNavGroupDef = {
  key: string;
  stageNumber?: string;
  label: string;
  subtitle?: string;
};

export type MobilePrimaryTabDef = {
  id: string;
  menuKey: string;
  label: string;
  href: string;
  icon: NavIconComponent;
  matcher: (path: string) => boolean;
};

export const MENU_TO_FEATURE: Record<string, TenantFeatureKey> = {
  "manajemen-marketplace": "marketplace",
  artikel: "artikel",
  "ai-command": "ai_command",
  "pickup-insidental": "pickup_incidental",
  sticker: "sticker",
  transit: "transit_tpa",
  tpa: "transit_tpa",
  chat: "chat_internal",
  absensi: "absensi_klaim",
  klaim: "absensi_klaim",
};

export const CORE_ALLOWED_KEYS = [
  "dashboard",
  "ai-command",
  "ecosystem-map",
  "notifikasi-saas",
  "tenants",
  "subscriptions",
  "saas-billing",
  "revenue",
  "tenant-roi",
  "crm-prospek",
  "environmental-impact",
  "users",
  "audit-log",
  "platform-settings",
  "demo-access",
];

// Modul khusus Core SaaS Control Plane — tidak tampil di portal tenant
export const CORE_EXCLUSIVE_KEYS = new Set([
  "tenants",
  "subscriptions",
  "saas-billing",
  "revenue",
  "tenant-roi",
  "crm-prospek",
  "environmental-impact",
  "platform-settings",
  "ecosystem-map",
  "notifikasi-saas",
]);

export const TENANT_STAGE_GROUPS: AdminNavGroupDef[] = [
  { key: "tahap_1", stageNumber: "01", label: "01 · Ringkasan", subtitle: "Pantau harian & persetujuan" },
  { key: "tahap_2", stageNumber: "02", label: "02 · Warga & Wilayah", subtitle: "Pendaftaran, zonasi & tarif" },
  { key: "tahap_3", stageNumber: "03", label: "03 · Armada & Angkut", subtitle: "Rute, ritase & presensi" },
  { key: "tahap_4", stageNumber: "04", label: "04 · Tagihan & Kas", subtitle: "Invoice, pembayaran & laporan" },
  { key: "tahap_5", stageNumber: "05", label: "05 · Layanan & Sistem", subtitle: "Komplain, pesan & pengaturan" },
];

export const CORE_STAGE_GROUPS: AdminNavGroupDef[] = [
  { key: "core_overview", stageNumber: "01", label: "01 · Control Overview" },
  { key: "core_saas", stageNumber: "02", label: "02 · Manajemen Tenant" },
  { key: "core_bi", stageNumber: "03", label: "03 · Revenue & Growth" },
  { key: "core_impact", stageNumber: "04", label: "04 · Dampak & Sistem" },
];

export const ADMIN_NAV_ITEMS: Record<string, AdminNavItemDef> = {
  kasir: { key: 'kasir', label: 'Kasir', desc: 'Penerimaan kas dalam estate penugasan', href: '/kasir', icon: Wallet, keywords: ['kasir', 'penerimaan'] },
  driver: { key: 'driver', label: 'Tugas Driver', desc: 'Assignment aktif hari ini', href: '/driver', icon: Truck, keywords: ['tugas', 'assignment', 'driver'] },
  operasional: { key: 'operasional', label: 'Operasional', desc: 'Tugas dalam area penugasan', href: '/operasional', icon: Route, keywords: ['operasional', 'tugas', 'area'] },
  portal: { key: 'portal', label: 'Tagihan Saya', desc: 'Tagihan milik pelanggan terautentikasi', href: '/portal', icon: Receipt, keywords: ['portal', 'tagihan saya'] },
  // Tahap 1 — Ringkasan
  dashboard: {
    key: "dashboard",
    label: "Ringkasan Operasional",
    desc: "Pantauan KPI retribusi, antrean tindak lanjut & status armada",
    href: "/dashboard",
    icon: LayoutDashboard,
    keywords: ["dashboard", "home", "ringkasan", "ikhtisar", "kpi"],
  },
  "ai-command": {
    key: "ai-command",
    label: "AI Agent Hub",
    desc: "Approval draf laporan eksekutif & moderasi chat warga",
    href: "/ai-command",
    icon: Bot,
    keywords: ["ai", "agent", "approval", "otomatis", "draf"],
    badge: "AI",
  },

  // Tahap 2 — Warga & Wilayah
  daftar: {
    key: "daftar",
    label: "Registrasi Warga",
    desc: "Wizard 5 langkah pendaftaran warga baru",
    href: "/registrasi",
    icon: UserPlus,
    keywords: ["daftar", "registrasi", "warga baru", "onboarding"],
  },
  pelanggan: {
    key: "pelanggan",
    label: "Pelanggan, Survei & QR",
    desc: "Data warga aktif, verifikasi calon pendaftar & stiker QR",
    href: "/pelanggan",
    icon: Users,
    keywords: ["pelanggan", "warga", "survei", "stiker", "barcode", "qr"],
  },
  survei: {
    key: "survei",
    label: "Survei Pendaftar",
    desc: "Verifikasi lapangan calon warga baru & titik GPS",
    href: "/survei",
    icon: ClipboardCheck,
    keywords: ["survei", "survey", "verifikasi", "calon"],
    hideWhenParentPresent: "pelanggan",
  },
  "data-kontrol": {
    key: "data-kontrol",
    label: "Kontrol Kontak WA",
    desc: "Sinkronisasi kontak HP & blast aktivasi pendaftaran",
    href: "/data-kontrol",
    icon: Smartphone,
    keywords: ["kontrol", "kontak", "wa", "whatsapp", "lead"],
  },
  zona: {
    key: "zona",
    label: "Zonasi & Wilayah",
    desc: "Struktur kelurahan, zona layanan & cakupan RT/RW",
    href: "/zona",
    icon: Layers,
    keywords: ["zona", "wilayah", "rt", "rw", "kelurahan", "kecamatan"],
  },
  tarif: {
    key: "tarif",
    label: "Paket & Tarif",
    desc: "Pengaturan paket iuran bulanan & biaya pickup insidental",
    href: "/manajemen-tarif",
    icon: Tag,
    keywords: ["tarif", "harga", "paket", "iuran", "kategori"],
  },

  // Tahap 3 — Armada & Angkut
  peta: {
    key: "peta",
    label: "Peta Rute & GPS",
    desc: "Visualisasi sebaran rumah warga & navigasi OSRM armada",
    href: "/peta",
    icon: MapPin,
    keywords: ["peta", "map", "gis", "osrm", "gps", "koordinat"],
    badge: "Live",
  },
  rute: {
    key: "rute",
    label: "Rute & Jadwal Armada",
    desc: "Master rute pengangkutan & jadwal harian pelanggan",
    href: "/rute",
    icon: Route,
    keywords: ["rute", "jadwal", "senin", "selasa", "pickup", "armada"],
  },
  jadwal: {
    key: "jadwal",
    label: "Jadwal Armada",
    desc: "Jadwal pengangkutan sampah harian",
    href: "/jadwal",
    icon: Calendar,
    keywords: ["jadwal", "pengambilan", "rutin"],
    hideWhenParentPresent: "rute",
  },
  pengangkutan: {
    key: "pengangkutan",
    label: "Log Ritase Angkut",
    desc: "Catatan ritase, volume m³, tonase & status pengangkutan",
    href: "/pengangkutan",
    icon: Truck,
    keywords: ["pengangkutan", "ritase", "volume", "tonase", "sampah"],
  },
  "pickup-insidental": {
    key: "pickup-insidental",
    label: "Pickup Sekali Angkut",
    desc: "Order penjemputan puing/sampah besar & loket kasir pickup",
    href: "/pickup-insidental",
    icon: PackageCheck,
    keywords: ["pickup", "insidental", "puing", "on demand"],
  },
  kendaraan: {
    key: "kendaraan",
    label: "Armada, Transit & TPA",
    desc: "Kelola kendaraan angkut, titik transit & buang akhir TPA",
    href: "/kendaraan",
    icon: Car,
    keywords: ["kendaraan", "truk", "armada", "transit", "tps", "tpa"],
  },
  transit: {
    key: "transit",
    label: "Titik Transit",
    desc: "Lokasi transfer depo sementara",
    href: "/transit",
    icon: Navigation,
    keywords: ["transit", "tps", "depo"],
    hideWhenParentPresent: "kendaraan",
  },
  tpa: {
    key: "tpa",
    label: "Monitoring TPA",
    desc: "Monitoring residu & pembuangan akhir TPA",
    href: "/tpa",
    icon: Landmark,
    keywords: ["tpa", "residu", "pembuangan"],
    hideWhenParentPresent: "kendaraan",
  },
  petugas: {
    key: "petugas",
    label: "Tim Petugas",
    desc: "Data driver, petugas lapangan & link referral",
    href: "/petugas",
    icon: UserCheck,
    keywords: ["petugas", "driver", "supir", "petugas lapangan"],
  },
  absensi: {
    key: "absensi",
    label: "Presensi GPS",
    desc: "Absensi masuk/selesai petugas berbasiskan lokasi GPS",
    href: "/absensi",
    icon: Clock,
    keywords: ["absensi", "presensi", "hadir", "shift"],
  },

  // Tahap 4 — Tagihan & Kas
  tagihan: {
    key: "tagihan",
    label: "Tagihan & Pembayaran",
    desc: "Terbitkan tagihan, verifikasi transfer, QRIS & kirim WA",
    href: "/tagihan",
    icon: Receipt,
    keywords: ["tagihan", "invoice", "bayar", "iuran", "retribusi", "kasir", "tunggakan"],
  },
  pengeluaran: {
    key: "pengeluaran",
    label: "Biaya Operasional",
    desc: "Catat pengeluaran BBM, gaji kru, tol & perawatan truk",
    href: "/pengeluaran",
    icon: Wallet,
    keywords: ["pengeluaran", "biaya", "bbm", "solar", "operasional"],
  },
  klaim: {
    key: "klaim",
    label: "Klaim Dana Petugas",
    desc: "Pengajuan & persetujuan reimbursement biaya lapangan",
    href: "/klaim",
    icon: HandCoins,
    keywords: ["klaim", "reimburse", "dana", "pengajuan"],
  },
  rekonsiliasi: {
    key: "rekonsiliasi",
    label: "Rekonsiliasi Kas",
    desc: "Cocokkan setoran tunai lapangan vs saldo payment gateway",
    href: "/rekonsiliasi",
    icon: Scale,
    keywords: ["rekonsiliasi", "kas", "mutasi", "audit", "duitku"],
  },
  laporan: {
    key: "laporan",
    label: "Laporan Keuangan",
    desc: "Rekap pemasukan, laba rugi, piutang & tonase bulanan",
    href: "/laporan",
    icon: BarChart3,
    keywords: ["laporan", "laba", "rugi", "piutang", "rekap", "pdf", "excel"],
  },

  // Tahap 5 — Layanan & Sistem
  komplain: {
    key: "komplain",
    label: "Tiket Komplain",
    desc: "Pantau aduan warga & eskalasi otomatis ke petugas",
    href: "/komplain",
    icon: MessageSquareWarning,
    keywords: ["komplain", "keluhan", "aduan", "tiket"],
  },
  chat: {
    key: "chat",
    label: "Chat Koordinasi",
    desc: "Komunikasi cepat antara admin pusat & petugas lapangan",
    href: "/chat",
    icon: MessageCircle,
    keywords: ["chat", "pesan", "koordinasi"],
  },
  notifikasi: {
    key: "notifikasi",
    label: "Broadcast & Pengumuman",
    desc: "Blast tagihan WhatsApp, template & pengumuman warga",
    href: "/notifikasi",
    icon: BellRing,
    keywords: ["notifikasi", "broadcast", "wa", "blast", "pengumuman", "template"],
  },
  pengumuman: {
    key: "pengumuman",
    label: "Pengumuman Warga",
    desc: "Buat pengumuman jadwal libur & info layanan",
    href: "/pengumuman",
    icon: Megaphone,
    keywords: ["pengumuman", "info", "banner"],
    hideWhenParentPresent: "notifikasi",
  },
  artikel: {
    key: "artikel",
    label: "Edukasi & CMS",
    desc: "Publikasi artikel edukasi pengelolaan sampah",
    href: "/manajemen-artikel",
    icon: Newspaper,
    keywords: ["artikel", "cms", "edukasi", "berita"],
  },
  "manajemen-marketplace": {
    key: "manajemen-marketplace",
    label: "Toko & Affiliate",
    desc: "Kelola katalog produk kebersihan & affiliate",
    href: "/manajemen-marketplace",
    icon: ShoppingBag,
    keywords: ["marketplace", "produk", "shopee", "affiliate", "toko"],
  },
  pengaturan: {
    key: "pengaturan",
    label: "Pengaturan Sistem",
    desc: "Profil mitra, integrasi WA gateway & jadwal penagihan",
    href: "/pengaturan",
    icon: Settings,
    keywords: ["pengaturan", "setting", "konfigurasi", "integrasi", "gateway"],
  },
  users: {
    key: "users",
    label: "Kelola Akun Admin",
    desc: "Manajemen pengguna & hak akses role",
    href: "/users",
    icon: ShieldCheck,
    keywords: ["users", "admin", "akun", "role", "akses"],
    badge: "Superadmin",
  },
  "audit-log": {
    key: "audit-log",
    label: "Audit Log Sistem",
    desc: "Jejak aktivitas login, perubahan data & keamanan",
    href: "/audit-log",
    icon: FileText,
    keywords: ["audit", "log", "histori", "keamanan"],
    badge: "Audit",
  },

  // Core SaaS Control Plane
  tenants: {
    key: "tenants",
    label: "Mitra & Database",
    desc: "Pendaftaran tenant baru, domain custom & isolasi database",
    href: "/tenants",
    icon: Building2,
    keywords: ["tenant", "mitra", "database", "saas", "kemitraan"],
  },
  "ecosystem-map": {
    key: "ecosystem-map",
    label: "Peta Ekosistem Mitra",
    desc: "Sebaran geografis mitra pengelola sampah",
    href: "/ecosystem-map",
    icon: Globe,
    keywords: ["ekosistem", "peta", "mitra", "nasional"],
  },
  "notifikasi-saas": {
    key: "notifikasi-saas",
    label: "Alert & Insiden SaaS",
    desc: "Pantauan error & alert operasional tenant",
    href: "/notifikasi-saas",
    icon: AlertTriangle,
    keywords: ["alert", "insiden", "monitoring", "saas"],
  },
  subscriptions: {
    key: "subscriptions",
    label: "Paket & Langganan",
    desc: "Konfigurasi tier langganan mitra",
    href: "/subscriptions",
    icon: Package,
    keywords: ["paket", "langganan", "tier", "subscription"],
  },
  "saas-billing": {
    key: "saas-billing",
    label: "Billing & Invoices",
    desc: "Tagihan langganan B2B & fee transaksi mitra",
    href: "/saas-billing",
    icon: CreditCard,
    keywords: ["billing", "invoice", "saas", "fee"],
  },
  revenue: {
    key: "revenue",
    label: "Revenue Intelligence",
    desc: "Analitik pendapatan platform & monetisasi",
    href: "/revenue",
    icon: TrendingUp,
    keywords: ["revenue", "pendapatan", "analitik"],
  },
  "tenant-roi": {
    key: "tenant-roi",
    label: "Performa & ROI Tenant",
    desc: "Evaluasi efisiensi penagihan setiap mitra",
    href: "/tenant-roi",
    icon: Activity,
    keywords: ["roi", "performa", "mitra"],
  },
  "crm-prospek": {
    key: "crm-prospek",
    label: "CRM & Prospek Mitra",
    desc: "Pipeline calon mitra BUMDes, KSM & DLH",
    href: "/crm-prospek",
    icon: UserPlus,
    keywords: ["crm", "prospek", "lead", "kemitraan"],
  },
  "environmental-impact": {
    key: "environmental-impact",
    label: "Dampak Lingkungan & DLH",
    desc: "Laporan reduksi sampah & metrik ESG untuk DLH",
    href: "/environmental-impact",
    icon: Leaf,
    keywords: ["lingkungan", "dlh", "esg", "tonase"],
  },
  "platform-settings": {
    key: "platform-settings",
    label: "Pengaturan Platform",
    desc: "Konfigurasi global control plane SaaS",
    href: "/platform-settings",
    icon: Sliders,
    keywords: ["platform", "pengaturan", "control plane"],
  },
  "demo-access": {
    key: "demo-access",
    label: "Test Dashboard",
    desc: "Buka dashboard setiap peran & tenant pada data Demo sintetis",
    href: "/platform/demo-access",
    icon: FlaskConical,
    keywords: ["test", "dashboard", "demo", "preview", "akses", "role", "tenant"],
    badge: "Demo",
  },
};

export const TENANT_GROUP_MAP: Record<string, string> = {
  dashboard: "tahap_1",
  "ai-command": "tahap_1",

  daftar: "tahap_2",
  pelanggan: "tahap_2",
  survei: "tahap_2",
  "data-kontrol": "tahap_2",
  zona: "tahap_2",
  tarif: "tahap_2",

  peta: "tahap_3",
  rute: "tahap_3",
  jadwal: "tahap_3",
  pengangkutan: "tahap_3",
  "pickup-insidental": "tahap_3",
  kendaraan: "tahap_3",
  transit: "tahap_3",
  tpa: "tahap_3",
  petugas: "tahap_3",
  absensi: "tahap_3",
  operasional: "tahap_3",
  driver: "tahap_3",

  tagihan: "tahap_4",
  kasir: "tahap_4",
  pengeluaran: "tahap_4",
  klaim: "tahap_4",
  rekonsiliasi: "tahap_4",
  laporan: "tahap_4",

  komplain: "tahap_5",
  portal: "tahap_5",
  chat: "tahap_5",
  notifikasi: "tahap_5",
  pengumuman: "tahap_5",
  artikel: "tahap_5",
  "manajemen-marketplace": "tahap_5",
  pengaturan: "tahap_5",
  users: "tahap_5",
  "audit-log": "tahap_5",
};

export const CORE_GROUP_MAP: Record<string, string> = {
  dashboard: "core_overview",
  "ai-command": "core_overview",
  "ecosystem-map": "core_overview",
  "notifikasi-saas": "core_overview",

  tenants: "core_saas",
  subscriptions: "core_saas",
  "saas-billing": "core_saas",

  revenue: "core_bi",
  "tenant-roi": "core_bi",
  "crm-prospek": "core_bi",

  "environmental-impact": "core_impact",
  users: "core_impact",
  "audit-log": "core_impact",
  "platform-settings": "core_impact",
  "demo-access": "core_impact",
};

export function getAllowedNavKeys(options: {
  role?: string | null;
  isCore: boolean;
  tenant?: TenantConfig | null;
}): string[] {
  const { role, isCore, tenant } = options;
  if (!role) return [];

  const rawAllowed = getAllowedMenus(role);
  if (role === 'superadmin' && !isCore) return [];
  if (['kasir', 'petugas', 'operasional', 'pelanggan'].includes(role)) return rawAllowed;
  return (
    isCore
      ? rawAllowed.filter((key) => CORE_ALLOWED_KEYS.includes(key))
      : rawAllowed.filter((key) => !CORE_EXCLUSIVE_KEYS.has(key))
  ).filter((key) => {
    if (key === "demo-access" && process.env.NEXT_PUBLIC_WASTEPAY_APP_MODE !== "demo") {
      return false;
    }
    const featKey = MENU_TO_FEATURE[key];
    if (!featKey || !tenant) return true;
    return isFeatureEnabled(tenant, featKey);
  });
}

export function getGroupedAdminMenus(options: {
  role?: string | null;
  isCore: boolean;
  tenant?: TenantConfig | null;
}): Array<AdminNavGroupDef & { items: AdminNavItemDef[] }> {
  const allowedKeys = getAllowedNavKeys(options);
  const allowedSet = new Set(allowedKeys);
  const groupDefs = options.isCore ? CORE_STAGE_GROUPS : TENANT_STAGE_GROUPS;
  const groupMap = options.isCore ? CORE_GROUP_MAP : TENANT_GROUP_MAP;

  return groupDefs
    .map((group) => ({
      ...group,
      items: allowedKeys
        .filter((key) => groupMap[key] === group.key)
        .map((key) => ADMIN_NAV_ITEMS[key])
        .filter((item): item is AdminNavItemDef => {
          if (!item) return false;
          if (item.hideWhenParentPresent && allowedSet.has(item.hideWhenParentPresent)) {
            return false;
          }
          return true;
        }),
    }))
    .filter((group) => group.items.length > 0);
}

const TENANT_ADMIN_MOBILE_TABS: MobilePrimaryTabDef[] = [
  {
    id: "dashboard",
    menuKey: "dashboard",
    label: "Ringkasan",
    href: "/dashboard",
    icon: LayoutDashboard,
    matcher: (p) => p === "/dashboard",
  },
  {
    id: "peta",
    menuKey: "peta",
    label: "Peta",
    href: "/peta",
    icon: MapPin,
    matcher: (p) => p.startsWith("/peta"),
  },
  {
    id: "pelanggan",
    menuKey: "pelanggan",
    label: "Warga",
    href: "/pelanggan",
    icon: Users,
    matcher: (p) => p.startsWith("/pelanggan") || p.startsWith("/registrasi"),
  },
  {
    id: "tagihan",
    menuKey: "tagihan",
    label: "Tagihan",
    href: "/tagihan",
    icon: Receipt,
    matcher: (p) => p.startsWith("/tagihan"),
  },
  {
    id: "pengaturan",
    menuKey: "pengaturan",
    label: "Sistem",
    href: "/pengaturan",
    icon: Settings,
    matcher: (p) => p.startsWith("/pengaturan"),
  },
];

const TENANT_KASIR_MOBILE_TABS: MobilePrimaryTabDef[] = [
  { id: 'kasir', menuKey: 'kasir', label: 'Kasir', href: '/kasir', icon: Wallet, matcher: (p) => p === '/kasir' },
];

const TENANT_PETUGAS_MOBILE_TABS: MobilePrimaryTabDef[] = [
  { id: 'driver', menuKey: 'driver', label: 'Tugas', href: '/driver', icon: Truck, matcher: (p) => p === '/driver' },
];

const CORE_MOBILE_TABS: MobilePrimaryTabDef[] = [
  {
    id: "dashboard",
    menuKey: "dashboard",
    label: "Ringkasan",
    href: "/dashboard",
    icon: LayoutDashboard,
    matcher: (p) => p === "/dashboard",
  },
  {
    id: "tenants",
    menuKey: "tenants",
    label: "Mitra",
    href: "/tenants",
    icon: Building2,
    matcher: (p) => p.startsWith("/tenants"),
  },
  {
    id: "saas-billing",
    menuKey: "saas-billing",
    label: "Billing",
    href: "/saas-billing",
    icon: CreditCard,
    matcher: (p) => p.startsWith("/saas-billing"),
  },
  {
    id: "platform-settings",
    menuKey: "platform-settings",
    label: "Platform",
    href: "/platform-settings",
    icon: Sliders,
    matcher: (p) => p.startsWith("/platform-settings"),
  },
];

export function getMobilePrimaryTabs(options: {
  role?: string | null;
  isCore: boolean;
  tenant?: TenantConfig | null;
}): MobilePrimaryTabDef[] {
  const allowedSet = new Set(getAllowedNavKeys(options));
  if (options.role === 'petugas') return TENANT_PETUGAS_MOBILE_TABS.filter((t) => allowedSet.has(t.menuKey));
  if (options.role === 'kasir') return TENANT_KASIR_MOBILE_TABS.filter((t) => allowedSet.has(t.menuKey));
  if (options.role === 'operasional' || options.role === 'pelanggan') {
    const key = options.role === 'operasional' ? 'operasional' : 'portal';
    const item = ADMIN_NAV_ITEMS[key];
    return allowedSet.has(key) ? [{ id: key, menuKey: key, label: item.label, href: item.href, icon: item.icon, matcher: (p) => p === item.href }] : [];
  }
  if (options.isCore) {
    return CORE_MOBILE_TABS.filter((t) => allowedSet.has(t.menuKey));
  }
  const source = options.role === 'kasir' ? TENANT_KASIR_MOBILE_TABS : TENANT_ADMIN_MOBILE_TABS;
  return source.filter((t) => allowedSet.has(t.menuKey));
}

export function isNavHrefActive(pathname: string, itemHref: string, currentTab?: string | null): boolean {
  const [baseHref, queryString] = itemHref.split("?");
  if (queryString) {
    const params = new URLSearchParams(queryString);
    const expectedTab = params.get("tab");
    return pathname === baseHref && (!expectedTab || currentTab === expectedTab);
  }
  return pathname === baseHref || (baseHref !== "/" && pathname.startsWith(`${baseHref}/`));
}
