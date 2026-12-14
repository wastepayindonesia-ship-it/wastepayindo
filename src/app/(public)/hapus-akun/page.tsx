import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import HapusAkunForm from "@/components/HapusAkunForm";
import { getBrandConfig } from "@/lib/brand";

export function generateMetadata(): Metadata {
  const brand = getBrandConfig();
  return {
    title: `Penghapusan Akun & Data Pribadi | ${brand.name}`,
    description: `Portal resmi permohonan penghapusan akun dan data pribadi pengguna ${brand.name} sesuai kebijakan privasi Google Play & Apple App Store.`,
    alternates: { canonical: "/hapus-akun" },
  };
}

export default function HapusAkunPage() {
  const brand = getBrandConfig();

  return (
    <div className="max-w-3xl mx-auto py-8 sm:py-12 space-y-8">
      <div className="space-y-3">
        <Link
          href="/privasi"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Kembali ke Kebijakan Privasi
        </Link>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-xs font-bold">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Data Safety & Account Deletion Portal</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-zinc-100">
          Permohonan Hapus Akun &amp; Data
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
          Sesuai ketentuan perlindungan data pribadi serta standar Google Play dan Apple App Store, pengguna {brand.name} dapat mengajukan penghapusan akun serta data identitas secara mandiri di halaman ini.
        </p>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 text-xs text-slate-600 dark:text-zinc-300 space-y-1">
          <p className="font-bold text-slate-900 dark:text-white">Data yang dihapus vs. retensi akuntansi:</p>
          <p>
            Profil pengguna, kredensial login, nomor telepon aktif, dan titik GPS pribadi akan dihapus atau dianonimkan maksimal 7 hari kerja setelah verifikasi. Catatan transaksi keuangan yang telah dibayar tetap disimpan secara anonim sesuai kewajiban pembukuan perpajakan.
          </p>
        </div>

        <HapusAkunForm />
      </div>
    </div>
  );
}
