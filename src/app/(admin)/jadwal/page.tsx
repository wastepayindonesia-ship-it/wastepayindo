"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useUser } from "@/hooks/useUser";

export default function JadwalRedirectPage() {
  const router = useRouter();
  const { user, loading } = useUser();

  const targetHref = user?.role === "petugas" ? "/pengangkutan" : "/rute?tab=jadwal";

  useEffect(() => {
    if (!loading) {
      router.replace(targetHref);
    }
  }, [loading, router, targetHref]);

  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-8 text-center">
      <div className="w-12 h-12 rounded-2xl bg-[var(--em-good-soft)] text-[var(--em-good)] flex items-center justify-center text-xl mb-4 animate-bounce">
        📅
      </div>
      <h2 className="text-lg font-bold text-[var(--em-ink)] mb-1">
        {user?.role === "petugas"
          ? "Membuka Log Ritase & Pengangkutan"
          : "Memindahkan ke Rute & Jadwal Terpadu"}
      </h2>
      <p className="text-xs text-[var(--em-muted)] max-w-sm mb-4">
        {user?.role === "petugas"
          ? "Mengarahkan Anda ke daftar pengangkutan dan jadwal tugas lapangan."
          : "Pengaturan jadwal pelanggan kini telah digabungkan dengan Master Rute agar lebih ringkas dan mudah dikelola."}
      </p>
      <Link href={targetHref} className="em-btn em-btn-primary">
        Lanjutkan Sekarang &rarr;
      </Link>
    </div>
  );
}
