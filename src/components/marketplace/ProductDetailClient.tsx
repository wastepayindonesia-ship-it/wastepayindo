"use client";

import Link from "next/link";
import {
  ChevronRight,
  ExternalLink,
  MessageCircle,
  ShieldCheck,
  Star,
  Check,
  Info,
  Store,
} from "lucide-react";
import type { PublicAffiliateProductDTO } from "@/lib/marketplace/shared";

interface ProductDetailClientProps {
  product: PublicAffiliateProductDTO;
  relatedProducts: PublicAffiliateProductDTO[];
  brandName: string;
  whatsappDigits: string;
}

export default function ProductDetailClient({
  product,
  relatedProducts,
  brandName,
  whatsappDigits,
}: ProductDetailClientProps) {
  const clickHref = `/api/marketplace/click?id=${product.id}`;
  const waContactUrl = `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
    `Halo Admin ${brandName}, saya ingin bertanya tentang rekomendasi "${product.title}" (${product.kodeBarang || "Shopee Affiliate"}) untuk kebutuhan di rumah.`
  )}`;

  const formattedPrice =
    product.price > 0
      ? product.priceMax && product.priceMax > product.price
        ? `Rp ${product.price.toLocaleString("id-ID")} – Rp ${product.priceMax.toLocaleString("id-ID")}`
        : `Rp ${product.price.toLocaleString("id-ID")}`
      : "Cek Harga di Shopee";

  return (
    <div className="space-y-8 pb-24 md:pb-12">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl py-2.5 px-4 text-xs text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap"
      >
        <Link href="/" className="hover:text-emerald-700 dark:hover:text-emerald-400">
          Beranda
        </Link>
        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        <Link href="/marketplace" className="hover:text-emerald-700 dark:hover:text-emerald-400">
          Katalog Shopee
        </Link>
        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        <span className="font-bold text-slate-800 dark:text-zinc-200 truncate">
          {product.title}
        </span>
      </nav>

      {/* Main 2-column Layout */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        {/* Left: Product Image + Info + Description (7 cols) */}
        <div className="md:col-span-7 space-y-5">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
            <div className="relative aspect-[16/10] w-full bg-slate-100 dark:bg-zinc-800">
              <img
                src={product.imageUrl || "/images/upsheru-product-fallback.svg"}
                alt={product.title}
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = "/images/upsheru-product-fallback.svg";
                }}
              />
              {product.badge && (
                <span className="absolute top-3.5 left-3.5 text-xs font-bold px-3 py-1 rounded-full bg-emerald-700 text-white shadow-sm">
                  {product.badge}
                </span>
              )}
            </div>
          </div>

          {/* Mobile-First Summary & Above-the-Fold Price/CTA */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold">
                {product.categoryLabel}
              </span>
              {product.kodeBarang && (
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 font-mono font-bold text-slate-700 dark:text-zinc-300">
                  {product.kodeBarang}
                </span>
              )}
              {product.rating ? (
                <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-zinc-200">
                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                  {product.rating.toFixed(1)}
                </span>
              ) : null}
              {product.salesCount ? (
                <span className="text-slate-500 dark:text-zinc-400">
                  • {product.salesCount.toLocaleString("id-ID")}+ terjual
                </span>
              ) : null}
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white leading-snug">
              {product.title}
            </h1>

            {product.shopName && (
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                <Store className="w-3.5 h-3.5" />
                <span>Toko Shopee: <strong className="text-slate-700 dark:text-zinc-200">{product.shopName}</strong></span>
              </div>
            )}

            {/* Mobile Quick Price & CTA (visible directly on mobile before scrolling to specs) */}
            <div className="md:hidden p-4 rounded-2xl bg-orange-50/80 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/60 space-y-3">
              <div>
                <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">Harga referensi Shopee</span>
                <span className="text-xl font-black text-[#ee4d2d]">{formattedPrice}</span>
              </div>
              <a
                href={clickHref}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="w-full py-3.5 rounded-xl font-black bg-[#ee4d2d] hover:bg-[#d73211] text-white text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all"
              >
                <span>Beli Sekarang di Shopee</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>

            {product.description && (
              <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-2">
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Tentang Rekomendasi Ini
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                  {product.description}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right: Sticky Buy Box on Desktop (5 cols) */}
        <aside className="md:col-span-5 md:sticky md:top-20 space-y-4">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 shadow-md space-y-5">
            <div>
              <span className="text-xs text-slate-500 dark:text-zinc-400 block">
                Harga referensi Shopee
              </span>
              <span className="text-2xl font-black text-[#ee4d2d]">{formattedPrice}</span>
            </div>

            <div className="space-y-2.5 text-xs text-slate-700 dark:text-zinc-300">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3" />
                </span>
                <span>Checkout aman langsung di aplikasi/web Shopee</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3" />
                </span>
                <span>Mendukung COD, ShopeePay, Transfer & QRIS</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3" />
                </span>
                <span>Garansi pengembalian & proteksi pembeli Shopee</span>
              </div>
            </div>

            <a
              href={clickHref}
              target="_blank"
              rel="noopener noreferrer sponsored"
              className="w-full py-3.5 rounded-2xl font-black bg-[#ee4d2d] hover:bg-[#d73211] text-white text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg shadow-[#ee4d2d]/20 active:scale-95 transition-all"
            >
              <span>Beli di Shopee</span>
              <ExternalLink className="w-4 h-4" />
            </a>

            <a
              href={waContactUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Tanya Kecocokan ke Admin {brandName}</span>
            </a>

            <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-start gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
              <Info className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Harga, ongkos kirim, dan stok akhir mengikuti halaman resmi penjual di Shopee Indonesia.
              </span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>Tautan terverifikasi Shopee Affiliate resmi {brandName}.</span>
          </div>
        </aside>
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="pt-6 border-t border-slate-200 dark:border-zinc-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-black text-slate-900 dark:text-white">
              Rekomendasi Lainnya
            </h2>
            <Link
              href="/marketplace"
              className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1"
            >
              <span>Lihat Semua</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {relatedProducts.map((rel) => (
              <div
                key={rel.id}
                className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3.5 flex flex-col justify-between gap-3"
              >
                <Link href={`/marketplace/${rel.slug}`} className="space-y-2 block">
                  <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-100 dark:bg-zinc-800">
                    <img
                      src={rel.imageUrl || "/images/upsheru-product-fallback.svg"}
                      alt={rel.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = "/images/upsheru-product-fallback.svg";
                      }}
                    />
                  </div>
                  <h3 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white line-clamp-2">
                    {rel.title}
                  </h3>
                  <p className="text-sm font-black text-[#ee4d2d]">
                    {rel.price > 0 ? `Rp ${rel.price.toLocaleString("id-ID")}` : "Cek Harga"}
                  </p>
                </Link>
                <a
                  href={`/api/marketplace/click?id=${rel.id}`}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className="py-2 rounded-xl bg-[#ee4d2d] text-white text-xs font-bold flex items-center justify-center gap-1 hover:bg-[#d73211]"
                >
                  <span>Beli di Shopee</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sticky Mobile Bottom CTA Bar above MobileBottomNav */}
      <div className="md:hidden fixed bottom-[60px] left-0 right-0 z-30 bg-white/95 dark:bg-zinc-950/95 backdrop-blur border-t border-slate-200 dark:border-zinc-800 px-4 py-2.5 flex items-center justify-between gap-3 shadow-lg">
        <div className="min-w-0">
          <span className="text-[10px] text-slate-500 block truncate">{product.title}</span>
          <span className="text-sm font-black text-[#ee4d2d]">{formattedPrice}</span>
        </div>
        <a
          href={clickHref}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="px-4 py-2.5 rounded-xl bg-[#ee4d2d] text-white text-xs font-black flex items-center gap-1.5 shrink-0 shadow-sm active:scale-95"
        >
          <span>Beli di Shopee</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}
