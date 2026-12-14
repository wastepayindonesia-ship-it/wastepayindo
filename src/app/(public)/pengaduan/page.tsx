import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowRight, BellRing, Truck } from "lucide-react";
import PengaduanForm from "@/components/PengaduanForm";
import { PILOT_TENANT, normalizeHost, resolveTenantWithDbFallback } from "@/lib/tenant";

export const metadata: Metadata = {
  title: "Pusat Pengaduan & Bantuan Pelanggan",
  description:
    "Layanan bantuan dan pusat pengaduan sampah warga: laporkan sampah belum terangkut, kendala armada, atau pantau status tiket pengaduan.",
  alternates: {
    canonical: "/pengaduan",
  },
  openGraph: {
    title: "Pusat Bantuan & Pengaduan Warga",
    description:
      "Sampaikan kendala penjemputan sampah Anda langsung ke tim operasional armada kami.",
  },
};

export default async function PengaduanPage() {
  let brandName = "Layanan Pelanggan";
  try {
    const h = await headers();
    const rawHost = h.get("x-forwarded-host") || h.get("host") || "";
    const ctx = await resolveTenantWithDbFallback(normalizeHost(rawHost));
    if (ctx.isCore) {
      brandName = "Bersihin";
    } else if (ctx.isValid) {
      brandName = ctx.tenant.branding?.namaMitra || ctx.tenant.namaMitra || PILOT_TENANT.branding.namaMitra;
    }
  } catch {
    brandName = PILOT_TENANT.branding.namaMitra;
  }

  const panduan = [
    {
      no: "01",
      judul: "Nomor WhatsApp Terdaftar",
      desc: `Masukkan nomor WhatsApp atau ID pelanggan yang terdaftar pada sistem ${brandName}.`,
    },
    {
      no: "02",
      judul: "Jelaskan Kendala & Foto",
      desc: "Pilih kategori kendala, jelaskan detail singkat, lalu lampirkan foto bila diperlukan.",
    },
    {
      no: "03",
      judul: "Auto-Disposisi ke Armada",
      desc: "Laporan langsung diteruskan ke WhatsApp petugas armada rute Anda lengkap dengan lokasi GPS.",
    },
  ];

  return (
    <div className="py-6 sm:py-8 md:py-12 space-y-6 sm:space-y-8 md:space-y-10">
      {/* Header Section */}
      <div className="max-w-2xl">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-rose-800 dark:text-rose-300 text-xs font-bold mb-3">
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
          <span>Pusat Layanan Cepat Tanggap</span>
        </div>
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-zinc-50 leading-tight">
          Ada Kendala Pengangkutan? <br />
          <span className="text-rose-600 dark:text-rose-400">Sampaikan di Sini.</span>
        </h1>
        <p className="text-sm md:text-base text-slate-600 dark:text-zinc-400 mt-3 leading-relaxed">
          Kenyamanan lingkungan Anda adalah prioritas kami. Masukkan nomor WhatsApp atau ID pelanggan Anda, tim reaksi cepat {brandName} siap menindaklanjuti.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Form (7 cols - muncul duluan di mobile agar langsung siap isi) */}
        <div className="order-1 lg:order-2 lg:col-span-7 min-w-0">
          <PengaduanForm brandName={brandName} />
        </div>

        {/* Panduan (5 cols) */}
        <div className="order-2 lg:order-1 lg:col-span-5 space-y-4 min-w-0">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-slate-200/80 dark:border-zinc-800 p-6 shadow-sm">
            <h2 className="font-extrabold text-base text-slate-900 dark:text-zinc-100 mb-5">
              Alur Penanganan Pengaduan
            </h2>
            <div className="space-y-5">
              {panduan.map((p) => (
                <div key={p.no} className="flex gap-4 items-start">
                  <div className="w-10 h-10 rounded-2xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-700 dark:text-zinc-200 shrink-0 font-extrabold text-xs">
                    {p.no}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-zinc-100">{p.judul}</h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed">{p.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-3xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 leading-relaxed space-y-1.5">
            <p className="font-bold flex items-center gap-1.5">
              <BellRing size={14} className="text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>Notifikasi Otomatis WhatsApp</span>
            </p>
            <p className="text-amber-800/90 dark:text-amber-300/90 text-xs">
              Sistem mengirimkan konfirmasi nomor tiket laporan ke WhatsApp Anda serta pemberitahuan otomatis ketika pengangkutan susulan selesai ditangani.
            </p>
          </div>

          <Link
            href="/pickup"
            className="flex items-center justify-between gap-3 p-4 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800/80 border border-slate-200/80 dark:border-zinc-800 rounded-2xl transition-all shadow-sm group"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-900 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
                <Truck size={17} aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">Butuh Pengangkutan Khusus?</p>
                <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
                  Pesan penjemputan puing, ranting &amp; kasur sekali angkut
                </p>
              </div>
            </div>
            <ArrowRight
              size={16}
              className="text-emerald-700 dark:text-emerald-400 shrink-0 group-hover:translate-x-0.5 transition-transform"
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    </div>
  );
}
