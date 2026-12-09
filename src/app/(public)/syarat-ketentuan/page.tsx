import type { Metadata } from "next";
import Link from "next/link";
import { FileText, ArrowLeft } from "lucide-react";
import { getBrandConfig } from "@/lib/brand";

export function generateMetadata(): Metadata {
  const brand = getBrandConfig();
  return {
    title: `Syarat & Ketentuan Layanan | ${brand.name}`,
    description: `Syarat dan ketentuan penggunaan platform digital pengelolaan sampah, retribusi QRIS, dan kemitraan ${brand.name}.`,
    alternates: { canonical: "/syarat-ketentuan" },
  };
}

export default function SyaratKetentuanPage() {
  const brand = getBrandConfig();

  return (
    <div className="max-w-3xl mx-auto py-8 sm:py-12 space-y-8">
      <div className="space-y-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Kembali ke Beranda
        </Link>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#131211] text-white text-xs font-bold">
          <FileText className="w-3.5 h-3.5 text-[#ff5b1f]" />
          <span>Ketentuan Layanan Platform & Retribusi</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-zinc-100">
          Syarat &amp; Ketentuan {brand.name}
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
          Berlaku untuk pelanggan rumah tangga, niaga/usaha, petugas lapangan, serta mitra pengelola pada ekosistem {brand.name}.
        </p>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 sm:p-8 space-y-5 text-sm text-slate-700 dark:text-zinc-300 leading-relaxed shadow-sm">
        <section className="space-y-1.5">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">1. Ruang Lingkup Layanan</h2>
          <p>
            {brand.name} menyediakan perangkat lunak penjadwalan pengangkutan sampah, pencatatan pelanggan, penerbitan tagihan retribusi bulanan, serta fasilitasi pembayaran QRIS/Virtual Account dan layanan pickup insidental.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">2. Kewajiban Pelanggan &amp; Ketentuan Sampah</h2>
          <p>
            Pelanggan wajib memastikan sampah ditempatkan pada titik jemput sebelum jam operasional armada di zona masing-masing, serta tidak mencampurkan limbah bahan berbahaya/beracun (B3), puing bangunan, atau limbah medis tanpa pemesanan layanan khusus melalui portal pickup.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">3. Pembayaran Retribusi &amp; Biaya Layanan</h2>
          <p>
            Tagihan retribusi diterbitkan secara berkala sesuai tarif yang berlaku di unit pengelola masing-masing. Pembayaran melalui kanal QRIS/VA otomatis dapat dikenakan biaya administrasi sistem sesuai kebijakan mitra pengelola yang ditampilkan secara transparan sebelum pembayaran dikonfirmasi.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">4. Penundaan Layanan Akibat Tunggakan</h2>
          <p>
            Apabila tagihan retribusi melewati batas toleransi tunggakan yang ditetapkan oleh unit pengelola, pengangkutan sementara dapat ditangguhkan hingga pelanggan menyelesaikan pelunasan tagihan melalui portal pembayaran online atau kasir resmi.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">5. Kontak Layanan &amp; Penyelesaian Sengketa</h2>
          <p>
            Pertanyaan atau klaim terkait tagihan dan operasional dapat disampaikan melalui halaman{" "}
            <Link href="/pengaduan" className="font-bold underline">
              Pengaduan Kebersihan
            </Link>{" "}
            atau email resmi{" "}
            <a href={`mailto:${brand.email}`} className="font-bold underline">
              {brand.email}
            </a>.
          </p>
        </section>
      </div>
    </div>
  );
}
