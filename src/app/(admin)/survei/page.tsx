"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useUser } from "@/hooks/useUser";

export default function SurveiRedirectPage() {
  const router = useRouter();
  const { user, loading } = useUser();

  const targetHref = user?.role === "petugas" ? "/m/survei" : "/pelanggan?status=calon";

  useEffect(() => {
    if (!loading) {
      router.replace(targetHref);
    }
  }, [loading, router, targetHref]);

  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-8 text-center">
      <div className="w-12 h-12 rounded-2xl bg-[var(--em-warn-soft)] text-[var(--em-warn)] flex items-center justify-center text-xl mb-4 animate-bounce">
        📋
      </div>
      <h2 className="text-lg font-bold text-[var(--em-ink)] mb-1">
        {user?.role === "petugas"
          ? "Membuka Modul Survei Lapangan"
          : "Memindahkan ke Survei & Approval Pelanggan"}
      </h2>
      <p className="text-xs text-[var(--em-muted)] max-w-sm mb-4">
        {user?.role === "petugas"
          ? "Mengarahkan Anda ke halaman survei lapangan yang sesuai untuk petugas."
          : "Daftar calon pelanggan yang memerlukan survei lapangan dan verifikasi koordinat kini telah disatukan di tab Approval Pelanggan."}
      </p>
      <Link href={targetHref} className="em-btn em-btn-primary">
        Lanjutkan Sekarang &rarr;
      </Link>
    </div>
  );
}
