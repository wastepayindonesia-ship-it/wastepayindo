"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import {
  ShoppingBag,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  Truck,
  Sparkles,
  ChevronRight,
  AlertCircle,
  ExternalLink,
  Star,
  MessageCircle,
  Layers,
  HeartHandshake,
  Check,
} from "lucide-react";

interface MarketplaceProduct {
  id: number;
  kodeBarang?: string;
  nama: string;
  slug: string;
  kategori: string;
  harga: number;
  stok: number;
  satuan: string;
  beratGram: number;
  deskripsi: string;
  foto: string | null;
  aktif: boolean;
  shopeeUrl?: string;
  rating?: number;
  terjual?: string;
  badge?: string;
  isShopeeAffiliate?: boolean;
}

export default function ProdukDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);

  const [product, setProduct] = useState<MarketplaceProduct | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<MarketplaceProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Load Product & Related
  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const res = await fetch(`/api/marketplace/produk/${slug}`);
        const json = await res.json();

        if (json.ok && json.data) {
          setProduct(json.data);

          // Load other products for recommendations
          const resAll = await fetch(`/api/marketplace/produk`);
          const jsonAll = await resAll.json();
          if (jsonAll.ok && Array.isArray(jsonAll.data)) {
            setRelatedProducts(
              jsonAll.data.filter((p: MarketplaceProduct) => p.slug !== slug).slice(0, 3)
            );
          }
        } else {
          setNotFound(true);
        }
      } catch (err) {
        console.error("Gagal load detail produk:", err);
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    }

    if (slug) {
      loadData();
    }
  }, [slug]);

  if (loading) {
    return (
      <div className="py-24 text-center">
        <div className="w-10 h-10 border-4 border-[#ee4d2d] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs font-bold text-slate-500">Memuat rekomendasi produk resmi...</p>
      </div>
    );
  }

  if (notFound || !product) {
    return (
      <div className="max-w-lg mx-auto py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 flex items-center justify-center mx-auto">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-slate-900 dark:text-white">Rekomendasi Tidak Ditemukan</h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Produk yang Anda cari mungkin sedang diperbarui atau tautan telah berpindah.
        </p>
        <Link
          href="/marketplace"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#ee4d2d] text-white rounded-xl text-xs font-bold shadow-md hover:bg-[#d73211] transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Katalog Rekomendasi</span>
        </Link>
      </div>
    );
  }

  const targetUrl = product.shopeeUrl || `https://shopee.co.id/search?keyword=${encodeURIComponent(product.nama)}`;

  const waContactUrl = `https://wa.me/6281400782617?text=${encodeURIComponent(
    `Halo Admin UPS HERU, saya ingin bertanya tentang rekomendasi "${product.nama}" untuk kebutuhan pemilahan sampah di lingkungan rumah saya. Apakah spesifikasi ini cocok untuk jadwal angkut di Depok?`
  )}`;

  return (
    <div className="space-y-6 pb-12">
      {/* Breadcrumb Navigation */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl py-3 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
          <Link href="/" className="hover:text-[#ee4d2d]">
            Beranda
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <Link href="/marketplace" className="hover:text-[#ee4d2d]">
            Katalog Rekomendasi
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="font-bold text-slate-800 dark:text-zinc-200 truncate max-w-xs sm:max-w-md">
            {product.nama}
          </span>
        </div>
      </div>

      {/* Main Product Container */}
      <div className="max-w-6xl mx-auto space-y-12">
        <div className="grid md:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left Column: Image, Info & Specs (7 cols) */}
          <div className="md:col-span-7 space-y-6">
            {/* Visual Box */}
            <div className="relative aspect-4/3 sm:aspect-16/10 w-full rounded-3xl overflow-hidden bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-800 shadow-sm">
              <img
                src={product.foto || "/images/upsheru-product-fallback.svg"}
                alt={product.nama}
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = "/images/upsheru-product-fallback.svg";
                }}
              />

              {/* Badges */}
              <div className="absolute top-4 left-4 flex flex-wrap gap-2">
                <span className="px-3 py-1 bg-[#ee4d2d] text-white rounded-full text-xs font-black shadow-sm uppercase tracking-wider">
                  {product.badge || "Pilihan Shopee"}
                </span>
                {product.kodeBarang && (
                  <span className="px-3 py-1 bg-black/80 text-white font-mono font-bold rounded-full text-xs shadow-sm">
                    {product.kodeBarang}
                  </span>
                )}
                <span className="px-3 py-1 bg-black/70 text-white backdrop-blur-md rounded-full text-xs font-bold flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                  <span>Rating {product.rating || 4.9}</span>
                </span>
              </div>

              <div className="absolute bottom-4 right-4">
                <span className="px-3 py-1 bg-black/70 text-white backdrop-blur-md rounded-full text-xs font-bold">
                  {product.terjual || "Produk Terlaris"}
                </span>
              </div>
            </div>

            {/* Title & Price Header */}
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold border border-emerald-200 dark:border-emerald-800">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Kurasi Resmi UPS HERU TPS 3R</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight leading-snug">
                {product.nama}
              </h1>
              <div className="flex items-baseline gap-2 pt-1">
                <span className="text-xs text-slate-400 font-semibold">Estimasi Harga:</span>
                <span className="text-3xl font-black text-[#ee4d2d]">
                  Rp {product.harga.toLocaleString("id-ID")}
                </span>
                <span className="text-xs font-bold text-slate-500">/{product.satuan}</span>
              </div>
            </div>

            {/* Description & Review */}
            <div className="bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-3xl p-6 shadow-sm space-y-4">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#ee4d2d]" />
                <span>Review & Keunggulan Produk</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                {product.deskripsi}
              </p>

              {/* Highlights */}
              <div className="pt-4 border-t border-slate-100 dark:border-zinc-800 grid sm:grid-cols-2 gap-3 text-xs text-slate-700 dark:text-zinc-300">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Sangat cocok untuk standar pemilahan sampah warga Depok</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Bahan kuat, kedap bau, dan tahan paparan panas & hujan</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Toko terpercaya dengan rating tinggi di Shopee Indonesia</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Mendukung metode pembayaran COD & Gratis Ongkir Ekstra</span>
                </div>
              </div>
            </div>

            {/* Technical Specifications */}
            <div className="bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-3xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Spesifikasi & Informasi Tambahan
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/60">
                  <span className="text-[10px] text-orange-700 dark:text-orange-400 block uppercase font-bold">Kode Barang</span>
                  <span className="font-mono font-black text-[#ee4d2d] text-sm">
                    {product.kodeBarang || "-"}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/60">
                  <span className="text-[10px] text-slate-400 block uppercase font-bold">Kategori</span>
                  <span className="font-bold text-slate-800 dark:text-zinc-200 capitalize">
                    {product.kategori.replace(/_/g, " ")}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/60">
                  <span className="text-[10px] text-slate-400 block uppercase font-bold">Satuan</span>
                  <span className="font-bold text-slate-800 dark:text-zinc-200 capitalize">
                    {product.satuan}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/60">
                  <span className="text-[10px] text-slate-400 block uppercase font-bold">Estimasi Berat</span>
                  <span className="font-bold text-slate-800 dark:text-zinc-200">
                    {product.beratGram >= 1000
                      ? `${product.beratGram / 1000} Kg`
                      : `${product.beratGram} Gram`}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/60">
                  <span className="text-[10px] text-slate-400 block uppercase font-bold">Status Penjualan</span>
                  <span className="font-bold text-[#ee4d2d]">
                    Aktif di Shopee
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Sticky Shopee Buy Box (5 cols) */}
          <div className="md:col-span-5 sticky top-20 space-y-5">
            <div className="bg-white dark:bg-zinc-900 border-2 border-[#ee4d2d] rounded-3xl p-6 shadow-xl space-y-5">
              {/* Header Shopee Box */}
              <div className="space-y-1 pb-4 border-b border-slate-100 dark:border-zinc-800">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#ee4d2d] uppercase tracking-wider">
                  <ShoppingBag className="w-4 h-4" />
                  <span>Shopee Affiliate Official Partner</span>
                </div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  Beli Langsung di Shopee
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Dapatkan harga promo terbaik, voucher gratis ongkir, diskon toko, dan garansi resmi Shopee.
                </p>
              </div>

              {/* Price Callout */}
              <div className="p-4 rounded-2xl bg-orange-50/80 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/60 flex items-center justify-between">
                <div>
                  <span className="text-xs text-slate-500 dark:text-zinc-400 block">Mulai dari</span>
                  <span className="text-2xl font-black text-[#ee4d2d]">
                    Rp {product.harga.toLocaleString("id-ID")}
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#ee4d2d] text-white text-xs font-bold">
                  Bebas Ongkir
                </span>
              </div>

              {/* Shopee Buyer Advantages */}
              <div className="space-y-2.5 text-xs text-slate-700 dark:text-zinc-300">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </div>
                  <span>Voucher Gratis Ongkir Ekstra se-Indonesia</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </div>
                  <span>Bayar Fleksibel: COD, ShopeePay, SPayLater, Transfer Bank</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </div>
                  <span>Garansi Shopee: 100% Produk Original & Bebas Retur</span>
                </div>
              </div>

              {/* Big CTA Button */}
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="w-full py-4 rounded-2xl font-black bg-[#ee4d2d] hover:bg-[#d73211] text-white text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg shadow-[#ee4d2d]/30 active:scale-95 transition-all"
              >
                <span>Beli Sekarang di Shopee</span>
                <ExternalLink className="w-4 h-4" />
              </a>

              {/* Help & Consultation via WhatsApp */}
              <div className="pt-2 border-t border-slate-100 dark:border-zinc-800">
                <a
                  href={waContactUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  <span>Tanya Tim UPS HERU via WhatsApp</span>
                </a>
              </div>
            </div>

            {/* Affiliate Mission Callout */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 text-[11px] text-slate-500 dark:text-zinc-400 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-zinc-300">
                <HeartHandshake className="w-4 h-4 text-[#ee4d2d]" />
                <span>Dukung Pengelolaan Sampah Depok</span>
              </div>
              <p>
                Setiap pembelian melalui tautan resmi ini memberikan komisi afiliasi untuk operasional edukasi pemilahan sampah TPS 3R Kalibaru tanpa ada biaya tambahan bagi pembeli.
              </p>
            </div>
          </div>
        </div>

        {/* Related Products Section */}
        {relatedProducts.length > 0 && (
          <div className="pt-10 border-t border-slate-200 dark:border-zinc-800 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white">
                  Rekomendasi Alat Kebersihan Lainnya
                </h3>
                <p className="text-xs text-slate-500">
                  Lengkapi peralatan rumah tangga Anda untuk pemilahan sampah yang lebih rapi.
                </p>
              </div>
              <Link
                href="/marketplace"
                className="text-xs font-bold text-[#ee4d2d] hover:underline flex items-center gap-1"
              >
                <span>Lihat Semua Katalog</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              {relatedProducts.map((rel) => {
                const relUrl = rel.shopeeUrl || `https://shopee.co.id/search?keyword=${encodeURIComponent(rel.nama)}`;
                return (
                  <div
                    key={rel.id}
                    className="group bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-4 shadow-sm hover:border-[#ee4d2d] transition-all flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-2">
                      <div className="w-full h-40 rounded-2xl overflow-hidden bg-slate-100 dark:bg-zinc-800 relative">
                        <img
                          src={rel.foto || "/images/upsheru-product-fallback.svg"}
                          alt={rel.nama}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = "/images/upsheru-product-fallback.svg";
                          }}
                        />
                        <span className="absolute top-2.5 left-2.5 text-[10px] font-bold bg-[#ee4d2d] text-white px-2 py-0.5 rounded-full">
                          {rel.badge || "Pilihan Shopee"}
                        </span>
                      </div>
                      <Link href={`/marketplace/${rel.slug}`}>
                        <h4 className="font-extrabold text-sm text-slate-900 dark:text-white line-clamp-2 group-hover:text-[#ee4d2d] transition-colors leading-snug">
                          {rel.nama}
                        </h4>
                      </Link>
                      <p className="text-sm font-black text-[#ee4d2d]">
                        Rp {rel.harga.toLocaleString("id-ID")}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 grid grid-cols-2 gap-2">
                      <Link
                        href={`/marketplace/${rel.slug}`}
                        className="py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 font-bold text-xs flex items-center justify-center hover:bg-slate-50 dark:hover:bg-zinc-800"
                      >
                        Detail
                      </Link>
                      <a
                        href={relUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="py-2 rounded-xl bg-[#ee4d2d] text-white font-bold text-xs flex items-center justify-center gap-1 shadow-xs hover:bg-[#d73211]"
                      >
                        <span>Shopee</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
