"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  X,
  ExternalLink,
  Star,
  ShoppingBag,
  ShieldCheck,
  ArrowUpDown,
  Info,
} from "lucide-react";
import {
  AFFILIATE_CATEGORIES,
  type PublicAffiliateProductDTO,
} from "@/lib/marketplace/catalog";

interface MarketplaceCatalogClientProps {
  initialProducts: PublicAffiliateProductDTO[];
  categoryCounts: Record<string, number>;
  totalActive: number;
  brandName: string;
}

type SortOption = "featured" | "price_asc" | "price_desc" | "popular";

export default function MarketplaceCatalogClient({
  initialProducts,
  categoryCounts,
  totalActive,
  brandName,
}: MarketplaceCatalogClientProps) {
  const [activeCategory, setActiveCategory] = useState<string>("semua");
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedQuery, setDebouncedQuery] = useState<string>("");
  const [sortBy, setSortBy] = useState<SortOption>("featured");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const filteredProducts = useMemo(() => {
    let list = [...initialProducts];

    if (activeCategory !== "semua") {
      list = list.filter((p) => p.category === activeCategory);
    }

    if (debouncedQuery) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(debouncedQuery) ||
          (p.description || "").toLowerCase().includes(debouncedQuery) ||
          (p.kodeBarang || "").toLowerCase().includes(debouncedQuery)
      );
    }

    if (sortBy === "price_asc") {
      list.sort((a, b) => a.price - b.price);
    } else if (sortBy === "price_desc") {
      list.sort((a, b) => b.price - a.price);
    } else if (sortBy === "popular") {
      list.sort(
        (a, b) =>
          (b.salesCount || 0) - (a.salesCount || 0) ||
          (b.rating || 0) - (a.rating || 0)
      );
    } else {
      list.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.sortOrder - b.sortOrder);
    }

    return list;
  }, [initialProducts, activeCategory, debouncedQuery, sortBy]);

  return (
    <div className="space-y-6 sm:space-y-8 pb-12">
      {/* Hero Header: Harmonized Brand + Shopee Affiliate */}
      <section className="bg-gradient-to-br from-[#0a524e] via-[#0d7a75] to-slate-900 text-white py-8 px-5 sm:py-11 sm:px-10 rounded-3xl shadow-md border border-white/10">
        <div className="max-w-3xl mx-auto text-center space-y-3.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-emerald-100 text-[11px] font-bold border border-white/20">
            <ShoppingBag className="w-3.5 h-3.5 text-amber-300" />
            <span>Rekomendasi Alat Kebersihan • {brandName}</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
            Katalog Perlengkapan Pilah Sampah & Kebersihan
          </h1>

          <p className="text-emerald-100/90 text-xs sm:text-sm max-w-2xl mx-auto leading-relaxed">
            Pilihan tong sampah, kantong biodegradable, dan alat kebersihan rumah tangga yang sesuai standar pengangkutan {brandName}. Klik produk untuk langsung cek stok & beli resmi di Shopee.
          </p>

          {/* Search Input with Debounce + Clear */}
          <div className="pt-2 max-w-lg mx-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 mt-1 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari tong sampah, kantong, komposter, kode barang..."
              aria-label="Cari produk affiliate Shopee"
              className="w-full pl-11 pr-10 py-3 rounded-2xl bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-xs sm:text-sm placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedQuery("");
                }}
                aria-label="Hapus pencarian"
                className="absolute right-3 top-1/2 -translate-y-1/2 mt-1 p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Filter Pills & Sort Controls */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveCategory("semua")}
            className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all border min-h-[38px] ${
              activeCategory === "semua"
                ? "bg-emerald-700 text-white border-emerald-700 shadow-sm"
                : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:border-slate-300"
            }`}
          >
            Semua ({totalActive})
          </button>

          {AFFILIATE_CATEGORIES.map((cat) => {
            const count = categoryCounts[cat.slug] || 0;
            if (count === 0) return null;
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setActiveCategory(cat.slug)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all border min-h-[38px] ${
                  activeCategory === cat.slug
                    ? "bg-emerald-700 text-white border-emerald-700 shadow-sm"
                    : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:border-slate-300"
                }`}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <span>
            Menampilkan <strong className="text-slate-900 dark:text-zinc-100">{filteredProducts.length}</strong> produk
          </span>

          <label className="inline-flex items-center gap-1.5">
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span className="sr-only">Urutkan produk</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="featured">Urutkan: Rekomendasi</option>
              <option value="price_asc">Harga Terendah</option>
              <option value="price_desc">Harga Tertinggi</option>
              <option value="popular">Terlaris di Shopee</option>
            </select>
          </label>
        </div>
      </div>

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <div className="py-14 px-6 text-center bg-white dark:bg-zinc-900 rounded-3xl border border-slate-200 dark:border-zinc-800 shadow-sm space-y-3">
          <ShoppingBag className="w-11 h-11 mx-auto text-slate-300 dark:text-zinc-600" />
          <div className="space-y-1">
            <p className="font-extrabold text-slate-900 dark:text-zinc-100 text-sm">
              Belum ada produk yang cocok
            </p>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Coba hapus kata kunci pencarian atau pilih kategori lain.
            </p>
          </div>
          {(activeCategory !== "semua" || searchInput) && (
            <button
              type="button"
              onClick={() => {
                setActiveCategory("semua");
                setSearchInput("");
                setDebouncedQuery("");
              }}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition-colors"
            >
              Reset Filter
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
          {filteredProducts.map((product) => (
            <article
              key={product.id}
              className="group bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-3xl overflow-hidden flex flex-col justify-between shadow-sm hover:border-emerald-500/60 hover:shadow-lg transition-all duration-200 h-full"
            >
              <div className="flex flex-col flex-1">
                {/* Clean Image Thumbnail (max 1 badge on top-left) */}
                <Link
                  href={`/marketplace/${product.slug}`}
                  className="relative aspect-[16/10] w-full bg-slate-100 dark:bg-zinc-800 overflow-hidden shrink-0 block"
                >
                  <img
                    src={product.imageUrl || "/images/upsheru-product-fallback.svg"}
                    alt={product.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/images/upsheru-product-fallback.svg";
                    }}
                  />
                  {product.badge && (
                    <span className="absolute top-3 left-3 text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-700/95 text-white shadow-sm">
                      {product.badge}
                    </span>
                  )}
                </Link>

                {/* Metadata & Title */}
                <div className="p-4 sm:p-5 space-y-2.5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                      {product.categoryLabel}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {product.rating ? (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-slate-700 dark:text-zinc-200">
                          <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                          {product.rating.toFixed(1)}
                        </span>
                      ) : null}
                      {product.kodeBarang && (
                        <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-[10px]">
                          {product.kodeBarang}
                        </span>
                      )}
                    </div>
                  </div>

                  <Link href={`/marketplace/${product.slug}`}>
                    <h2 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-zinc-100 line-clamp-2 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors leading-snug">
                      {product.title}
                    </h2>
                  </Link>

                  {product.description && (
                    <p className="text-xs text-slate-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                      {product.description}
                    </p>
                  )}

                  <div className="pt-3 mt-auto border-t border-slate-100 dark:border-zinc-800 flex items-baseline justify-between gap-2">
                    <div>
                      <span className="text-[11px] text-slate-400 block">Harga referensi Shopee</span>
                      <span className="text-lg font-black text-[#ee4d2d]">
                        {product.price > 0
                          ? `Rp ${product.price.toLocaleString("id-ID")}`
                          : "Cek Harga di Shopee"}
                      </span>
                    </div>
                    {product.salesCount ? (
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium">
                        {product.salesCount.toLocaleString("id-ID")}+ terjual
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Honest Dual Action Footer */}
              <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-0 grid grid-cols-2 gap-2.5">
                <Link
                  href={`/marketplace/${product.slug}`}
                  className="py-2.5 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-bold text-xs flex items-center justify-center transition-colors min-h-[44px]"
                >
                  Lihat Detail
                </Link>

                <a
                  href={`/api/marketplace/click?id=${product.id}`}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className="py-2.5 px-3 rounded-xl font-bold bg-[#ee4d2d] hover:bg-[#d73211] text-white text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all min-h-[44px]"
                >
                  <span>Beli di Shopee</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Affiliate Disclosure & Trust Footer */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 dark:text-zinc-400">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-slate-800 dark:text-zinc-200">Transparansi Affiliate:</strong> Sebagian tautan merupakan tautan resmi Shopee Affiliate. Transaksi dan pengiriman ditangani sepenuhnya oleh Shopee Indonesia tanpa tambahan biaya untuk warga; komisi membantu program edukasi kebersihan {brandName}.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold shrink-0">
          <ShieldCheck className="w-4 h-4" />
          <span>Checkout Resmi Shopee</span>
        </div>
      </section>
    </div>
  );
}
