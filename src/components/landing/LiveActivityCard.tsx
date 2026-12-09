"use client";

import React, { useState, useEffect, useRef } from "react";
import { QrCode, CheckCircle2, UserCheck, Megaphone, ShieldCheck, Sparkles } from "lucide-react";
import type { LiveActivityItem, LiveActivityPayload } from "@/app/api/public/live-activity/route";
import { getBrandConfig } from "@/lib/brand";

const INITIAL_FALLBACK_ACTIVITIES: LiveActivityItem[] = [
  {
    id: "init-1",
    type: "pembayaran_qris",
    actionTitle: "Bayar Iuran Retribusi",
    actorMasked: "Ibu S***",
    locationMasked: "Zona Permukiman A",
    highlight: "Lunas Otomatis",
    badgeLabel: "Lunas QRIS",
    timestamp: new Date().toISOString(),
    relativeTime: "Baru saja",
  },
  {
    id: "init-2",
    type: "pengaduan_selesai",
    actionTitle: "Pengangkutan Selesai",
    actorMasked: "Bpk. B***",
    locationMasked: "Zona Layanan B",
    highlight: "Tuntas Ditangani",
    badgeLabel: "Armada Siaga",
    timestamp: new Date().toISOString(),
    relativeTime: "12 mnt lalu",
  },
  {
    id: "init-3",
    type: "warga_baru",
    actionTitle: "Bergabung Langganan",
    actorMasked: "Bpk. H***",
    locationMasked: "Zona Klaster Hunian",
    highlight: "Rumah Tangga",
    badgeLabel: "Warga Aktif",
    timestamp: new Date().toISOString(),
    relativeTime: "25 mnt lalu",
  },
  {
    id: "init-4",
    type: "pembayaran_qris",
    actionTitle: "Bayar Iuran Retribusi",
    actorMasked: "Mitra Usaha B***",
    locationMasked: "Zona Niaga & Ruko",
    highlight: "Lunas Otomatis",
    badgeLabel: "Lunas QRIS",
    timestamp: new Date().toISOString(),
    relativeTime: "40 mnt lalu",
  },
  {
    id: "init-5",
    type: "warga_baru",
    actionTitle: "Bergabung Langganan",
    actorMasked: "Ibu D***",
    locationMasked: "Zona Permukiman C",
    highlight: "Rumah Tangga",
    badgeLabel: "Warga Aktif",
    timestamp: new Date().toISOString(),
    relativeTime: "58 mnt lalu",
  },
  {
    id: "init-6",
    type: "pengaduan_selesai",
    actionTitle: "Pengangkutan Selesai",
    actorMasked: "Ibu R***",
    locationMasked: "Zona Layanan Utama",
    highlight: "Tuntas Ditangani",
    badgeLabel: "Armada Siaga",
    timestamp: new Date().toISOString(),
    relativeTime: "1 jam lalu",
  },
];

interface LiveActivityCardProps {
  brandName?: string;
  className?: string;
}

export default function LiveActivityCard({
  brandName,
  className = "",
}: LiveActivityCardProps) {
  const defaultBrand = getBrandConfig();
  brandName = brandName ?? defaultBrand.name;
  const [activities, setActivities] = useState<LiveActivityItem[]>(INITIAL_FALLBACK_ACTIVITIES);
  const [himbauan, setHimbauan] = useState<string>(
    `Pilah sampah organik & anorganik dari rumah demi kelancaran pengolahan kompos & maggot BSF ${brandName} • Bayar retribusi via QRIS sebelum tgl 10 untuk kepastian operasional armada • Layanan jemput susulan 1x24 jam jika sampah terlewat.`
  );
  const [startIndex, setStartIndex] = useState(0);
  const [fade, setFade] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // 1. Fetch data dari endpoint publik /api/public/live-activity
  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      try {
        const res = await fetch("/api/public/live-activity", {
          next: { revalidate: 30 },
        });
        if (!res.ok) return;
        const data: LiveActivityPayload = await res.json();
        if (isMounted && data.success) {
          if (Array.isArray(data.activities) && data.activities.length > 0) {
            setActivities(data.activities);
          }
          if (data.himbauan?.text) {
            setHimbauan(data.himbauan.text);
          }
        }
      } catch {
        // Fallback tetap aktif jika offline / gagal fetch
      }
    }

    loadData();
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      loadData();
    }, 30000); // Polling tiap 30 detik saat tab aktif
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // 2. Animasi Rotasi Halus dengan Pause on Hover & Touch (4.5s)
  useEffect(() => {
    if (activities.length <= 4 || isPaused) return;

    timerRef.current = setInterval(() => {
      setFade(false);
      setTimeout(() => {
        setStartIndex((prev) => (prev + 1) % activities.length);
        setFade(true);
      }, 280);
    }, 4500);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activities.length, isPaused]);

  // Siapkan 4 baris yang sedang aktif terlihat
  const visibleItems: LiveActivityItem[] = [];
  const total = activities.length;
  for (let i = 0; i < Math.min(4, total); i++) {
    visibleItems.push(activities[(startIndex + i) % total]);
  }

  return (
    <div
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
      className={`relative w-full max-w-full min-w-0 flex flex-col justify-between overflow-hidden select-none touch-pan-y rounded-2xl border border-slate-700/60 bg-gradient-to-b from-slate-900/95 via-[#0B1215]/95 to-slate-950/98 p-3.5 sm:p-5 text-white shadow-[0_12px_40px_rgba(0,0,0,0.45)] ring-1 ring-slate-900/10 dark:ring-white/10 backdrop-blur-xl transition-all duration-300 ${className}`}
    >
      {/* ── AMBIENT TOP GLOW ACCENT (Dark SaaS Style) ── */}
      <div className="pointer-events-none absolute -top-16 sm:-top-24 left-1/2 -translate-x-1/2 w-48 sm:w-72 h-24 sm:h-36 bg-emerald-500/15 blur-3xl rounded-full" />
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-emerald-400/30 to-transparent" />

      {/* ── HEADER KARTU ── */}
      <div className="relative z-10 flex items-center justify-between gap-2 pb-2.5 sm:pb-3 border-b border-slate-800/80 w-full min-w-0">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          {/* Dual-ring Pulsing Beacon */}
          <span className="relative flex h-2 w-2 sm:h-2.5 sm:w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 sm:h-2.5 sm:w-2.5 bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.8)]" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-extrabold text-xs sm:text-[15px] text-slate-100 tracking-tight flex items-center gap-1.5 truncate">
              <span className="truncate">Aktivitas Layanan Terkini</span>
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 opacity-80 shrink-0" />
            </h3>
            <p className="text-[10px] sm:text-[11px] text-slate-400 truncate mt-0.5">
              Transparansi retribusi & operasional {brandName}
            </p>
          </div>
        </div>

        {/* Live Badge */}
        <div className="flex items-center gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[9.5px] sm:text-[11px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.15)] shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="tracking-wider uppercase">Live Feed</span>
        </div>
      </div>

      {/* ── BODY: 3 Baris di Mobile, 4 Baris di Layar Besar (Sleek Height) ── */}
      <div className="relative z-10 my-2.5 sm:my-3 min-h-[195px] sm:min-h-[292px] flex flex-col justify-between overflow-hidden w-full max-w-full min-w-0">
        <div
          className={`space-y-2 sm:space-y-2.5 transition-all duration-300 ease-out ${
            fade ? "opacity-100 translate-y-0" : "opacity-30 -translate-y-1 scale-[0.99]"
          }`}
        >
          {visibleItems.map((item, idx) => {
            if (!item) return null;

            const isPayment = item.type === "pembayaran_qris";
            const isResolved = item.type === "pengaduan_selesai";
            const isFourthItem = idx === 3;

            return (
              <div
                key={`${item.id}-${idx}`}
                className={`${
                  isFourthItem ? "hidden sm:flex" : "flex"
                } group relative rounded-xl border border-slate-800/80 bg-slate-900/60 p-2 sm:p-2.5 sm:p-3 hover:bg-slate-800/60 hover:border-slate-700/80 active:scale-[0.99] transition-all duration-200 shadow-sm items-center justify-between gap-2 sm:gap-3 overflow-hidden w-full max-w-full min-w-0`}
              >
                {/* Accent Border Tipis di Sisi Kiri */}
                <div
                  className={`absolute left-0 top-0 bottom-0 w-1 ${
                    isPayment
                      ? "bg-emerald-500/80"
                      : isResolved
                      ? "bg-teal-400/80"
                      : "bg-sky-400/80"
                  }`}
                />

                {/* Sisi Kiri: Ikon + Action Verb + Identitas Warga */}
                <div className="flex items-center gap-2 sm:gap-3 min-w-0 pl-1 flex-1">
                  {/* Ikon Aktivitas */}
                  {isPayment ? (
                    <div
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0 shadow-sm"
                      title="Pembayaran Retribusi Terverifikasi"
                    >
                      <QrCode className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={2.2} />
                    </div>
                  ) : isResolved ? (
                    <div
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-400 flex items-center justify-center shrink-0 shadow-sm"
                      title="Pengangkutan Sampah Tuntas"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={2.4} />
                    </div>
                  ) : (
                    <div
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0 shadow-sm"
                      title="Warga Baru Terdaftar"
                    >
                      <UserCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={2.2} />
                    </div>
                  )}

                  {/* Teks Informasi: Baris 1 Aksi, Baris 2 Identitas */}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-100 text-[11.5px] sm:text-[13px] leading-tight truncate">
                      {item.actionTitle}
                    </div>
                    <div className="text-[10px] sm:text-[11px] text-slate-400 truncate flex items-center gap-1 sm:gap-1.5 mt-0.5">
                      <span className="font-medium text-slate-300 shrink-0">{item.actorMasked}</span>
                      <span className="text-slate-600 shrink-0">•</span>
                      <span className="truncate">{item.locationMasked}</span>
                    </div>
                  </div>
                </div>

                {/* Sisi Kanan: Highlight Nominal / Status + Waktu Relatif */}
                <div className="text-right shrink-0 flex flex-col items-end justify-center">
                  {isPayment ? (
                    <div className="text-[12px] sm:text-sm font-extrabold font-mono text-emerald-400 tracking-tight leading-tight">
                      {item.highlight}
                    </div>
                  ) : isResolved ? (
                    <span className="inline-block px-1.5 sm:px-2 py-0.5 rounded-md text-[9px] sm:text-[10px] font-bold bg-teal-500/15 text-teal-300 border border-teal-500/30 leading-tight">
                      {item.highlight}
                    </span>
                  ) : (
                    <span className="inline-block px-1.5 sm:px-2 py-0.5 rounded-md text-[9px] sm:text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30 leading-tight">
                      {item.highlight}
                    </span>
                  )}
                  <div className="text-[9px] sm:text-[10px] text-slate-400 font-mono mt-0.5 leading-tight">
                    {item.relativeTime}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Subtle dark gradient fade strictly inside the activity list container at the bottom */}
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-4 bg-gradient-to-t from-slate-950/80 to-transparent" />
      </div>

      {/* ── KOTAK HIMBAUAN & RUNNING TEXT (MARQUEE) ── */}
      <div className="relative z-10 rounded-xl bg-slate-900/90 border border-emerald-500/40 p-2 sm:p-2.5 flex items-center gap-2 overflow-hidden w-full max-w-full min-w-0 mt-1 shadow-inner">
        {/* Badge Kiri Tetap: Info di Mobile, Himbauan di Layar Besar */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 bg-emerald-500/20 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg border border-emerald-500/30">
          <Megaphone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 shrink-0 animate-pulse" />
          <span className="text-[9px] sm:text-xs font-extrabold uppercase tracking-wider text-emerald-300">
            <span className="sm:hidden">Info</span>
            <span className="hidden sm:inline">Himbauan</span>
          </span>
        </div>

        {/* Running Text Area (CRITICAL: overflow-hidden w-full max-w-full min-w-0 to prevent mobile viewport pushout) */}
        <div className="flex-1 overflow-hidden w-full max-w-full min-w-0 relative select-none">
          <div
            className="whitespace-nowrap inline-flex items-center text-[11px] sm:text-xs text-slate-100 font-semibold hover:[animation-play-state:paused]"
            style={{
              animation: "marquee 48s linear infinite",
              willChange: "transform",
            }}
          >
            <span>{himbauan}</span>
            <span className="mx-3 sm:mx-4 text-emerald-400 font-bold">&bull;</span>
            <span>{himbauan}</span>
            <span className="mx-3 sm:mx-4 text-emerald-400 font-bold">&bull;</span>
          </div>
        </div>
      </div>

      {/* ── FOOTER MIKRO: PRIVASI (High Contrast & Clear Visibility) ── */}
      <div className="relative z-10 pt-2 sm:pt-2.5 text-center text-[10.5px] sm:text-[11px] text-slate-300 font-medium flex items-center justify-center gap-1.5 overflow-hidden w-full max-w-full min-w-0">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="truncate">Privasi Terjaga • Nama & lokasi disamarkan sistem</span>
      </div>
    </div>
  );
}
