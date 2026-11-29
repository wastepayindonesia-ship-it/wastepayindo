"use client";

import React, { useState, useEffect, useRef } from "react";
import { QrCode, CheckCircle2, UserCheck, Megaphone, ShieldCheck, Sparkles } from "lucide-react";
import type { LiveActivityItem, LiveActivityPayload } from "@/app/api/public/live-activity/route";

const INITIAL_FALLBACK_ACTIVITIES: LiveActivityItem[] = [
  {
    id: "init-1",
    type: "pembayaran_qris",
    actionTitle: "Bayar Iuran Retribusi",
    actorMasked: "Ibu S***",
    locationMasked: "Warga RT 04 • Kel. Kalibaru",
    highlight: "Rp 40.000",
    badgeLabel: "Lunas QRIS",
    timestamp: new Date().toISOString(),
    relativeTime: "Baru saja",
  },
  {
    id: "init-2",
    type: "pengaduan_selesai",
    actionTitle: "Pengangkutan Selesai",
    actorMasked: "Bpk. B***",
    locationMasked: "Kel. Jatimulya",
    highlight: "Tuntas Ditangani",
    badgeLabel: "Armada Siaga",
    timestamp: new Date().toISOString(),
    relativeTime: "12 mnt lalu",
  },
  {
    id: "init-3",
    type: "warga_baru",
    actionTitle: "Bergabung Langganan TPS 3R",
    actorMasked: "Bpk. H***",
    locationMasked: "Warga RT 03 • Kel. Kalibaru",
    highlight: "Rumah Tangga",
    badgeLabel: "Warga Aktif",
    timestamp: new Date().toISOString(),
    relativeTime: "25 mnt lalu",
  },
  {
    id: "init-4",
    type: "pembayaran_qris",
    actionTitle: "Bayar Iuran Retribusi",
    actorMasked: "Warung B***",
    locationMasked: "Kel. Cilodong",
    highlight: "Rp 100.000",
    badgeLabel: "Lunas QRIS",
    timestamp: new Date().toISOString(),
    relativeTime: "40 mnt lalu",
  },
  {
    id: "init-5",
    type: "warga_baru",
    actionTitle: "Bergabung Langganan TPS 3R",
    actorMasked: "Ibu D***",
    locationMasked: "Warga RT 05 • Kel. Kalibaru",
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
    locationMasked: "Kel. Sukmajaya",
    highlight: "Tuntas Ditangani",
    badgeLabel: "Armada Siaga",
    timestamp: new Date().toISOString(),
    relativeTime: "1 jam lalu",
  },
];

const DEFAULT_HIMBAUAN =
  "Pilah sampah organik & anorganik dari rumah demi kelancaran pengolahan kompos & maggot BSF UPS HERU • Bayar retribusi via QRIS sebelum tgl 10 untuk kepastian operasional armada • Layanan jemput susulan 1x24 jam jika sampah terlewat.";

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
    const interval = setInterval(loadData, 30000); // Polling tiap 30 detik
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // 2. Animasi Rotasi Halus dengan Pause on Hover (4.5s)
  useEffect(() => {
    if (activities.length <= 4 || isPaused) return;

    timerRef.current = setInterval(() => {
      setFade(false);
      setTimeout(() => {
        setStartIndex((prev) => (prev + 1) % activities.length);
        setFade(true);
      }, 300);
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
      className={`relative flex flex-col justify-between overflow-hidden select-none rounded-2xl border border-slate-700/60 bg-gradient-to-b from-slate-900/95 via-[#0B1215]/95 to-slate-950/98 p-4 sm:p-5 text-white shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-all duration-300 ${className}`}
    >
      {/* ── AMBIENT TOP GLOW ACCENT (Dark SaaS Style) ── */}
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-36 bg-emerald-500/15 blur-3xl rounded-full" />
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-emerald-400/30 to-transparent" />

      {/* ── HEADER KARTU ── */}
      <div className="relative z-10 flex items-center justify-between pb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          {/* Dual-ring Pulsing Beacon */}
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.8)]" />
          </span>
          <div>
            <h3 className="font-extrabold text-sm sm:text-[15px] text-slate-100 tracking-tight flex items-center gap-1.5">
              <span>Aktivitas Layanan Terkini</span>
              <Sparkles className="w-3.5 h-3.5 text-emerald-400 opacity-80" />
            </h3>
            <p className="text-[11px] text-slate-400 hidden xs:block">
              Transparansi retribusi & operasional {brandName}
            </p>
          </div>
        </div>

        {/* Live Badge */}
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.15)] shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="tracking-wider uppercase">Live Feed</span>
        </div>
      </div>

      {/* ── BODY: 4 VERTICAL CARDS DENGAN ACTION VERB LENGKAP ── */}
      <div className="relative z-10 my-3 h-[292px] flex flex-col justify-between">
        <div
          className={`space-y-2.5 transition-all duration-300 ease-out ${
            fade ? "opacity-100 translate-y-0" : "opacity-30 -translate-y-1 scale-[0.99]"
          }`}
        >
          {visibleItems.map((item, idx) => {
            if (!item) return null;

            const isPayment = item.type === "pembayaran_qris";
            const isResolved = item.type === "pengaduan_selesai";

            return (
              <div
                key={`${item.id}-${idx}`}
                className="group relative rounded-xl border border-slate-800/80 bg-slate-900/60 p-2.5 sm:p-3 hover:bg-slate-800/60 hover:border-slate-700/80 transition-all duration-200 shadow-sm flex items-center justify-between gap-3 overflow-hidden"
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
                <div className="flex items-center gap-3 min-w-0 pl-1.5">
                  {/* Ikon Aktivitas */}
                  {isPayment ? (
                    <div
                      className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0 shadow-sm"
                      title="Pembayaran Retribusi Terverifikasi"
                    >
                      <QrCode className="w-4 h-4" strokeWidth={2.2} />
                    </div>
                  ) : isResolved ? (
                    <div
                      className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-400 flex items-center justify-center shrink-0 shadow-sm"
                      title="Pengangkutan Sampah Tuntas"
                    >
                      <CheckCircle2 className="w-4 h-4" strokeWidth={2.4} />
                    </div>
                  ) : (
                    <div
                      className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0 shadow-sm"
                      title="Warga Baru Terdaftar"
                    >
                      <UserCheck className="w-4 h-4" strokeWidth={2.2} />
                    </div>
                  )}

                  {/* Teks Informasi: Baris 1 Aksi, Baris 2 Identitas */}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 text-xs sm:text-[13px] leading-snug truncate flex items-center gap-1.5">
                      <span>{item.actionTitle}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
                      <span className="font-medium text-slate-300">{item.actorMasked}</span>
                      <span className="text-slate-600">•</span>
                      <span className="truncate">{item.locationMasked}</span>
                    </div>
                  </div>
                </div>

                {/* Sisi Kanan: Highlight Nominal / Status + Waktu Relatif */}
                <div className="text-right shrink-0">
                  {isPayment ? (
                    <div className="text-xs sm:text-sm font-extrabold font-mono text-emerald-400 tracking-tight">
                      {item.highlight}
                    </div>
                  ) : isResolved ? (
                    <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-500/15 text-teal-300 border border-teal-500/30">
                      {item.highlight}
                    </span>
                  ) : (
                    <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                      {item.highlight}
                    </span>
                  )}
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    {item.relativeTime}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── KOTAK HIMBAUAN & RUNNING TEXT (MARQUEE) ── */}
      <div className="relative z-10 rounded-xl bg-emerald-950/40 border border-emerald-500/30 p-2.5 sm:p-3 flex items-center gap-2.5 overflow-hidden mt-1 shadow-inner">
        {/* Badge Kiri Tetap */}
        <div className="flex items-center gap-1.5 shrink-0 bg-emerald-500/20 px-2.5 py-1 rounded-lg border border-emerald-500/30">
          <Megaphone className="w-3.5 h-3.5 text-emerald-400 shrink-0 animate-pulse" />
          <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-emerald-300">
            Himbauan
          </span>
        </div>

        {/* Running Text Area */}
        <div className="flex-1 overflow-hidden relative select-none">
          <div
            className="whitespace-nowrap inline-flex items-center text-xs text-slate-200 font-medium hover:[animation-play-state:paused]"
            style={{
              animation: "marquee 26s linear infinite",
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
      <div className="relative z-10 pt-2.5 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/90 shrink-0" />
        <span>Privasi Terjaga • Data personal & alamat spesifik disamarkan otomatis</span>
      </div>
    </div>
  );
}
