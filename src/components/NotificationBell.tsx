"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  RefreshCw,
  X,
  ExternalLink,
} from "lucide-react";
import type { NotificationSummaryResponse } from "@/app/api/notifikasi/summary/route";
import { useAdminShellContext } from "@/components/admin/AdminShellContext";
import { useUser } from "@/hooks/useUser";

function waktuLalu(dateString: string): string {
  const now = new Date().getTime();
  const past = new Date(dateString).getTime();
  const diffSec = Math.floor((now - past) / 1000);

  if (diffSec < 60) return "Baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} hari lalu`;
}

export default function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const [summary, setSummary] = useState<NotificationSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const shellContext = useAdminShellContext();
  const { user: fetchedUser } = useUser();
  const role = fetchedUser?.role || shellContext?.initialUser?.role || "";
  const isCore = shellContext?.isCore ?? false;
  const isPetugas = role === "petugas";
  const canPollSummary = role === "superadmin" || role === "admin";

  const fetchSummary = useCallback(async (isManual = false) => {
    if (!canPollSummary) {
      setLoading(false);
      return;
    }
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch("/api/notifikasi/summary", { cache: "no-store" });
      if (res.ok) {
        const data: NotificationSummaryResponse = await res.json();
        setSummary(data);
      }
    } catch (err) {
      console.error("Gagal mengambil notifikasi:", err);
    } finally {
      setLoading(false);
      if (isManual) setRefreshing(false);
    }
  }, [canPollSummary]);

  // Polling otomatis setiap 30 detik (hanya saat tab aktif dan role admin/superadmin)
  useEffect(() => {
    if (!canPollSummary) {
      setLoading(false);
      return;
    }
    fetchSummary();

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchSummary();
      }
    }, 30000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchSummary();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [fetchSummary, canPollSummary]);

  // Click outside & Escape key listeners
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const totalCount = summary?.totalCount || 0;
  const counts = summary?.counts || { pembayaran: 0, pendaftaran: 0, komplain: 0 };
  const items = summary?.items || [];

  if (!canPollSummary) {
    return null;
  }

  return (
    <div className="relative" ref={containerRef}>
      {/* Tombol Lonceng */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label={`Notifikasi pending (${totalCount})`}
        className={`relative w-10 h-10 md:w-9 md:h-9 rounded-full border transition-all flex items-center justify-center shrink-0 ${
          isOpen
            ? "bg-[var(--em-accent-soft)] border-[var(--em-accent-text)]/40 text-[var(--em-accent-text)]"
            : "bg-[var(--em-card-2)] hover:bg-[var(--em-well)] border-[var(--em-line-2)] text-[var(--em-ink-2)]"
        }`}
      >
        <Bell className="w-4 h-4" />

        {/* Badge Hitungan Merah / Animasi Ping */}
        {totalCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 w-4">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ff5b1f] opacity-75" />
            <span className="relative inline-flex rounded-full h-4 w-4 bg-[#ff5b1f] text-[#1a0d06] font-bold text-[9px] items-center justify-center shadow-sm">
              {totalCount > 9 ? "9+" : totalCount}
            </span>
          </span>
        )}
      </button>

      {/* Panel Dropdown Notifikasi */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[calc(100vw-24px)] bg-[var(--em-card)] border border-[var(--em-line-2)] rounded-2xl shadow-2xl z-50 text-[var(--em-ink)] flex flex-col max-h-[85vh] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          {/* Header Panel */}
          <div className="bg-[#131211] dark:bg-[#0c0c0b] text-[#f3f2f1] px-4 py-3.5 flex items-center justify-between border-b border-[#363430]">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-wide">
                Notifikasi Butuh Aksi
              </span>
              {totalCount > 0 && (
                <span className="bg-[#ff5b1f] text-[#1a0d06] text-xs font-bold px-2 py-0.5 rounded-full">
                  {totalCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => fetchSummary(true)}
                disabled={refreshing}
                title="Segarkan data"
                aria-label="Segarkan notifikasi"
                className="p-1.5 hover:bg-[#2a2825] text-[#b7b3ae] hover:text-[#f3f2f1] rounded-lg transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-[#ff5b1f]" : ""}`} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Tutup panel"
                className="p-1.5 hover:bg-[#2a2825] text-[#b7b3ae] hover:text-[#f3f2f1] rounded-lg transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Tab Kategori / Ringkasan Angka */}
          <div className={`grid gap-2 p-3 bg-[var(--em-well)] border-b border-[var(--em-line)] text-xs ${isCore ? "grid-cols-1" : isPetugas ? "grid-cols-2" : "grid-cols-3"}`}>
            {isCore ? (
              <Link
                href="/tenants"
                onClick={() => setIsOpen(false)}
                className="p-2 bg-[var(--em-card)] rounded-xl border border-[var(--em-line)] flex items-center justify-between px-3 hover:border-[var(--em-accent-text)] transition-all"
              >
                <span className="text-[var(--em-muted)] text-[11px] font-medium">Pendaftaran Mitra Baru</span>
                <span className="text-base font-bold text-[var(--em-accent-text)] tabular-nums">{totalCount}</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/tagihan"
                  onClick={() => setIsOpen(false)}
                  className="p-2 bg-[var(--em-card)] rounded-xl border border-[var(--em-line)] flex flex-col items-center justify-center hover:border-[var(--em-warn)] transition-all"
                >
                  <span className="text-[var(--em-muted)] text-[11px] font-medium">Bayar Pending</span>
                  <span className="text-base font-bold text-[var(--em-warn)] mt-0.5 tabular-nums">{counts.pembayaran}</span>
                </Link>
                {!isPetugas && (
                  <Link
                    href="/pelanggan?status=calon"
                    onClick={() => setIsOpen(false)}
                    className="p-2 bg-[var(--em-card)] rounded-xl border border-[var(--em-line)] flex flex-col items-center justify-center hover:border-[var(--em-info)] transition-all"
                  >
                    <span className="text-[var(--em-muted)] text-[11px] font-medium">Calon Warga</span>
                    <span className="text-base font-bold text-[var(--em-info)] mt-0.5 tabular-nums">{counts.pendaftaran}</span>
                  </Link>
                )}
                <Link
                  href="/komplain"
                  onClick={() => setIsOpen(false)}
                  className="p-2 bg-[var(--em-card)] rounded-xl border border-[var(--em-line)] flex flex-col items-center justify-center hover:border-[var(--em-bad)] transition-all"
                >
                  <span className="text-[var(--em-muted)] text-[11px] font-medium">Komplain Baru</span>
                  <span className="text-base font-bold text-[var(--em-bad)] mt-0.5 tabular-nums">{counts.komplain}</span>
                </Link>
              </>
            )}
          </div>

          {/* Daftar Notifikasi */}
          <div className="overflow-y-auto flex-1 divide-y divide-[var(--em-line)]">
            {loading ? (
              <div className="p-8 text-center text-xs font-medium text-[var(--em-muted)] flex flex-col items-center gap-2">
                <RefreshCw className="w-5 h-5 animate-spin text-[var(--em-accent-text)]" />
                Memuat notifikasi...
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center flex flex-col items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-[var(--em-good-soft)] border border-[var(--em-line)] flex items-center justify-center text-[var(--em-good)]">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-bold text-sm text-[var(--em-ink)]">Semua Tugas Beres!</p>
                  <p className="text-xs text-[var(--em-muted)] mt-0.5">
                    Tidak ada pembayaran pending, pendaftaran baru, atau komplain tertunda.
                  </p>
                </div>
              </div>
            ) : (
              items.map((item) => (
                <Link
                  key={item.id}
                  href={isCore ? "/tenants" : isPetugas && item.link.startsWith("/pelanggan") ? "/survei" : item.link}
                  onClick={() => setIsOpen(false)}
                  className="p-3.5 block hover:bg-[var(--em-well)] transition-colors group"
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        item.category === "pembayaran"
                          ? "bg-[var(--em-warn-soft)] text-[var(--em-warn)]"
                          : item.category === "pendaftaran"
                          ? "bg-[var(--em-info-soft)] text-[var(--em-info)]"
                          : "bg-[var(--em-bad-soft)] text-[var(--em-bad)]"
                      }`}
                    >
                      {item.badge}
                    </span>
                    <span className="text-xs text-[var(--em-muted)]">
                      {waktuLalu(item.time)}
                    </span>
                  </div>
                  <h4 className="text-xs font-bold text-[var(--em-ink)] group-hover:text-[var(--em-accent-text)] transition-colors flex items-center justify-between">
                    {item.title}
                    <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 text-[var(--em-muted)] transition-opacity" />
                  </h4>
                  <p className="text-xs text-[var(--em-muted)] font-normal line-clamp-2 mt-0.5">
                    {item.desc}
                  </p>
                </Link>
              ))
            )}
          </div>

          {/* Footer Panel */}
          <div className="p-3 bg-[var(--em-well)] border-t border-[var(--em-line)] flex items-center justify-between text-xs">
            <Link
              href={isCore ? "/tenants" : isPetugas ? "/komplain" : "/notifikasi"}
              onClick={() => setIsOpen(false)}
              className="hover:underline flex items-center gap-1.5 text-[var(--em-accent-text)] font-semibold transition-colors"
            >
              {isCore ? "Kelola Mitra & Pendaftar →" : isPetugas ? "Lihat Daftar Komplain →" : "Buka Pusat Pesan & Blast WA →"}
            </Link>
            <span className="text-[var(--em-muted)] text-xs">Auto-refresh: 30s</span>
          </div>
        </div>
      )}
    </div>
  );
}
