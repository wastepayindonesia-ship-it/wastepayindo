"use client";

import React from "react";
import type { PelangganHealthMatrix } from "@/lib/pelanggan-status";

interface PelangganHealthMatrixPillsProps {
  matrix: PelangganHealthMatrix;
  showArketipeBadge?: boolean;
  onCekWaClick?: (e: React.MouseEvent) => void;
  className?: string;
}

export function PelangganHealthMatrixPills({
  matrix,
  showArketipeBadge = false,
  onCekWaClick,
  className = "",
}: PelangganHealthMatrixPillsProps) {
  const { wa, gps, foto, tagihan, arketipe, rekomendasiAksi } = matrix;

  return (
    <div className={`inline-flex items-center gap-1 flex-wrap ${className}`}>
      {/* 1. WhatsApp Pill */}
      <span
        onClick={onCekWaClick}
        role={onCekWaClick ? "button" : undefined}
        tabIndex={onCekWaClick ? 0 : undefined}
        onKeyDown={
          onCekWaClick
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onCekWaClick(e as unknown as React.MouseEvent);
                }
              }
            : undefined
        }
        title={`WhatsApp: ${wa.detail}${onCekWaClick ? " (Klik untuk cek ulang)" : ""}`}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition select-none ${
          wa.badgeClass
        } ${onCekWaClick ? "cursor-pointer hover:opacity-80 active:scale-95" : ""}`}
      >
        <span>💬</span>
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            wa.status === "aktif"
              ? "bg-emerald-500"
              : wa.status === "tidak_terdaftar"
              ? "bg-rose-500 animate-pulse"
              : "bg-slate-400"
          }`}
        />
        <span className="hidden sm:inline text-[9px] font-mono uppercase tracking-tighter">
          {wa.status === "aktif" ? "Aktif" : wa.status === "tidak_terdaftar" ? "Mati" : "Audit"}
        </span>
      </span>

      {/* 2. GPS Pill */}
      <span
        title={`Titik Koordinat: ${gps.detail}`}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition select-none ${gps.badgeClass}`}
      >
        <span>📍</span>
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            gps.status === "presisi"
              ? "bg-emerald-500"
              : gps.status === "perkiraan"
              ? "bg-amber-500"
              : "bg-rose-500 animate-pulse"
          }`}
        />
        <span className="hidden sm:inline text-[9px] font-mono uppercase tracking-tighter">
          {gps.status === "presisi" ? "GPS" : gps.status === "perkiraan" ? "Est" : "No GPS"}
        </span>
      </span>

      {/* 3. Foto Rumah Pill */}
      <span
        title={`Foto Rumah: ${foto.detail}`}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition select-none ${foto.badgeClass}`}
      >
        <span>📷</span>
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            foto.status === "ada" ? "bg-emerald-500" : "bg-rose-500"
          }`}
        />
        <span className="hidden sm:inline text-[9px] font-mono uppercase tracking-tighter">
          {foto.status === "ada" ? "Foto" : "No Foto"}
        </span>
      </span>

      {/* 4. Tagihan Pill */}
      <span
        title={`Tagihan & Iuran: ${tagihan.detail}`}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition select-none ${tagihan.badgeClass}`}
      >
        <span>💰</span>
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            tagihan.status === "lancar"
              ? "bg-emerald-500"
              : tagihan.status === "nunggak_1"
              ? "bg-amber-500"
              : tagihan.status === "kolektif"
              ? "bg-purple-500"
              : "bg-rose-500 animate-pulse"
          }`}
        />
        <span className="text-[9px] font-mono uppercase tracking-tighter">
          {tagihan.status === "lancar"
            ? "Lunas"
            : tagihan.status === "nunggak_1"
            ? "Nunggak 1"
            : tagihan.status === "kolektif"
            ? "Kolektif"
            : `Nunggak ${tagihan.bulanNunggak}B`}
        </span>
      </span>

      {/* Arketipe Label (Jika bermasalah & diminta) */}
      {showArketipeBadge && matrix.isBermasalah && arketipe !== "SEHAT" && (
        <span
          title={`Rekomendasi Tindak Lanjut: ${rekomendasiAksi}`}
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold border transition select-none ${
            arketipe === "A_GHOST"
              ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-800"
              : arketipe === "B_TUNGGAKAN_AKTIF"
              ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-800"
              : arketipe === "E_KOMUNIKASI_TERPUTUS"
              ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-800"
              : "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border-purple-300 dark:border-purple-800"
          }`}
        >
          <span>
            {arketipe === "A_GHOST"
              ? "🚨 Ghost (WA Mati)"
              : arketipe === "B_TUNGGAKAN_AKTIF"
              ? "⚠️ Tagihan QRIS"
              : arketipe === "E_KOMUNIKASI_TERPUTUS"
              ? "📞 Ganti No WA"
              : arketipe === "C_KELENGKAPAN_RUTE"
              ? "📍 Lengkapi Rute"
              : "🚚 Tinjau Rute"}
          </span>
        </span>
      )}
    </div>
  );
}
