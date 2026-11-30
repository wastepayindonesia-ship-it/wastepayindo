"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ShoppingBag,
  Search,
  ArrowRight,
  ShieldCheck,
  Truck,
  Sparkles,
  ExternalLink,
  Star,
  CheckCircle2,
  HeartHandshake,
  Trash2,
  Layers,
  Recycle,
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

const KATEGORI_OPTIONS = [
  { id: "semua", label: "Semua Rekomendasi" },
  { id: "tempat_sampah", label: "Tong & Tempat Sampah" },
  { id: "kantong_sampah", label: "Plastik & Kantong Sampah" },
  { id: "komposter_biopori", label: "Komposter & Bor Biopori" },
  { id: "cairan_anti_bau", label: "Bio-Aktivator & Anti Bau" },
  { id: "safety_alat", label: "Sarung Tangan & Safety" },
];

export default function MarketplacePage() {
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeKategori, setActiveKategori] = useState("semua");
  const [searchQuery, setSearchQuery] = useState("");

  // Fetch Products
  useEffect(() => {
    async function fetchProducts() {
      try {
        setLoading(true);
        const queryParams = new URLSearchParams();
        if (activeKategori !== "semua") queryParams.set("kategori", activeKategori);
        if (searchQuery.trim()) queryParams.set("search", searchQuery.trim());

        const res = await fetch(`/api/marketplace/produk?${queryParams.toString()}`);
        const json = await res.json();
        if (json.ok && Array.isArray(json.data)) {
          setProducts(json.data);
        }
      } catch (err) {
        console.error("Gagal load produk affiliate:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchProducts();
  }, [activeKategori, searchQuery]);

  return (
    <div className="space-y-8 pb-12">
      {/* Hero Header: Curated Shopee Affiliate Catalog */}
      <section className="bg-gradient-to-br from-[#0a524e] via-[#0d7a75] to-slate-900 text-white py-12 px-6 sm:px-10 relative overflow-hidden rounded-3xl shadow-md border border-white/10">
        <div className="max-w-4xl mx-auto text-center relative z-10 space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/15 backdrop-blur-md text-amber-300 text-xs font-bold border border-white/20">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>Rekomendasi Resmi UPS HERU x Shopee Affiliate</span>
          </div>

          <h1 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight text-white leading-tight">
            Katalog Alat Kebersihan & Pilah Sampah Rumah Tangga
          </h1>

          <p className="text-emerald-100 text-xs sm:text-sm max-w-2xl mx-auto leading-relaxed">
            Kurasi peralatan kebersihan dan pemilahan sampah terbaik pilihan tim UPS HERU. Beli langsung di Shopee dengan jaminan produk asli, diskon gratis ongkir, dan bayar di tempat (COD).
          </p>

          <div className="pt-2 flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-xs font-semibold text-emerald-200">
            <span className="flex items-center gap-1.5 bg-black/20 px-3 py-1 rounded-full border border-white/10">
              <Truck className="w-3.5 h-3.5 text-amber-300" /> Bebas Ongkir Ekstra Shopee
            </span>
            <span className="flex items-center gap-1.5 bg-black/20 px-3 py-1 rounded-full border border-white/10">
              <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300" /> Kurasi Rating 4.8+ & Terlaris
            </span>
            <span className="flex items-center gap-1.5 bg-black/20 px-3 py-1 rounded-full border border-white/10">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-300" /> Garansi Pembelian Shopee & COD
            </span>
          </div>

          {/* Search Bar */}
          <div className="mt-6 max-w-lg mx-auto relative pt-2">
            <Search className="w-4 h-4 absolute left-4 top-5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari tong sampah pedal, kantong biodegradable, biopori, EM4..."
              className="w-full pl-11 pr-4 py-3 rounded-full bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100 text-xs sm:text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-xl"
            />
          </div>
        </div>
      </section>

      {/* Main Catalog Section */}
      <div className="max-w-6xl mx-auto w-full px-2 sm:px-4">
        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-6 no-scrollbar">
          {KATEGORI_OPTIONS.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveKategori(cat.id)}
              className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all border ${
                activeKategori === cat.id
                  ? "bg-[#ee4d2d] text-white border-[#ee4d2d] shadow-sm shadow-[#ee4d2d]/25"
                  : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {[...Array(6)].map((_, i) => (
              <div
                key={i}
                className="bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-3xl overflow-hidden flex flex-col justify-between animate-pulse"
              >
                <div className="aspect-[16/10] bg-slate-200 dark:bg-zinc-800 w-full" />
                <div className="p-5 space-y-3 flex-1">
                  <div className="h-4 bg-slate-200 dark:bg-zinc-800 rounded-md w-3/4" />
                  <div className="h-3 bg-slate-200 dark:bg-zinc-800 rounded-md w-full" />
                  <div className="h-3 bg-slate-200 dark:bg-zinc-800 rounded-md w-2/3" />
                  <div className="h-5 bg-slate-200 dark:bg-zinc-800 rounded-md w-1/3 pt-2" />
                </div>
                <div className="p-5 pt-0 grid grid-cols-2 gap-2">
                  <div className="h-10 bg-slate-200 dark:bg-zinc-800 rounded-xl" />
                  <div className="h-10 bg-slate-200 dark:bg-zinc-800 rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="py-16 text-center bg-white dark:bg-zinc-900 rounded-3xl border border-slate-200 dark:border-zinc-800 p-8 shadow-sm">
            <ShoppingBag className="w-12 h-12 mx-auto text-slate-300 dark:text-zinc-600 mb-2" />
            <p className="font-extrabold text-slate-800 dark:text-zinc-200 text-sm">Tidak ada produk ditemukan</p>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
              Coba ganti kata kunci pencarian atau pilih kategori lain.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {products.map((product) => {
              const targetUrl = product.shopeeUrl || `https://shopee.co.id/search?keyword=${encodeURIComponent(product.nama)}`;
              return (
                <div
                  key={product.id}
                  className="group bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-3xl overflow-hidden flex flex-col justify-between shadow-sm hover:border-[#ee4d2d] hover:shadow-xl transition-all duration-300 h-full"
                >
                  <div className="flex flex-col flex-1">
                    {/* Gambar, Kategori & Badge Shopee */}
                    <div className="relative aspect-[16/10] w-full bg-slate-100 dark:bg-zinc-800 overflow-hidden shrink-0">
                      <img
                        src={product.foto || "/images/upsheru-product-fallback.svg"}
                        alt={product.nama}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = "/images/upsheru-product-fallback.svg";
                        }}
                      />
                      {/* Badge Top Left */}
                      <span className="absolute top-2.5 left-2.5 text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#ee4d2d] text-white shadow-sm z-10">
                        {product.badge || "Pilihan Shopee"}
                      </span>

                      {/* Kode Barang Top Right */}
                      {product.kodeBarang && (
                        <span className="absolute top-2.5 right-2.5 text-[10px] font-mono font-black px-2 py-0.5 rounded-md bg-black/75 text-white backdrop-blur-sm z-10">
                          {product.kodeBarang}
                        </span>
                      )}

                      {/* Terjual / Rating Bottom */}
                      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-semibold text-white pointer-events-none">
                        <span className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-sm flex items-center gap-1">
                          <Star className="w-3 h-3 text-amber-300 fill-amber-300" />
                          <span>{product.rating || 4.9}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-sm">
                          {product.terjual || "Terlaris"}
                        </span>
                      </div>
                    </div>

                    {/* Informasi Produk */}
                    <div className="p-5 space-y-2.5 flex-1 flex flex-col">
                      <Link href={`/marketplace/${product.slug}`}>
                        <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-zinc-100 line-clamp-2 group-hover:text-[#ee4d2d] transition-colors leading-snug">
                          {product.nama}
                        </h3>
                      </Link>

                      <p className="text-xs text-slate-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                        {product.deskripsi}
                      </p>

                      <div className="pt-3 mt-auto flex items-baseline justify-between border-t border-slate-100 dark:border-zinc-800">
                        <div>
                          <span className="text-xs text-slate-400 block font-medium">Estimasi Harga</span>
                          <span className="text-lg font-black text-[#ee4d2d]">
                            Rp {product.harga.toLocaleString("id-ID")}
                          </span>
                        </div>
                        <span className="text-[11px] font-bold px-2 py-1 rounded-md bg-orange-50 dark:bg-orange-950/40 text-[#ee4d2d] border border-orange-200 dark:border-orange-900/60">
                          Bebas Ongkir
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Tombol Aksi: Detail & Beli di Shopee */}
                  <div className="p-5 pt-0 mt-auto grid grid-cols-2 gap-2.5">
                    <Link
                      href={`/marketplace/${product.slug}`}
                      className="py-2.5 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 hover:border-slate-300 dark:hover:border-zinc-600 text-slate-700 dark:text-zinc-300 font-bold text-xs flex items-center justify-center transition-colors min-h-[44px]"
                    >
                      Lihat Review
                    </Link>

                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="py-2.5 px-3 rounded-xl font-bold bg-[#ee4d2d] hover:bg-[#d73211] text-white text-xs flex items-center justify-center gap-1.5 shadow-md shadow-[#ee4d2d]/25 active:scale-95 transition-all min-h-[44px]"
                    >
                      <span>Beli di Shopee</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Why Buy via UPS HERU Affiliate Recommendations */}
        <section className="mt-16 bg-gradient-to-r from-emerald-50 via-teal-50 to-orange-50 dark:from-zinc-900 dark:via-zinc-900 dark:to-zinc-900 border border-emerald-100 dark:border-zinc-800 rounded-3xl p-6 sm:p-10 shadow-sm">
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="text-center space-y-2">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-zinc-100">
                Kenapa Membeli Lewat Rekomendasi UPS HERU?
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
                Kolaborasi kurasi perlengkapan rumah tangga untuk menciptakan lingkungan permukiman yang bersih, rapi, dan bebas bau.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              <div className="bg-white dark:bg-zinc-800/80 p-5 rounded-2xl border border-slate-100 dark:border-zinc-700 space-y-2 shadow-xs">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-zinc-100">Teruji di Lapangan</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                  Semua spesifikasi tempat sampah, bor biopori, dan kantong sampah telah dievaluasi kecocokannya dengan ritme pengangkutan petugas UPS HERU.
                </p>
              </div>

              <div className="bg-white dark:bg-zinc-800/80 p-5 rounded-2xl border border-slate-100 dark:border-zinc-700 space-y-2 shadow-xs">
                <div className="w-9 h-9 rounded-xl bg-orange-100 dark:bg-orange-950/60 text-[#ee4d2d] flex items-center justify-center">
                  <HeartHandshake className="w-5 h-5" />
                </div>
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-zinc-100">Dukung Gerakan Pilah Sampah</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                  Komisi Shopee Affiliate dari setiap transaksi membantu keberlanjutan program edukasi lingkungan & fasilitas TPS 3R tanpa ada kenaikan harga bagi warga.
                </p>
              </div>

              <div className="bg-white dark:bg-zinc-800/80 p-5 rounded-2xl border border-slate-100 dark:border-zinc-700 space-y-2 shadow-xs">
                <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-zinc-100">100% Aman & Terpercaya</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                  Semua transaksi, garansi retur, dan pengiriman ditangani langsung oleh ekosistem resmi Shopee Indonesia dengan metode pembayaran lengkap (COD/ShopeePay).
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
