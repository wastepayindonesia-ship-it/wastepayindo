import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import {
  Truck,
  MapPin,
  ArrowRight,
  Megaphone,
  Navigation,
  ShieldCheck,
  QrCode,
  Calendar,
  Clock,
  PhoneCall,
  Home,
  CheckCircle2,
  ChevronRight,
  Sparkles,
  AlertCircle,
  ShoppingBag,
  PackageCheck,
  Leaf,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

import JsonLd from "@/components/JsonLd";
import PublicNavbar from "@/components/PublicNavbar";
import PublicFooter from "@/components/PublicFooter";
import MobileBottomNav from "@/components/mobile/MobileBottomNav";
import LiveActivityCard from "@/components/landing/LiveActivityCard";
import { generateLocalBusinessJsonLd } from "@/lib/seo";
import { DEFAULT_ARTIKEL, getArticleCoverImage, cleanArticleSnippet } from "@/lib/default-articles";
import ArticleImage from "@/components/ArticleImage";
import ProductImage from "@/components/ProductImage";
import { NativeGuardedLink } from "@/components/mobile/LandingApkBanner";
import FloatingWhatsApp from "@/components/FloatingWhatsApp";
import { getLayananImages } from "@/lib/layanan-images";
import { headers } from "next/headers";
import { resolveTenantByHost, buildTenantFilter } from "@/lib/tenant";
import O2WHeroCorePortal from "@/components/core/O2WHeroCorePortal";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const headersList = await headers();
  const host = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  const tenantCtx = resolveTenantByHost(host);

  if (tenantCtx.isCore) {
    return {
      title: "O2W HERO — Software Pengelolaan Sampah, Retribusi QRIS & Logistik TPS3R #1 Indonesia",
      description:
        "Platform SaaS all-in-one pengelolaan sampah, retribusi iuran QRIS otomatis, pelacakan armada supir GPS, dan tabungan sampah digital untuk TPS3R, Bank Sampah, dan Kelurahan di seluruh Indonesia. Terbukti nyata di UPS HERU.",
      keywords: [
        "O2W HERO",
        "Software Pengelolaan Sampah",
        "Aplikasi TPS 3R",
        "SaaS Bank Sampah Indonesia",
        "Sistem Retribusi Sampah QRIS",
        "Aplikasi Supir Sampah GPS",
        "Tagihan Iuran Sampah WhatsApp",
        "Ekonomi Sirkular",
        "UPS HERU Depok",
        "Aplikasi Iuran Sampah RT RW",
        "Kemitraan TPS3R All-in-One",
        "Bagi Hasil Pengelolaan Sampah",
      ],
      alternates: {
        canonical: "https://o2whero.com",
      },
      openGraph: {
        title: "O2W HERO — Software Pengelolaan Sampah & Retribusi TPS3R Terintegrasi",
        description:
          "Otomatiskan TPS3R & Bank Sampah Anda. Tagihan iuran otomatis via WhatsApp QRIS, supir armada navigasi GPS, dan tabungan sampah digital. Naikkan penerimaan kas iuran hingga 300%.",
        url: "https://o2whero.com",
        siteName: "O2W HERO",
        locale: "id_ID",
        type: "website",
        images: [
          {
            url: "https://o2whero.com/og-image.png",
            width: 1200,
            height: 630,
            alt: "O2W HERO Platform Pengelolaan Sampah Terpadu",
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: "O2W HERO — Software Pengelolaan Sampah & Retribusi TPS3R #1",
        description:
          "Otomatiskan tagihan iuran via WhatsApp QRIS, supir armada GPS, dan tabungan sampah digital untuk TPS3R se-Indonesia.",
      },
      robots: {
        index: true,
        follow: true,
        googleBot: {
          index: true,
          follow: true,
          "max-video-preview": -1,
          "max-image-preview": "large",
          "max-snippet": -1,
        },
      },
    };
  }

  return {
    title: "UPS HERU - Jasa Angkut Sampah & Retribusi Digital Kota Depok",
    description:
      "Solusi pengelolaan sampah terpadu Kota Depok oleh UPS HERU (TPS 3R Kalibaru). Penjemputan terjadwal ke rumah warga, pelacakan armada live GPS, transparansi tarif retribusi, dan pembayaran digital via QRIS.",
    alternates: {
      canonical: "/",
    },
  };
}

export default async function LandingPage() {
  const headersList = await headers();
  const host = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  const tenantCtx = resolveTenantByHost(host);

  // Jika domain yang diakses adalah Core Hub (o2whero.com)
  if (tenantCtx.isCore) {
    return <O2WHeroCorePortal />;
  }

  let artikelTop3: Array<{
    id: number;
    slug: string;
    judul: string;
    isi: string;
    kategori: string;
    gambar: string | null;
    createdAt: Date;
  }> = [];

  const tenantScope = buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot);

  try {
    artikelTop3 = await prisma.artikel.findMany({
      where: { diterbitkan: true, ...tenantScope },
      orderBy: { createdAt: "desc" },
      take: 3,
    });
  } catch {
    // ignore
  }

  const existingSlugs = new Set(artikelTop3.map((a) => a.slug));
  const fallbackList = DEFAULT_ARTIKEL.filter((a) => !existingSlugs.has(a.slug));
  const displayedArticles = [...artikelTop3, ...fallbackList].slice(0, 3);

  type PengumumanRingkas = {
    id: number;
    judul: string;
    isi: string;
    penting: boolean;
    createdAt: Date;
  };
  let pengumuman: PengumumanRingkas[] = [];
  try {
    pengumuman = await prisma.pengumuman.findMany({
      where: { untukWilayahId: null, ...tenantScope },
      orderBy: [{ penting: "desc" }, { createdAt: "desc" }],
      take: 3,
    });
  } catch {
    // ignore
  }

  let layananImages = {
    rumahTangga: "/images/layanan/rumah-tangga.jpg",
    niaga: "/images/layanan/niaga-usaha.jpg",
    rtRw: "/images/layanan/rt-rw-kolektif.jpg",
  };
  try {
    layananImages = await getLayananImages();
  } catch {
    // fallback to default
  }

  const brandName = tenantCtx.tenant.branding?.namaMitra || tenantCtx.tenant.namaMitra || "UPS HERU";
  const brandTagline = tenantCtx.tenant.branding?.tagline || "Layanan Pengangkutan Sampah & Retribusi";
  const brandLogo = tenantCtx.tenant.branding?.logoUrl || "/ups-heru-logo.jpg";
  const brandCity = tenantCtx.tenant.branding?.kota || "Kota Depok";
  const brandAddress =
    tenantCtx.tenant.branding?.alamat ||
    "Jl. Kandang Ayam, Kel. Kalibaru, Kec. Cilodong, Kota Depok, Jawa Barat 16414";
  const rawWa = tenantCtx.tenant.branding?.whatsappKontak || "6281400782617";
  const whatsappDigits = rawWa.replace(/\D/g, "").replace(/^0/, "62") || "6281400782617";
  const brandEmail = tenantCtx.tenant.branding?.emailKontak || "kontak@upsheru.com";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 font-sans selection:bg-emerald-700 selection:text-white overflow-x-hidden w-full max-w-full transition-colors pb-20 md:pb-0">
      <JsonLd data={generateLocalBusinessJsonLd()} />

      {/* ── Primary Public Navbar ── */}
      <PublicNavbar
        brandName={brandName}
        tagline={brandTagline}
        logoUrl={brandLogo}
        whatsappDigits={whatsappDigits}
        fiturAktif={tenantCtx.tenant.fiturAktif}
      />

      <main id="main-content" className="w-full max-w-full overflow-x-hidden">
        {/* ── 3. Hero Section ── */}
        <section className="relative overflow-x-hidden w-full max-w-full bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 py-6 sm:py-14 md:py-20 px-3.5 sm:px-6 transition-colors">
          <div className="max-w-6xl mx-auto grid md:grid-cols-12 gap-5 sm:gap-8 lg:gap-14 items-center w-full min-w-0 max-w-full">
            {/* Left Column: Editorial Value Proposition (7 cols) */}
            <div className="md:col-span-7 space-y-5 sm:space-y-6 w-full min-w-0 max-w-full">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#e8f5f4] dark:bg-emerald-950/60 border border-[#d1ecea] dark:border-emerald-800 text-[#0c3d3a] dark:text-emerald-300 text-xs font-bold max-w-full min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#0d7a75] dark:bg-emerald-400 shrink-0" />
                <span className="truncate">Pengelolaan Sampah Terpadu • {brandCity} 2026</span>
              </div>

              <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.2] sm:leading-[1.18] break-words">
                Solusi Pengelolaan Sampah yang{" "}
                <span className="text-emerald-700 dark:text-emerald-400">Memudahkan Warga</span> & Menjaga Lingkungan.
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-300 leading-relaxed font-normal max-w-xl break-words">
                Platform operasional resmi {brandName} ({brandCity}). Kami menghubungkan ribuan rumah tangga dan unit usaha dengan kepastian jadwal angkut, pengaduan cepat, dan kemudahan pembayaran retribusi digital via QRIS.
              </p>

              {/* Action Buttons: 1. Bayar/Cek (Primary), 2. Pengaduan, 3. Daftar (w-full on mobile, text centered) */}
              <div className="space-y-2.5 pt-1 sm:pt-2 w-full min-w-0 max-w-full">
                <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 w-full min-w-0">
                  <Link
                    href="/bayar"
                    className="w-full sm:w-auto min-h-[48px] px-6 py-3.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-extrabold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 active:scale-95 text-center"
                  >
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span>Cek & Bayar Tagihan</span>
                  </Link>

                  <Link
                    href="/pengaduan"
                    className="w-full sm:w-auto min-h-[46px] sm:min-h-[48px] px-5 py-3 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-300/80 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 shadow-sm active:scale-95 text-center"
                  >
                    <Megaphone className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>Pengaduan Warga</span>
                  </Link>

                  <Link
                    href="/daftar"
                    className="w-full sm:w-auto min-h-[46px] sm:min-h-[48px] px-5 py-3 bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 border border-slate-300 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-700 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 shadow-sm active:scale-95 text-center"
                  >
                    <Home className="w-4 h-4 text-slate-600 dark:text-zinc-400 shrink-0" />
                    <span>Daftar Warga Baru</span>
                  </Link>
                </div>

                {/* Sub links: Pickup Sampah Besar & Marketplace */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600 dark:text-zinc-400 w-full min-w-0">
                  <div className="inline-flex items-center gap-1 min-w-0">
                    <span className="text-slate-500 dark:text-zinc-400">Sampah besar / puing?</span>
                    <Link href="/pickup" className="text-emerald-700 dark:text-emerald-400 hover:underline font-bold inline-flex items-center gap-0.5">
                      <span>Pickup Sekali Angkut</span>
                      <ChevronRight className="w-3 h-3" />
                    </Link>
                  </div>
                  <span className="hidden sm:inline text-slate-300 dark:text-zinc-700">•</span>
                  <div className="inline-flex items-center gap-1 min-w-0">
                    <span className="text-slate-500 dark:text-zinc-400">Butuh pupuk kompos?</span>
                    <a href="#produk-olahan" className="text-emerald-700 dark:text-emerald-400 hover:underline font-bold inline-flex items-center gap-0.5">
                      <span>Lihat Produk Olahan</span>
                      <ChevronRight className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Metadata strip: desktop only to avoid mobile box clutter */}
              <div className="hidden md:flex flex-wrap gap-x-6 gap-y-2 text-xs pt-4 border-t border-slate-100 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 font-medium">
                <div>
                  <span className="text-slate-500 dark:text-zinc-500 block text-xs uppercase font-bold tracking-wider">Fasilitas</span>
                  <span className="text-slate-900 dark:text-zinc-100 font-semibold">{brandName} TPS 3R</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-500 block text-xs uppercase font-bold tracking-wider">Wilayah</span>
                  <span className="text-slate-900 dark:text-zinc-100 font-semibold">{brandCity}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-500 block text-xs uppercase font-bold tracking-wider">Kapasitas</span>
                  <span className="text-slate-900 dark:text-zinc-100 font-semibold">15+ Ton / hari</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-500 block text-xs uppercase font-bold tracking-wider">Metode</span>
                  <span className="text-slate-900 dark:text-zinc-100 font-semibold">Kompos & Daur Ulang</span>
                </div>
              </div>
            </div>

            {/* Right Column: Live Activity Feed (5 cols) */}
            <div className="md:col-span-5 w-full min-w-0 max-w-full">
              <LiveActivityCard brandName={brandName} />
            </div>
          </div>

          {/* Municipal Trust Badge Bar */}
          <div className="max-w-6xl mx-auto mt-4 sm:mt-8 p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-zinc-950 border border-slate-200/90 dark:border-zinc-800 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3 text-xs w-full min-w-0 max-w-full overflow-hidden">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 max-w-full">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-sm">
                <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="font-extrabold text-slate-900 dark:text-zinc-100 block text-xs sm:text-sm truncate">Fasilitas Resmi {brandName} ({brandCity})</span>
                <span className="text-slate-600 dark:text-zinc-400 text-[11px] sm:text-xs truncate block">Pengolahan Terintegrasi Kompos, Maggot BSF & Daur Ulang</span>
              </div>
            </div>
            <div className="w-full sm:w-auto flex items-center justify-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-lg border border-emerald-200/60 dark:border-emerald-800 shrink-0 text-[11px] sm:text-xs">
              <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Garansi Jemput Susulan 1x24 Jam</span>
            </div>
          </div>
        </section>

        {/* ── 4. Problem & Tantangan ── */}
        <section className="py-10 sm:py-16 md:py-20 px-4 sm:px-6 bg-[#0c3d3a] text-white">
          <div className="max-w-6xl mx-auto space-y-6 sm:space-y-12">
            <div className="max-w-3xl space-y-2 sm:space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300 block">
                Problem & Tantangan
              </span>
              <h2 className="text-xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight">
                Mengapa Pengelolaan Sampah Tradisional Perlu Diubah?
              </h2>
              <p className="text-xs sm:text-base text-slate-200 leading-relaxed font-normal">
                Setiap hari ratusan ton sampah domestik bercampur tanpa pemilahan, membebani kapasitas TPA dan menyulitkan warga akibat jadwal angkut manual yang sering tidak menentu.
              </p>
            </div>

            {/* 4 Numbered Problem Cards (2-Col on Mobile for neat density) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
              <div className="p-3.5 sm:p-6 rounded-xl sm:rounded-2xl bg-[#124b47] border border-[#1b5e59] flex flex-col justify-between space-y-2 sm:space-y-4">
                <span className="text-base sm:text-xl font-mono font-bold text-emerald-300">01</span>
                <div className="space-y-1 sm:space-y-2">
                  <h3 className="text-xs sm:text-base font-bold text-white leading-tight">Jadwal Tidak Menentu</h3>
                  <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed">
                    Warga sering menunggu berhari-hari tanpa kepastian jam kedatangan armada di depan rumah.
                  </p>
                </div>
              </div>

              <div className="p-3.5 sm:p-6 rounded-xl sm:rounded-2xl bg-[#124b47] border border-[#1b5e59] flex flex-col justify-between space-y-2 sm:space-y-4">
                <span className="text-base sm:text-xl font-mono font-bold text-emerald-300">02</span>
                <div className="space-y-1 sm:space-y-2">
                  <h3 className="text-xs sm:text-base font-bold text-white leading-tight">Tanpa Pemilahan Sumber</h3>
                  <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed">
                    Sampah organik dan anorganik tercampur di wadah yang sama, menghilangkan potensi daur ulang.
                  </p>
                </div>
              </div>

              <div className="p-3.5 sm:p-6 rounded-xl sm:rounded-2xl bg-[#124b47] border border-[#1b5e59] flex flex-col justify-between space-y-2 sm:space-y-4">
                <span className="text-base sm:text-xl font-mono font-bold text-emerald-300">03</span>
                <div className="space-y-1 sm:space-y-2">
                  <h3 className="text-xs sm:text-base font-bold text-white leading-tight">Iuran Tunai Rumit</h3>
                  <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed">
                    Penarikan iuran manual door-to-door sering terkendala uang pas atau ketidakhadiran penghuni.
                  </p>
                </div>
              </div>

              <div className="p-3.5 sm:p-6 rounded-xl sm:rounded-2xl bg-[#124b47] border border-[#1b5e59] flex flex-col justify-between space-y-2 sm:space-y-4">
                <span className="text-base sm:text-xl font-mono font-bold text-emerald-300">04</span>
                <div className="space-y-1 sm:space-y-2">
                  <h3 className="text-xs sm:text-base font-bold text-white leading-tight">Saluran Aduan Tertutup</h3>
                  <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed">
                    Bila sampah terlewat atau timbul tumpukan liar, warga kesulitan menyampaikan keluhan langsung.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 5. Solution & Core Ecosystem ── */}
        <section className="py-10 sm:py-16 md:py-20 px-4 sm:px-6 bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto space-y-6 sm:space-y-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4">
              <div className="max-w-2xl space-y-1.5 sm:space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                  Solusi Terintegrasi
                </span>
                <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Pengelolaan Sampah Mandiri & Berkelanjutan
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
                  Ekosistem terpadu yang memadukan operasional armada fisik dengan sistem monitoring digital untuk kenyamanan seluruh warga.
                </p>
              </div>
              <div className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                Standar Operasional 2026
              </div>
            </div>

            {/* 4 Solution Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
              <div className="bg-white dark:bg-zinc-900 p-4 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200/90 dark:border-zinc-800 shadow-sm hover:border-emerald-700/40 hover:shadow-md transition-all flex flex-col justify-between space-y-3 sm:space-y-4">
                <span className="text-xl sm:text-2xl font-mono font-extrabold text-emerald-700 dark:text-emerald-400">01</span>
                <div className="space-y-1.5 sm:space-y-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-zinc-100">Jadwal Pasti & Terkoordinasi</h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed font-normal">
                    Penjemputan rutin 2–3x seminggu di depan pagar rumah dengan konfirmasi jadwal per kelurahan secara transparan.
                  </p>
                </div>
                <Link href="/tarif" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 pt-1">
                  <span>Lihat Jadwal & Tarif</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="bg-white dark:bg-zinc-900 p-4 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200/90 dark:border-zinc-800 shadow-sm hover:border-emerald-700/40 hover:shadow-md transition-all flex flex-col justify-between space-y-3 sm:space-y-4">
                <span className="text-xl sm:text-2xl font-mono font-extrabold text-emerald-700 dark:text-emerald-400">02</span>
                <div className="space-y-1.5 sm:space-y-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-zinc-100">Fasilitas {brandName} Mandiri</h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed font-normal">
                    Sampah organik diolah menjadi kompos & budidaya maggot BSF di fasilitas TPS 3R, sedangkan anorganik didaur ulang sirkular.
                  </p>
                </div>
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 pt-1">82% Sampah Tereduksi</span>
              </div>

              <div className="bg-white dark:bg-zinc-900 p-4 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200/90 dark:border-zinc-800 shadow-sm hover:border-emerald-700/40 hover:shadow-md transition-all flex flex-col justify-between space-y-3 sm:space-y-4">
                <span className="text-xl sm:text-2xl font-mono font-extrabold text-emerald-700 dark:text-emerald-400">03</span>
                <div className="space-y-1.5 sm:space-y-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-zinc-100">Penagihan WhatsApp & QRIS</h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed font-normal">
                    Notifikasi tagihan masuk berkala ke WhatsApp. Pembayaran selesai dalam hitungan detik via scan QRIS tanpa uang kembalian.
                  </p>
                </div>
                <Link href="/bayar" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 pt-1">
                  <span>Cek Tagihan Warga</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="bg-white dark:bg-zinc-900 p-4 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200/90 dark:border-zinc-800 shadow-sm hover:border-emerald-700/40 hover:shadow-md transition-all flex flex-col justify-between space-y-3 sm:space-y-4">
                <span className="text-xl sm:text-2xl font-mono font-extrabold text-emerald-700 dark:text-emerald-400">04</span>
                <div className="space-y-1.5 sm:space-y-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-zinc-100">Pengaduan Foto Geotagging</h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed font-normal">
                    Sampah terlewat atau ada timbunan liar? Foto lewat HP, koordinat GPS otomatis tersimpan dan unit lapangan segera bergerak.
                  </p>
                </div>
                <Link href="/pengaduan" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 pt-1">
                  <span>Buat Laporan Warga</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* ── 6. Paket & Kategori Layanan (Inspired by BeCycle Waste Registry) ── */}
        <section className="py-10 sm:py-16 md:py-20 px-4 sm:px-6 bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto space-y-6 sm:space-y-12">
            <div className="text-center max-w-2xl mx-auto space-y-2 sm:space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0d7a75] dark:text-emerald-400">
                Pilihan Retribusi
              </span>
              <h2 className="text-xl sm:text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight">
                Paket Layanan Sesuai Kebutuhan Anda
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Pilih skema penjemputan sampah yang paling tepat untuk rumah tinggal perorangan, tempat usaha komersial, maupun kerjasama lingkungan RT/RW.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-4 sm:gap-6 items-stretch">
              {/* Tier 1: Warga Rumah Tangga */}
              <div className="group bg-white dark:bg-zinc-900 border-2 border-[#0d7a75] dark:border-emerald-600 rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm relative hover:shadow-lg transition-all duration-300">
                {/* Popular Ribbon Header */}
                <div className="bg-[#0d7a75] text-white text-xs font-extrabold uppercase py-1.5 px-4 text-center tracking-wider flex items-center justify-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>Pilihan Terpopuler Warga {brandCity}</span>
                </div>

                {/* Banner Visual Layanan */}
                <div className="relative aspect-[21/9] sm:aspect-[16/9] w-full bg-slate-900 overflow-hidden border-b border-slate-100 dark:border-zinc-800">
                  <Image
                    src={layananImages.rumahTangga}
                    alt={`Layanan Pengangkutan Sampah Rumah Tangga ${brandName}`}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover group-hover:scale-105 transition-transform duration-500 opacity-95"
                    priority
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent pointer-events-none" />
                  <span className="absolute bottom-2 left-3 sm:bottom-2.5 sm:left-3.5 text-[11px] sm:text-xs font-bold text-white drop-shadow flex items-center gap-1.5 z-10">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    Penjemputan Depan Pagar (2–3x / mgg)
                  </span>
                </div>

                <div className="p-4 sm:p-7 flex-1 flex flex-col justify-between space-y-3.5 sm:space-y-4">
                  <div className="space-y-3 sm:space-y-4">
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-zinc-100">Rumah Tangga / Warga</h3>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">Untuk pemukiman warga perorangan & komplek cluster</p>
                    </div>
                    <div className="py-2 sm:py-2.5 border-y border-slate-100 dark:border-zinc-800">
                      <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Mulai dari</span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">Rp 40.000</span>
                        <span className="text-xs text-slate-600 dark:text-zinc-400">/ bulan</span>
                      </div>
                    </div>
                    <ul className="space-y-2 sm:space-y-2.5 text-xs text-slate-600 dark:text-zinc-300 font-medium">
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Penjemputan rutin 2–3 kali seminggu</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Diambil langsung di depan pagar rumah</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Notifikasi tagihan WhatsApp & kwitansi</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Konfirmasi jadwal armada per wilayah</span>
                      </li>
                    </ul>
                  </div>
                  <div className="pt-2 sm:pt-4">
                    <Link
                      href="/daftar?kategori=R1"
                      className="w-full min-h-[44px] py-2.5 sm:py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 active:scale-95"
                    >
                      <span>Daftar Rumah Tangga</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Tier 2: Niaga & Toko */}
              <div className="group bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm hover:border-slate-400 hover:shadow-lg transition-all duration-300">
                <div className="relative aspect-[21/9] sm:aspect-[16/9] w-full bg-slate-900 overflow-hidden border-b border-slate-100 dark:border-zinc-800">
                  <Image
                    src={layananImages.niaga}
                    alt={`Layanan Pengangkutan Sampah Usaha & Toko Niaga ${brandName}`}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover group-hover:scale-105 transition-transform duration-500 opacity-95"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent pointer-events-none" />
                  <span className="absolute bottom-2 left-3 sm:bottom-2.5 sm:left-3.5 text-[11px] sm:text-xs font-bold text-white drop-shadow flex items-center gap-1.5 z-10">
                    <span className="w-2 h-2 rounded-full bg-sky-400" />
                    Volume Komersial & Jadwal Rutin
                  </span>
                </div>

                <div className="p-4 sm:p-7 flex-1 flex flex-col justify-between space-y-3.5 sm:space-y-4">
                  <div className="space-y-3 sm:space-y-4">
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-zinc-100">Niaga, Ruko & Usaha</h3>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">Untuk toko retail, warung makan, kafe, kantor & UMKM</p>
                    </div>
                    <div className="py-2 sm:py-2.5 border-y border-slate-100 dark:border-zinc-800">
                      <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Mulai dari</span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">Rp 100.000</span>
                        <span className="text-xs text-slate-600 dark:text-zinc-400">/ bulan</span>
                      </div>
                    </div>
                    <ul className="space-y-2 sm:space-y-2.5 text-xs text-slate-600 dark:text-zinc-300 font-medium">
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Kapasitas penjemputan volume komersial</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Frekuensi harian atau sesuai jadwal usaha</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Invoice resmi untuk pembukuan operasional</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Bukti pengelolaan sampah legal & teratur</span>
                      </li>
                    </ul>
                  </div>
                  <div className="pt-2 sm:pt-4">
                    <Link
                      href="/daftar?kategori=B1"
                      className="w-full min-h-[44px] py-2.5 sm:py-3 bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 dark:hover:bg-zinc-700 text-white font-bold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 active:scale-95"
                    >
                      <span>Daftar Unit Usaha</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Tier 3: RT/RW & Kolektif */}
              <div className="group bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm hover:border-slate-400 hover:shadow-lg transition-all duration-300">
                <div className="relative aspect-[21/9] sm:aspect-[16/9] w-full bg-slate-900 overflow-hidden border-b border-slate-100 dark:border-zinc-800">
                  <Image
                    src={layananImages.rtRw}
                    alt={`Kerjasama Pengelolaan Sampah Lingkungan RT/RW Paguyuban ${brandName}`}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover group-hover:scale-105 transition-transform duration-500 opacity-95"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent pointer-events-none" />
                  <span className="absolute bottom-2 left-3 sm:bottom-2.5 sm:left-3.5 text-[11px] sm:text-xs font-bold text-white drop-shadow flex items-center gap-1.5 z-10">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    Skema Kolektif Lingkungan
                  </span>
                </div>

                <div className="p-4 sm:p-7 flex-1 flex flex-col justify-between space-y-3.5 sm:space-y-4">
                  <div className="space-y-3 sm:space-y-4">
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-zinc-100">Kerjasama Pengurus RT/RW</h3>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">Skema kolektif perumahan, paguyuban & komplek</p>
                    </div>
                    <div className="py-2 sm:py-2.5 border-y border-slate-100 dark:border-zinc-800">
                      <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Skema Pembayaran</span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">Kolektif Lingkungan</span>
                      </div>
                    </div>
                    <ul className="space-y-2 sm:space-y-2.5 text-xs text-slate-600 dark:text-zinc-300 font-medium">
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Tarif hemat per KK untuk seluruh lingkungan</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Laporan rekap pembayaran rutin bagi pengurus RT</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Penetapan rute khusus seluruh jalan komplek</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>Dukungan tong komunal bila dibutuhkan</span>
                      </li>
                    </ul>
                  </div>
                  <div className="pt-2 sm:pt-4">
                    <a
                      href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(`Halo ${brandName}, kami pengurus RT/RW ingin konsultasi kerjasama pengangkutan lingkungan`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full min-h-[44px] py-2.5 sm:py-3 bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-200 font-bold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 active:scale-95"
                    >
                      <span>Konsultasi Pengurus RT</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 6b. Produk Resmi Olahan TPS 3R UPS HERU (Kotak2 Produk Seperti Paket Layanan) ── */}
        <section id="produk-olahan" className="py-10 sm:py-16 md:py-20 px-4 sm:px-6 bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto space-y-6 sm:space-y-12">
            <div className="text-center max-w-2xl mx-auto space-y-2 sm:space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0d7a75] dark:text-emerald-400 flex items-center justify-center gap-1.5">
                <Leaf className="w-3.5 h-3.5" />
                <span>Ekonomi Sirkular Kota Depok</span>
              </span>
              <h2 className="text-xl sm:text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight">
                Produk Resmi Olahan TPS 3R UPS HERU
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
                Pilih produk turunan hasil biokonversi dan daur ulang sampah terpilah. Setiap pembelian langsung membuka halaman produk resmi untuk pemesanan instan tanpa repot.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-4 sm:gap-6 items-stretch">
              {/* Box 1: Pupuk Kompos Organik 5kg */}
              <div className="group bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 hover:border-[#0d7a75] dark:hover:border-emerald-500 rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-xl transition-all duration-300">
                <div className="bg-[#0d7a75] text-white text-[11px] font-extrabold uppercase py-1.5 px-4 text-center tracking-wider flex items-center justify-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>Pilihan Terfavorit Pekarangan</span>
                </div>

                <div className="relative aspect-[21/9] sm:aspect-[16/10] w-full bg-slate-900 overflow-hidden border-b border-slate-100 dark:border-zinc-800">
                  <ProductImage
                    src="https://images.unsplash.com/photo-1585314062340-f1a5a7c9328d?auto=format&fit=crop&w=800&q=80"
                    alt="Pupuk Kompos Organik TPS 3R UPS HERU 5kg"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-95"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent pointer-events-none" />
                  <span className="absolute bottom-2 left-3 sm:bottom-2.5 sm:left-3.5 text-[11px] font-bold text-white drop-shadow flex items-center gap-1.5 z-10">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    Pupuk Organik Matang (5 Kg)
                  </span>
                </div>

                <div className="p-4 sm:p-7 flex-1 flex flex-col justify-between space-y-3.5 sm:space-y-4">
                  <div className="space-y-3 sm:space-y-4">
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                        Pupuk Kompos Organik (5 kg)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Fermentasi sampah organik dapur warga TPS 3R Kalibaru
                      </p>
                    </div>
                    <div className="py-2 sm:py-2.5 border-y border-slate-200/80 dark:border-zinc-800">
                      <span className="text-xs text-slate-400 font-medium">Harga Resmi</span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">Rp 25.000</span>
                        <span className="text-xs text-slate-500">/ sak</span>
                      </div>
                    </div>
                    <ul className="space-y-2 sm:space-y-2.5 text-xs text-slate-600 dark:text-zinc-300 font-medium">
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0d7a75] shrink-0 mt-0.5" />
                        <span>Kaya unsur hara makro & mikro alami</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0d7a75] shrink-0 mt-0.5" />
                        <span>Menggemburkan tanah & menyuburkan tanaman</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0d7a75] shrink-0 mt-0.5" />
                        <span>Steril dari bakteri jahat & bebas biji gulma</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0d7a75] shrink-0 mt-0.5" />
                        <span>Bisa diantar kurir atau ambil di lokasi TPS 3R</span>
                      </li>
                    </ul>
                  </div>

                  <div className="pt-2 sm:pt-4">
                    <Link
                      href="/marketplace/pupuk-kompos-organik-5kg"
                      className="w-full min-h-[44px] py-2.5 sm:py-3.5 bg-[#0d7a75] hover:bg-[#0b6460] text-white font-bold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 active:scale-95"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>Buka Produk & Pesan</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Box 2: Pupuk Organik Cair (POC) 1 Liter */}
              <div className="group bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 hover:border-emerald-500 rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-xl transition-all duration-300">
                <div className="bg-emerald-700 text-white text-[11px] font-extrabold uppercase py-1.5 px-4 text-center tracking-wider flex items-center justify-center gap-1.5">
                  <Leaf className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>Konsentrat Nutrisi Daun & Akar</span>
                </div>

                <div className="relative aspect-[21/9] sm:aspect-[16/10] w-full bg-slate-900 overflow-hidden border-b border-slate-100 dark:border-zinc-800">
                  <ProductImage
                    src="https://images.unsplash.com/photo-1523348837708-15d4a09cfac2?auto=format&fit=crop&w=600&q=80"
                    alt="Pupuk Organik Cair POC UPS HERU 1 Liter"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-95"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent pointer-events-none" />
                  <span className="absolute bottom-2 left-3 sm:bottom-2.5 sm:left-3.5 text-[11px] font-bold text-white drop-shadow flex items-center gap-1.5 z-10">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    Bio-Nutrisi Tanaman (1 Liter)
                  </span>
                </div>

                <div className="p-4 sm:p-7 flex-1 flex flex-col justify-between space-y-3.5 sm:space-y-4">
                  <div className="space-y-3 sm:space-y-4">
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                        Pupuk Organik Cair (POC) 1L
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Konsentrat mikroorganisme baik siap campur semprot
                      </p>
                    </div>
                    <div className="py-2 sm:py-2.5 border-y border-slate-200/80 dark:border-zinc-800">
                      <span className="text-xs text-slate-400 font-medium">Harga Resmi</span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">Rp 35.000</span>
                        <span className="text-xs text-slate-500">/ botol</span>
                      </div>
                    </div>
                    <ul className="space-y-2 sm:space-y-2.5 text-xs text-slate-600 dark:text-zinc-300 font-medium">
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>Kaya mikroba aktif pemacu pertumbuhan</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>Mudah diserap daun melalui stomata</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>Sangat hemat, 1 botol menghasilkan puluhan liter</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>Aman untuk tanaman sayur konsumsi & hias</span>
                      </li>
                    </ul>
                  </div>

                  <div className="pt-2 sm:pt-4">
                    <Link
                      href="/marketplace/poc-nutrisi-tanaman-1l"
                      className="w-full min-h-[44px] py-2.5 sm:py-3.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 active:scale-95"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>Buka Produk & Pesan</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Box 3: Tempat Sampah Pilah 2-in-1 */}
              <div className="group bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 hover:border-teal-500 rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-xl transition-all duration-300">
                <div className="bg-teal-700 text-white text-[11px] font-extrabold uppercase py-1.5 px-4 text-center tracking-wider flex items-center justify-center gap-1.5">
                  <PackageCheck className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                  <span>Solusi Pilah Praktis Keluarga</span>
                </div>

                <div className="relative aspect-[21/9] sm:aspect-[16/10] w-full bg-slate-900 overflow-hidden border-b border-slate-100 dark:border-zinc-800">
                  <ProductImage
                    src="https://images.unsplash.com/photo-1532996122724-e3c354a0b15b?auto=format&fit=crop&w=600&q=80"
                    alt="Tempat Sampah Pilah 2 in 1 UPS HERU"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-95"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent pointer-events-none" />
                  <span className="absolute bottom-2 left-3 sm:bottom-2.5 sm:left-3.5 text-[11px] font-bold text-white drop-shadow flex items-center gap-1.5 z-10">
                    <span className="w-2 h-2 rounded-full bg-teal-400" />
                    Kapasitas 2×20 Liter Pedal
                  </span>
                </div>

                <div className="p-4 sm:p-7 flex-1 flex flex-col justify-between space-y-3.5 sm:space-y-4">
                  <div className="space-y-3 sm:space-y-4">
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                        Tempat Sampah Pilah 2-in-1
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Kompartemen terpisah pedal higienis untuk dapur & ruang kerja
                      </p>
                    </div>
                    <div className="py-2.5 border-y border-slate-200/80 dark:border-zinc-800">
                      <span className="text-xs text-slate-400 font-medium">Harga Resmi</span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">Rp 120.000</span>
                        <span className="text-xs text-slate-500">/ set</span>
                      </div>
                    </div>
                    <ul className="space-y-2 sm:space-y-2.5 text-xs text-slate-600 dark:text-zinc-300 font-medium">
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                        <span>Dua ruang pisah: Organik & Anorganik</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                        <span>Sistem pedal kaki higienis tanpa sentuh tangan</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                        <span>Bahan kokoh berkualitas tahan lama</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                        <span>Mempermudah pemilahan langsung dari rumah</span>
                      </li>
                    </ul>
                  </div>

                  <div className="pt-2 sm:pt-4">
                    <Link
                      href="/marketplace/tempat-sampah-pilah-2in1"
                      className="w-full min-h-[44px] py-2.5 sm:py-3.5 bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 active:scale-95"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>Buka Produk & Pesan</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Link to Full Marketplace Catalog */}
            <div className="text-center pt-2">
              <Link
                href="/marketplace"
                className="inline-flex items-center justify-center w-full sm:w-auto gap-2 px-4 sm:px-6 py-3 sm:py-3.5 rounded-xl sm:rounded-2xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 font-bold text-xs sm:text-sm transition-all shadow-sm active:scale-95 text-center"
              >
                <ShoppingBag className="w-4 h-4 text-[#ee4d2d] shrink-0" />
                <span>Buka Katalog Lengkap Rekomendasi Alat Kebersihan & Pilah Sampah (Shopee Affiliate)</span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </Link>
            </div>
          </div>
        </section>

        {/* ── 7. Cakupan Wilayah & Rute Operasional Depok ── */}
        <section className="py-10 sm:py-16 md:py-20 px-4 sm:px-6 bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto space-y-6 sm:space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0d7a75] dark:text-emerald-400 block">
                  Jangkauan Armada Depok
                </span>
                <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Wilayah Operasional Aktif Terlayani
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  Penjemputan rutin armada truk pickup & motor roda 3 melintasi kelurahan berikut di Kota Depok:
                </p>
              </div>
              <a
                href="https://wa.me/6281400782617?text=Halo%20UPS%20HERU,%20apakah%20lingkungan%20saya%20sudah%20termasuk%20wilayah%20layanan%20pengangkutan?"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0d7a75] hover:underline shrink-0"
              >
                <span>Konsultasi Jangkauan Wilayah via WA</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4">
              {[
                { name: "Kalibaru", days: "Sen, Rab, Jum", area: "Zona Inti TPS 3R & Poros Utama" },
                { name: "Cilodong", days: "Sel, Kam, Sab", area: "Pemukiman Warga & Ruko Raya" },
                { name: "Jatimulya", days: "Sen, Rab, Jum", area: "Cluster Perumahan & Perkampungan" },
                { name: "Sukamaju", days: "Sel, Kam, Sab", area: "Poros Tole Iskandar & Sekitarnya" },
                { name: "Kalimulya", days: "Sen, Kam, Sab", area: "Kebon Duren & Sektor Pemukiman" },
              ].map((w, i) => (
                <div key={i} className="last:col-span-2 sm:last:col-span-1 p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 shadow-sm space-y-1.5 hover:border-[#0d7a75]/40 transition-all">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-zinc-100">
                    <MapPin className="w-3.5 h-3.5 text-[#0d7a75] shrink-0" />
                    <span>Kel. {w.name}</span>
                  </div>
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md inline-block">
                    {w.days}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-zinc-400 leading-tight">
                    {w.area}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── 8. Multi-step Onboarding Workflow (Inspired by BeCycle Process) ── */}
        <section className="py-10 sm:py-16 md:py-20 px-4 sm:px-6 bg-white dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto space-y-6 sm:space-y-12">
            <div className="max-w-2xl space-y-1.5 sm:space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0d7a75] dark:text-emerald-400 block">
                Alur Berlangganan
              </span>
              <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight">
                Empat Langkah Mudah Menuju Lingkungan Bersih
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
                Proses registrasi cepat dan transparan tanpa birokrasi berbelit.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
              <div className="p-3.5 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex sm:flex-col items-start gap-3 sm:gap-0 sm:space-y-3">
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#0d7a75] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-zinc-100">Pendaftaran Online</h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed font-normal">
                    Isi formulir pendaftaran dengan nama, alamat rumah/usaha, RT/RW, dan nomor WhatsApp aktif Anda.
                  </p>
                </div>
              </div>

              <div className="p-3.5 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex sm:flex-col items-start gap-3 sm:gap-0 sm:space-y-3">
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#0d7a75] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center shrink-0">
                  2
                </span>
                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-zinc-100">Verifikasi & Penentuan Rute</h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed font-normal">
                    Petugas operasional memvalidasi lokasi penjemputan dan menetapkan hari jadwal rute yang melintas.
                  </p>
                </div>
              </div>

              <div className="p-3.5 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex sm:flex-col items-start gap-3.5 sm:gap-0 sm:space-y-3">
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#0d7a75] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center shrink-0">
                  3
                </span>
                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-zinc-100">Penjemputan Rutin</h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed font-normal">
                    Letakkan wadah sampah di depan pagar pada hari jadwal; armada kami akan mengangkut sampah secara teratur.
                  </p>
                </div>
              </div>

              <div className="p-3.5 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex sm:flex-col items-start gap-3 sm:gap-0 sm:space-y-3">
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#0d7a75] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center shrink-0">
                  4
                </span>
                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-zinc-100">Tagihan WhatsApp & QRIS</h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed font-normal">
                    Terima rincian tagihan via WhatsApp di awal bulan dan selesaikan pembayaran instan via QRIS kapan saja.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 9. Papan Pengumuman Resmi (Jika Ada) ── */}
        {pengumuman.length > 0 && (
          <section className="bg-amber-50/70 dark:bg-amber-950/20 border-b border-amber-200/80 dark:border-amber-900/50 py-8 sm:py-12 px-4 sm:px-6 transition-colors">
            <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <div className="p-2 bg-amber-200/80 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 rounded-xl shrink-0">
                  <Megaphone className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-zinc-100">Pengumuman Resmi Warga</h2>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">Pemberitahuan terkini seputar operasional dinas pengangkutan</p>
                </div>
              </div>

              <div className="grid md:grid-cols-3 gap-3 sm:gap-4">
                {pengumuman.map((p) => (
                  <div
                    key={p.id}
                    className={`p-4 sm:p-5 rounded-xl sm:rounded-2xl border ${
                      p.penting
                        ? "bg-white dark:bg-zinc-900 border-rose-300 dark:border-rose-800 text-slate-900 dark:text-zinc-100 shadow-sm"
                        : "bg-white dark:bg-zinc-900 border-amber-200 dark:border-amber-900/40 text-slate-900 dark:text-zinc-100 shadow-sm"
                    }`}
                  >
                    {p.penting && (
                      <span className="inline-block px-2 py-0.5 bg-rose-600 text-white text-[10px] font-bold uppercase rounded-md mb-2">
                        Penting
                      </span>
                    )}
                    <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100 mb-1.5">{p.judul}</h3>
                    <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed mb-2.5">{p.isi}</p>
                    <p className="text-[10px] font-medium text-slate-400 dark:text-zinc-500">
                      {p.createdAt.toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ── 10. Edukasi Lingkungan (Kabar & Panduan Praktis) ── */}
        <section className="py-10 sm:py-16 md:py-20 px-4 sm:px-6 bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto space-y-6 sm:space-y-10">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-3 sm:gap-4">
              <div className="max-w-2xl space-y-1">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0d7a75] dark:text-emerald-400 block">
                  Edukasi Lingkungan
                </span>
                <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Kabar & Panduan Praktis Kebersihan
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
                  Panduan memilah sampah di rumah, informasi armada kebersihan, dan kabar TPS 3R Kota Depok.
                </p>
              </div>
              <Link
                href="/artikel"
                className="inline-flex items-center justify-center w-full sm:w-auto gap-1.5 px-4 py-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:border-slate-300 text-slate-800 dark:text-zinc-200 rounded-xl text-xs font-bold transition-colors shrink-0 shadow-sm"
              >
                <span>Lihat Semua Artikel</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid md:grid-cols-3 gap-4 sm:gap-6">
              {displayedArticles.map((a) => {
                const cover = getArticleCoverImage(a.gambar, a.kategori);
                const snippet = cleanArticleSnippet(a.isi, 130);
                return (
                  <Link
                    key={a.id}
                    href={`/artikel/${a.slug}`}
                    className="group flex flex-col bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-xl sm:rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:border-emerald-300 transition-all"
                  >
                    <div className="h-36 sm:h-44 bg-slate-900 border-b border-slate-100 dark:border-zinc-800 relative overflow-hidden flex items-center justify-center">
                      <ArticleImage
                        src={cover}
                        alt={a.judul}
                        fallbackCategory={a.kategori}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-black/60 backdrop-blur-md text-white text-[10px] font-extrabold uppercase rounded-md shadow-sm z-10">
                        {a.kategori}
                      </span>
                    </div>

                    <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-2.5 sm:space-y-3">
                      <div className="space-y-1.5 sm:space-y-2">
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-zinc-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors leading-snug">
                          {a.judul}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2 leading-relaxed font-normal">
                          {snippet}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-400 dark:text-zinc-500">
                        <span>{formatDate(a.createdAt)}</span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400 group-hover:underline inline-flex items-center gap-1">
                          Baca Panduan
                          <ChevronRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── 11. FAQ Seputar Layanan Warga ── */}
        <section className="py-10 sm:py-16 md:py-20 px-4 sm:px-6 bg-white dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800">
          <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8">
            <div className="text-center space-y-1.5 sm:space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0d7a75] dark:text-emerald-400">
                Pusat Informasi
              </span>
              <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight">
                Tanya Jawab Seputar Layanan UPS HERU
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
                Pertanyaan yang paling sering diajukan warga terkait prosedur pengangkutan dan pembayaran.
              </p>
            </div>

            <div className="space-y-2.5 sm:space-y-3">
              <details className="group bg-slate-50/50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-3.5 sm:p-5 transition-all open:ring-1 open:ring-[#0d7a75]">
                <summary className="font-bold text-xs sm:text-sm text-slate-900 dark:text-zinc-100 cursor-pointer list-none flex items-center justify-between gap-3">
                  <span>1. Berapa kali dalam seminggu sampah rumah tangga saya dijemput?</span>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-open:rotate-90 transition-transform shrink-0" />
                </summary>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-2.5 leading-relaxed pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                  Untuk paket rumah tangga standar, penjemputan dilakukan secara rutin 2 hingga 3 kali seminggu sesuai jadwal zona jalan Anda (misal Senin–Rabu–Jumat atau Selasa–Kamis–Sabtu). Jam operasional armada berlangsung mulai pukul 07.00 hingga 17.00 WIB.
                </p>
              </details>

              <details className="group bg-slate-50/50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-3.5 sm:p-5 transition-all open:ring-1 open:ring-[#0d7a75]">
                <summary className="font-bold text-xs sm:text-sm text-slate-900 dark:text-zinc-100 cursor-pointer list-none flex items-center justify-between gap-3">
                  <span>2. Bagaimana jika sampah saya terlewat dan belum terangkut oleh petugas?</span>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-open:rotate-90 transition-transform shrink-0" />
                </summary>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-2.5 leading-relaxed pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                  Bila pintu pagar terkunci atau armada belum sempat melintas, Anda dapat langsung membuat laporan melalui menu &quot;Pengaduan&quot; di situs ini atau chat ke WhatsApp CS resmi. Tim reaksi cepat kami akan melakukan penjemputan susulan maksimal 1x24 jam.
                </p>
              </details>

              <details className="group bg-slate-50/50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-3.5 sm:p-5 transition-all open:ring-1 open:ring-[#0d7a75]">
                <summary className="font-bold text-xs sm:text-sm text-slate-900 dark:text-zinc-100 cursor-pointer list-none flex items-center justify-between gap-3">
                  <span>3. Apakah UPS HERU melayani sampah skala besar (puing renovasi / tebangan pohon)?</span>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-open:rotate-90 transition-transform shrink-0" />
                </summary>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-2.5 leading-relaxed pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                  Ya, kami melayani pengangkutan khusus volume besar (insidental) seperti puing bangunan, dahan/pohon tebangan, atau pembersihan gudang dengan tarif borongan terpisah menggunakan truk engkel/dump truck. Silakan hubungi Call Center WhatsApp untuk survei volume dan estimasi biaya.
                </p>
              </details>

              <details className="group bg-slate-50/50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-3.5 sm:p-5 transition-all open:ring-1 open:ring-[#0d7a75]">
                <summary className="font-bold text-xs sm:text-sm text-slate-900 dark:text-zinc-100 cursor-pointer list-none flex items-center justify-between gap-3">
                  <span>4. Bagaimana cara pembayaran tagihan jika warga tidak memiliki mobile banking?</span>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-open:rotate-90 transition-transform shrink-0" />
                </summary>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-2.5 leading-relaxed pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                  Pembayaran QRIS dapat di-scan melalui dompet digital apa pun (GoPay, OVO, ShopeePay, Dana, LinkAja) atau dibantu oleh gerai minimarket/agen pembayaran terdekat. Warga juga dapat melakukan pembayaran tunai langsung di kantor operasional UPS HERU atau melalui petugas resmi berbekal kwitansi digital.
                </p>
              </details>

              <details className="group bg-slate-50/50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-3.5 sm:p-5 transition-all open:ring-1 open:ring-[#0d7a75]">
                <summary className="font-bold text-xs sm:text-sm text-slate-900 dark:text-zinc-100 cursor-pointer list-none flex items-center justify-between gap-3">
                  <span>5. Bagaimana prosedur pendaftaran kolektif satu lingkungan RT atau perumahan?</span>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-open:rotate-90 transition-transform shrink-0" />
                </summary>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-2.5 leading-relaxed pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                  Pengurus RT/RW atau perwakilan paguyuban cluster dapat menghubungi tim kami. Kami akan melakukan survei jalur jalan, penentuan armada penjemput yang sesuai (motor roda 3 atau truk pickup), dan memberikan tarif kolektif terpadu dengan laporan rekapitulasi pembayaran bulanan.
                </p>
              </details>
            </div>
          </div>
        </section>

        {/* ── 12. Call-To-Action Penutup (Deep Forest Teal ala BeCycle) ── */}
        <section className="bg-[#0c3d3a] text-white py-10 sm:py-16 px-4 sm:px-6">
          <div className="max-w-4xl mx-auto text-center space-y-4 sm:space-y-6">
            <span className="inline-block px-3 py-1 bg-[#124b47] border border-[#1b5e59] text-emerald-300 text-xs font-bold rounded-full">
              Wujudkan Kota Depok Bersih & Nyaman
            </span>

            <h2 className="text-xl sm:text-3xl md:text-4xl font-extrabold tracking-tight leading-tight">
              Tinggalkan Cara Lama, Nikmati Kepastian Jadwal Angkut Sampah.
            </h2>

            <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto leading-relaxed">
              Bergabunglah bersama ribuan warga dan pemilik usaha di Depok. Daftarkan rumah Anda hari ini untuk jadwal jemput rutin tanpa khawatir penumpukan sampah.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-3 pt-2">
              <Link
                href="/daftar"
                className="w-full sm:w-auto px-6 sm:px-8 py-3 sm:py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl font-bold text-xs sm:text-sm transition-all shadow-sm active:scale-95 flex items-center justify-center gap-2"
              >
                <span>Daftar Langganan Sekarang</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="https://wa.me/6281400782617"
                target="_blank"
                rel="noreferrer"
                className="w-full sm:w-auto px-6 sm:px-8 py-3 sm:py-3.5 bg-[#124b47] hover:bg-[#185d58] text-white border border-[#1b5e59] rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2"
              >
                <PhoneCall className="w-4 h-4 text-emerald-300" />
                <span>Hubungi Call Center WA</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* ── 13. Comprehensive Municipal Footer ── */}
      <PublicFooter
        brandName={brandName}
        city={brandCity}
        logoUrl={brandLogo}
        whatsappDigits={whatsappDigits}
        alamatKantor={brandAddress}
        email={brandEmail}
      />

      {/* ── Mobile-First Fixed Bottom Navigation Bar (md:hidden) ── */}
      <MobileBottomNav />

      {/* Floating WA Button (Khusus Landing Page) */}
      <FloatingWhatsApp phoneNumber={whatsappDigits} brandName={brandName} />
    </div>
  );
}
