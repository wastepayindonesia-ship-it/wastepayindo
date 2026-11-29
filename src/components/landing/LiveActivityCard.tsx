"use client";

import React, { useState, useEffect, useRef } from "react";
import { QrCode, Check, User, Megaphone, ShieldCheck } from "lucide-react";
import type { LiveActivityItem, LiveActivityPayload } from "@/app/api/public/live-activity/route";

const INITIAL_FALLBACK_ACTIVITIES: LiveActivityItem[] = [
  {
    id: "init-1",
    type: "pembayaran_qris",
    actorMasked: "Ibu S***",
    locationMasked: "Kel. Kalibaru",
    highlight: "Rp 40.000",
    timestamp: new Date().toISOString(),
    relativeTime: "Baru saja",
  },
  {
    id: "init-2",
    type: "pengaduan_selesai",
    actorMasked: "Bpk. B***",
    locationMasked: "Kel. Jatimulya",
    highlight: "Selesai",
    timestamp: new Date().toISOString(),
    relativeTime: "12 mnt lalu",
  },
  {
    id: "init-3",
    type: "warga_baru",
    actorMasked: "Bpk. H***",
    locationMasked: "Warga RT 03 • Kel. Kalibaru",
    highlight: "Rumah Tangga",
    timestamp: new Date().toISOString(),
    relativeTime: "25 mnt lalu",
  },
  {
    id: "init-4",
    type: "pembayaran_qris",
    actorMasked: "Warung B***",
    locationMasked: "Kel. Cilodong",
    highlight: "Rp 100.000",
    timestamp: new Date().toISOString(),
    relativeTime: "40 mnt lalu",
  },
  {
    id: "init-5",
    type: "warga_baru",
    actorMasked: "Ibu D***",
    locationMasked: "Warga RT 05 • Kel. Kalibaru",
    highlight: "Rumah Tangga",
    timestamp: new Date().toISOString(),
    relativeTime: "58 mnt lalu",
  },
  {
    id: "init-6",
    type: "pengaduan_selesai",
    actorMasked: "Ibu R***",
    locationMasked: "Kel. Sukmajaya",
    highlight: "Selesai",
    timestamp: new Date().toISOString(),
    relativeTime: "1 jam lalu",
  },
];

const DEFAULT_HIMBAUAN =
  "Mohon pilah sampah organik & anorganik sebelum diangkut. Bayar iuran QRIS sebelum tgl 10 untuk kelancaran armada.";

interface LiveActivityCardProps {
  brandName?: string;
  className?: string;
}

export default function LiveActivityCard({
  brandName = "UPS HERU",
  className = "",
}: LiveActivityCardProps) {
  const [activities, setActivities] = useState<LiveActivityItem[]>(INITIAL_FALLBACK_ACTIVITIES);
  const [himbauan, setHimbauan] = useState<string>(DEFAULT_HIMBAUAN);
  const [startIndex, setStartIndex] = useState(0);
  const [fade, setFade] = useState(true);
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
    const interval = setInterval(loadData, 30000); // Polling setiap 30 detik
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // 2. Animasi Rotasi / Pergeseran Baris Feed setiap 4.5 detik
  useEffect(() => {
    if (activities.length <= 4) return;

    timerRef.current = setInterval(() => {
      setFade(false);
      setTimeout(() => {
        setStartIndex((prev) => (prev + 1) % activities.length);
        setFade(true);
      }, 350);
    }, 4500);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activities.length]);

  // Siapkan 4 baris yang sedang aktif terlihat
  const visibleItems: LiveActivityItem[] = [];
  const total = activities.length;
  for (let i = 0; i < Math.min(4, total); i++) {
    visibleItems.push(activities[(startIndex + i) % total]);
  }

  return (
    <div
      className={`bg-[#0B1215]/95 backdrop-blur-md border border-slate-800 rounded-2xl shadow-2xl p-4 sm:p-5 text-white flex flex-col justify-between overflow-hidden relative select-none transition-all duration-300 ${className}`}
    >
      {/* ── HEADER KARTU ── */}
      <div className="flex items-center justify-between pb-3.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)] animate-pulse" />
          <h3 className="font-extrabold text-sm sm:text-base text-slate-100 tracking-tight">
            Aktivitas Warga Live
          </h3>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
          <span>Real-time</span>
        </div>
      </div>

      {/* ── BODY: 4 VERTICAL GLASSMORPHISM ROWS (Live Feed) ── */}
      <div className="relative my-3 min-h-[290px] flex flex-col justify-between">
        <div
          className={`space-y-2.5 transition-all duration-300 ${
            fade ? "opacity-100 translate-y-0" : "opacity-40 -translate-y-1"
          }`}
        >
          {visibleItems.map((item, idx) => {
            if (!item) return null;

            return (
              <div
                key={`${item.id}-${idx}`}
                className="bg-slate-900/70 hover:bg-slate-900/90 border border-slate-800/80 hover:border-slate-700/80 rounded-xl p-3 flex items-center justify-between gap-3 transition-colors shadow-sm"
              >
                {/* Ikon Aktivitas */}
                <div className="flex items-center gap-3 min-w-0">
                  {item.type === "pembayaran_qris" ? (
                    <div
                      className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0 shadow-sm"
                      title="Pembayaran QRIS Lunas"
                    >
                      <QrCode className="w-4 h-4" strokeWidth={2.2} />
                    </div>
                  ) : item.type === "pengaduan_selesai" ? (
                    <div
                      className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0 shadow-sm"
                      title="Pengaduan Selesai Ditangani"
                    >
                      <Check className="w-4 h-4" strokeWidth={2.5} />
                    </div>
                  ) : (
                    <div
                      className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0 shadow-sm"
                      title="Warga Baru Terdaftar"
                    >
                      <User className="w-4 h-4" strokeWidth={2.2} />
                    </div>
                  )}

                  {/* Informasi Aktor & Lokasi */}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 text-xs sm:text-[13px] truncate">
                      {item.actorMasked}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {item.locationMasked}
                    </div>
                  </div>
                </div>

                {/* Highlight Kanan & Waktu Relatif */}
                <div className="text-right shrink-0">
                  {item.type === "pembayaran_qris" ? (
                    <div className="text-xs sm:text-sm font-extrabold font-mono text-emerald-400">
                      {item.highlight}
                    </div>
                  ) : item.type === "pengaduan_selesai" ? (
                    <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                      Selesai
                    </span>
                  ) : (
                    <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-500/15 text-blue-400 border border-blue-500/30">
                      {item.highlight}
                    </span>
                  )}
                  <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                    {item.relativeTime}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Gradient Fade Tipis di Bawah List */}
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-[#0B1215] to-transparent" />
      </div>

      {/* ── KOTAK HIMBAUAN & INFO DENGAN TEXT BERJALAN (MARQUEE) ── */}
      <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-2.5 sm:p-3 flex items-center gap-2.5 overflow-hidden mt-1 shadow-sm">
        {/* Badge Kiri Tetap */}
        <div className="flex items-center gap-1.5 shrink-0 bg-emerald-500/20 px-2 py-1 rounded-lg border border-emerald-500/30">
          <Megaphone className="w-3.5 h-3.5 text-emerald-400 shrink-0 animate-pulse" />
          <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            Himbauan
          </span>
        </div>

        {/* Area Running Text (Marquee) */}
        <div className="flex-1 overflow-hidden relative select-none">
          <div
            className="whitespace-nowrap inline-flex items-center text-xs sm:text-[13px] text-slate-200 font-medium hover:[animation-play-state:paused]"
            style={{
              animation: "marquee 22s linear infinite",
              willChange: "transform",
            }}
          >
            <span>{himbauan}</span>
            <span className="mx-4 text-emerald-400 font-bold">&bull;</span>
            <span>{himbauan}</span>
            <span className="mx-4 text-emerald-400 font-bold">&bull;</span>
          </div>
        </div>
      </div>

      {/* ── FOOTER MIKRO: PRIVASI ── */}
      <div className="pt-2 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span>Data pribadi warga disamarkan otomatis</span>
      </div>
    </div>
  );
}
