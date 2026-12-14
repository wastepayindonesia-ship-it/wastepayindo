import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import CoverageExplorer from "@/components/coverage/CoverageExplorer";
import { getBrandConfig } from "@/lib/brand";

export function generateMetadata(): Metadata {
  const brand = getBrandConfig();
  return {
    title: `Peta Wilayah Layanan & Jadwal Angkut — ${brand.name}`,
    description: `Cek jangkauan rute truk sampah ${brand.name} (${brand.city}). Pemetaan wilayah operasional dan jadwal angkut rutin.`,
    alternates: {
      canonical: "/coverage",
    },
    keywords: [
      "peta wilayah layanan sampah",
      "jadwal angkut sampah",
      "rute truk sampah",
      "retribusi sampah digital",
      brand.name.toLowerCase(),
    ],
    openGraph: {
      title: `Peta Wilayah Layanan & Jadwal Angkut — ${brand.name}`,
      description: `Cek jangkauan rute armada ${brand.name} secara interaktif.`,
      type: "website",
    },
  };
}

export default function CoveragePage() {
  const brand = getBrandConfig();
  const waNum = brand.whatsapp.replace(/[^\d]/g, "").replace(/^0/, "62");
  const waText = encodeURIComponent(
    `Halo CS ${brand.name}, saya ingin menanyakan apakah alamat rumah saya sudah masuk area layanan pengangkutan sampah.`
  );

  return (
    <div className="py-6 md:py-8 space-y-8">
      {/* ── BREADCRUMB & HEADER ── */}
      <div className="space-y-2">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <Link href="/" className="hover:text-emerald-700 transition-colors">
            Beranda
          </Link>
          <span>/</span>
          <span className="text-slate-900 font-bold">Cek Jangkauan Layanan</span>
        </nav>

        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#131211] border border-zinc-800 text-zinc-100 text-xs font-bold mb-2">
            <span className="w-2 h-2 rounded-full bg-[#ff5b1f] animate-pulse" />
            <span>Wilayah Layanan Aktif • {brand.city}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight text-slate-900 leading-tight">
            Peta Wilayah Layanan & <span className="text-[#ff5b1f]">Jadwal Angkut.</span>
          </h1>

          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
            Periksa apakah jalan rumah Anda sudah masuk rute rutin armada {brand.name}. Warga di area aktif dapat langsung mendaftar langganan secara online.
          </p>
        </div>
      </div>

      {/* ── UNIFIED COVERAGE EXPLORER (SEARCH + MAP + STATUS DETAIL + DAFTAR JALAN) ── */}
      <CoverageExplorer />

      {/* ── BANTUAN CS WHATSAPP BANNER (CLEAN & SIMPLE) ── */}
      <div className="p-4 sm:p-5 bg-[#131211] text-white rounded-2xl border border-zinc-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
        <div className="space-y-0.5">
          <h2 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
            <span>💬</span>
            <span>Jalan Rumah Anda Belum Terdaftar atau Butuh Bantuan?</span>
          </h2>
          <p className="text-xs text-zinc-300">
            Tim {brand.name} siap membantu memverifikasi titik lokasi atau usulan pembukaan rute baru via WhatsApp.
          </p>
        </div>
        <a
          href={`https://wa.me/${waNum}?text=${waText}`}
          target="_blank"
          rel="noreferrer"
          className="py-2.5 px-4 rounded-xl bg-[#ff5b1f] hover:bg-[#e54e17] text-white font-extrabold text-xs flex items-center gap-2 transition-all active:scale-95 shrink-0 shadow"
        >
          <MessageCircle className="w-4 h-4" />
          <span>Chat CS WhatsApp</span>
        </a>
      </div>
    </div>
  );
}
