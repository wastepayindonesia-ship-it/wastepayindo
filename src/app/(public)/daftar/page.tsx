import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardEdit, MapPin, CheckCircle2, Truck, ArrowRight } from "lucide-react";
import FormDaftar from "@/components/FormDaftar";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/utils";
import { resolveTenantWithDbFallback, buildTenantFilter } from "@/lib/tenant";
import { getBrandConfig } from "@/lib/brand";

export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "";
  const tenantCtx = await resolveTenantWithDbFallback(host);
  const defaultBrand = getBrandConfig();
  const brand = tenantCtx.tenant.namaMitra || defaultBrand.name;
  const city = tenantCtx.tenant.branding?.kota || defaultBrand.city;

  return {
    title: "Daftar Layanan Angkut Sampah",
    description: `Formulir online pendaftaran layanan jasa angkut sampah terpadu ${city} bersama ${brand} untuk perumahan, RT/RW, dan tempat usaha. Bebas biaya pendaftaran awal.`,
    alternates: {
      canonical: "/daftar",
    },
    openGraph: {
      title: `Daftar Jasa Angkut Sampah ${city} | ${brand}`,
      description: `Daftar layanan jemput sampah rutin terpercaya di ${city}. Penjemputan terjadwal dan bayar retribusi digital.`,
    },
  };
}

const ALUR_DAFTAR = [
  {
    icon: <ClipboardEdit className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />,
    judul: "Isi Formulir & Titik GPS",
    desc: "Tentukan titik jemput sampah di peta & foto rumah. Gratis biaya daftar.",
  },
  {
    icon: <MapPin className="w-5 h-5 text-sky-700 dark:text-sky-400" />,
    judul: "Pemetaan Rute Armada",
    desc: "Titik koordinat rumah dipetakan ke rute navigasi armada truk/motor pickup terdekat.",
  },
  {
    icon: <CheckCircle2 className="w-5 h-5 text-amber-700 dark:text-amber-400" />,
    judul: "Invoice & Pembayaran",
    desc: "Terima ID & tagihan di WA. Sistem 'bayar dulu baru angkut' via QRIS/Transfer.",
  },
  {
    icon: <Truck className="w-5 h-5 text-rose-700 dark:text-rose-400" />,
    judul: "Pengangkutan Rutin",
    desc: "Terima notifikasi jadwal angkut dan kwitansi pembayaran langsung di WhatsApp.",
  },
];

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function DaftarPage({
  searchParams,
}: {
  searchParams?: Promise<{ ref?: string; referal?: string; mode?: string }>;
}) {
  const sp = searchParams ? await searchParams : undefined;
  const initialReferal = (sp?.ref || sp?.referal || "").trim();
  const isPetugas = sp?.mode === "petugas";

  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "";
  const tenantCtx = await resolveTenantWithDbFallback(host);
  const tenantScope = buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot);

  let tarifMin = 40000;
  try {
    const [k, p] = await Promise.all([
      prisma.kategoriTarif.findMany({
        where: tenantScope,
        orderBy: { tarif: "asc" },
        select: { tarif: true },
      }),
      prisma.paket.findMany({
        where: { ...tenantScope, harga: { not: null, gt: 0 } },
        orderBy: { harga: "asc" },
        select: { harga: true },
      }),
    ]);
    const allPrices = [
      ...k.map((x) => x.tarif),
      ...p.map((x) => x.harga as number),
      40000,
    ].filter((val) => typeof val === "number" && val > 0);
    tarifMin = allPrices.length > 0 ? Math.min(...allPrices) : 40000;
  } catch {
    // DB offline
    tarifMin = 40000;
  }

  const defaultBrand = getBrandConfig();
  const waDigits = (tenantCtx.tenant.branding?.whatsappKontak || defaultBrand.whatsapp).replace(/\D/g, "") || "6285353286062";
  const city = tenantCtx.tenant.branding?.kota || defaultBrand.city;
  const brandName = tenantCtx.tenant.namaMitra || defaultBrand.name;

  return (
    <div className={`py-3 sm:py-6 md:py-10 ${isPetugas ? 'max-w-3xl mx-auto' : 'space-y-4 sm:space-y-8 md:space-y-12'}`}>
      {/* Header Section */}
      {!isPetugas && (
        <div className="max-w-3xl mb-4 sm:mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100/60 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-bold mb-2.5 sm:mb-4 shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-700 dark:bg-emerald-400 animate-pulse" />
            <span>Bebas Biaya Registrasi Awal</span>
          </div>
          <h1 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight text-slate-900 dark:text-white leading-[1.2] sm:leading-tight">
            Berlangganan <br className="hidden sm:inline" />
            <span className="text-emerald-700 dark:text-emerald-400">Jasa Angkut Sampah.</span>
          </h1>
          <p className="text-xs sm:text-base md:text-lg text-slate-600 dark:text-zinc-400 mt-2 sm:mt-4 leading-relaxed font-medium">
            {tarifMin > 0 ? (
              <>
                Solusi kebersihan rumah Anda dengan retribusi mulai dari <span className="font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800/40 px-2 py-0.5 rounded-md">{formatRupiah(tarifMin)}/bulan</span> <span className="text-emerald-800 dark:text-emerald-300 font-semibold text-xs">(± {formatRupiah(Math.round(tarifMin / 30))}/hari)</span>.{" "}
                Isi formulir terpandu di bawah, dan biarkan tim armada kami yang mengurus sisanya.
              </>
            ) : (
              "Isi formulir di bawah ini dalam 1 menit. Jadwal truk akan langsung terhubung ke lokasi rumah Anda tanpa repot."
            )}
          </p>
        </div>
      )}

      <div className={`grid gap-6 sm:gap-8 lg:gap-10 items-start ${isPetugas ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
        {/* Form Pendaftaran: Prioritas Utama */}
        <div className={isPetugas ? 'col-span-1' : 'lg:col-span-8 order-1 lg:order-2'}>
          <FormDaftar
            initialReferal={initialReferal}
            isPetugas={isPetugas}
            brandName={brandName}
            city={city}
            whatsappDigits={waDigits}
          />
        </div>

        {/* Panduan Alur & Informasi: Di HP tampil teratur */}
        {!isPetugas && (
          <div className="lg:col-span-4 space-y-4 sm:space-y-6 order-2 lg:order-1">
            <div className="bg-white dark:bg-zinc-900 rounded-2xl sm:rounded-[2rem] border border-slate-200 dark:border-zinc-800 p-5 sm:p-8 shadow-sm lg:shadow-lg lg:shadow-slate-200/40 dark:shadow-none transition-colors">
              <h2 className="font-black text-lg sm:text-xl text-slate-900 dark:text-white mb-6 sm:mb-8 border-b border-slate-100 dark:border-zinc-800 pb-3 sm:pb-4">
                Bagaimana Prosesnya?
              </h2>
              <div className="space-y-5 sm:space-y-6 relative before:absolute before:inset-0 before:ml-[1.15rem] sm:before:ml-[1.4rem] before:h-full before:w-0.5 before:bg-gradient-to-b before:from-emerald-100 dark:before:from-emerald-950 before:via-slate-100 dark:before:via-zinc-800 before:to-transparent">
                {ALUR_DAFTAR.map((l, i) => (
                  <div key={i} className="relative flex items-start gap-3.5 sm:gap-5">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-white dark:bg-zinc-800 border-2 border-slate-100 dark:border-zinc-700 flex items-center justify-center shrink-0 z-10 shadow-sm">
                      {l.icon}
                    </div>
                    <div className="pt-1 sm:pt-2">
                      <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">{l.judul}</h3>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed font-medium">{l.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 sm:p-6 rounded-2xl sm:rounded-[2rem] bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/40 text-amber-950 dark:text-amber-200 shadow-sm transition-colors">
              <div className="flex items-center gap-2 mb-2 sm:mb-3">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <p className="font-bold text-xs sm:text-sm">Informasi Penting</p>
              </div>
              <ul className="space-y-1.5 sm:space-y-2 text-amber-800/90 dark:text-amber-300/90 text-xs sm:text-sm list-disc pl-4 font-medium leading-relaxed">
                <li>Layanan langsung aktif segera setelah verifikasi rute selesai oleh tim.</li>
                <li>Pastikan nomor WhatsApp aktif untuk pengiriman kode pelanggan dan struk resmi.</li>
                <li>Jadwal penjemputan menyesuaikan wilayah RT/Perumahan Anda.</li>
              </ul>
            </div>

            <Link
              href="/bayar"
              className="flex items-center justify-between p-4 sm:p-6 bg-white dark:bg-zinc-900 hover:bg-emerald-50 dark:hover:bg-zinc-800/70 border border-slate-200 dark:border-zinc-800 hover:border-emerald-200 dark:hover:border-emerald-800/60 rounded-2xl sm:rounded-[2rem] transition-all shadow-sm group cursor-pointer min-h-[64px]"
            >
              <div>
                <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white group-hover:text-emerald-800 dark:group-hover:text-emerald-400 transition-colors">Sudah Pernah Mendaftar?</p>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 font-medium mt-0.5">Cek nomor pelanggan & tagihan Anda</p>
              </div>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-50 dark:bg-zinc-800 group-hover:bg-emerald-100 dark:group-hover:bg-zinc-700 flex items-center justify-center transition-colors">
                <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400 dark:text-zinc-400 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors" />
              </div>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
