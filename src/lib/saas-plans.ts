/**
 * Single source of truth for O2W HERO SaaS subscription plans & commission tiers.
 * Shared across O2WHeroCorePortal marketing, Control Tower analytics, and SaaS Billing.
 */

export interface SaasPlanDefinition {
  id: "kemitraan_depok" | "starter" | "pro" | "enterprise" | "government" | "percontohan";
  name: string;
  marketingLabel: string;
  target: string;
  priceMonthly: number;
  priceFormatted: string;
  commissionRate: number;
  commissionLabel: string;
  waQuota: number;
  wargaMax: string;
  dbType: string;
  recommended?: boolean;
  features: string[];
}

export const SAAS_PLANS: SaasPlanDefinition[] = [
  {
    id: "kemitraan_depok",
    name: "Mitra Resmi WastePay Depok",
    marketingLabel: "Kemitraan Rp 0 / Bulan",
    target: "Jasa Angkut, TPS 3R & Pengelola Kebersihan Depok (1–5 Mitra/Kecamatan)",
    priceMonthly: 0,
    priceFormatted: "Rp 0 / bln (Gratis)",
    commissionRate: 0.1,
    commissionLabel: "10% Lead WastePay · 5% Konsumen Mitra",
    waQuota: 5000,
    wargaMax: "Sesuai kapasitas kecamatan",
    dbType: "WastePay Unified Shared Platform (Isolasi Tenant)",
    recommended: true,
    features: [
      "Biaya langganan & setup platform Rp 0 / bulan",
      "Komisi 10% untuk pelanggan baru dari portal WastePay",
      "Komisi ringan 5% untuk konsumen bawaan mitra sendiri",
      "Dashboard terisolasi per mitra + perhitungan fee real-time",
      "Penagihan digital QRIS, penjadwalan armada & aplikasi driver",
      "Alokasi kuota eksklusif 1–5 mitra per kecamatan Kota Depok",
    ],
  },
  {
    id: "starter",
    name: "Starter",
    marketingLabel: "Paket Starter",
    target: "Bank Sampah & TPS3R Pemula (<= 300 KK)",
    priceMonthly: 349000,
    priceFormatted: "Rp 349 rb / bln",
    commissionRate: 0,
    commissionLabel: "Tanpa Komisi",
    waQuota: 1000,
    wargaMax: "Hingga 300–500 KK",
    dbType: "Multi-Tenant Shared Schema",
    features: [
      "Pencatatan tabungan sampah & iuran digital",
      "Kuitansi & laporan timbangan WhatsApp",
      "Subdomain: namapengelola.o2whero.com",
      "1 Nomor WhatsApp Bot Notifikasi",
      "Support chat jam kerja",
    ],
  },
  {
    id: "pro",
    name: "Kemitraan All-in-One",
    marketingLabel: "Kemitraan All-in-One",
    target: "TPS 3R & BUMDes Aktif (Rujukan: Mitra WastePay.id)",
    priceMonthly: 2000000,
    priceFormatted: "Rp 2 Jt / bln + 10% Komisi",
    commissionRate: 0.1,
    commissionLabel: "10% Komisi Iuran",
    waQuota: 5000,
    wargaMax: "Hingga 3.000+ KK",
    dbType: "Dedicated Tenant Database (Isolasi Penuh)",
    recommended: true,
    features: [
      "Semua fitur paket Starter",
      "Manajemen retribusi bulanan & penagihan otomatis",
      "Dual WhatsApp (Bot Tagihan + Nomor CS Warga)",
      "Pelacakan GPS armada truk & aplikasi driver Android",
      "Payment gateway QRIS & VA otomatis lunas",
      "Dukungan custom domain sendiri (misal: mitra.wastepay.id)",
      "Pendampingan operasional & prioritas 7x24 jam",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    marketingLabel: "Enterprise / Kawasan",
    target: "DLH Kota, Kawasan Industri & Real Estate",
    priceMonthly: 4990000,
    priceFormatted: "Rp 4,99 Jt / bln",
    commissionRate: 0,
    commissionLabel: "Custom SLA",
    waQuota: 20000,
    wargaMax: "Tanpa Batas KK",
    dbType: "Dedicated Cluster DB + High Availability",
    features: [
      "Semua fitur paket Kemitraan All-in-One",
      "Multi-Armada & Multi-Zona Tanpa Batas",
      "Integrasi timbangan digital bridge API",
      "Marketplace agregasi material off-taker",
      "Dedicated Account Manager & SLA 99.9%",
      "Custom SLA & Integrasi ERP Korporat",
    ],
  },
  {
    id: "government",
    name: "Government / DLH",
    marketingLabel: "Government / DLH",
    target: "Dinas Lingkungan Hidup Kab / Kota",
    priceMonthly: 0,
    priceFormatted: "Kontrak Tahunan APBD",
    commissionRate: 0,
    commissionLabel: "Kontrak APBD",
    waQuota: 50000,
    wargaMax: "Skala Kota / Kabupaten",
    dbType: "Gov-Cloud Dedicated Instance",
    features: [
      "Dashboard agregat seluruh TPS 3R kota",
      "Integrasi sinkronisasi data SIPSN KLHK",
      "Pelaporan otomatis reduksi karbon & tonase TPA",
      "Pelatihan petugas DLH & pendampingan lapangan",
      "Perjanjian Kerjasama Resmi Pemda",
    ],
  },
];

export const SAAS_TIER_RATES: Record<string, number> = {
  kemitraan_depok: 0,
  gratis: 0,
  starter: 349000,
  basic: 349000,
  pro: 2000000,
  kemitraan: 2000000,
  enterprise: 4990000,
  percontohan: 0,
};

export function getSaasPlanMonthlyPrice(planId?: string | null): number {
  if (!planId) return 0;
  return SAAS_TIER_RATES[planId.trim().toLowerCase()] ?? 0;
}
