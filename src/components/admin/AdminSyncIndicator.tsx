"use client";

import { useState } from "react";
import { useOfflineSync } from "@/lib/use-offline-sync";
import ClientPortal from "@/components/ui/ClientPortal";
import {
  HardDriveDownload,
  RefreshCw,
  Wifi,
  WifiOff,
  CheckCircle2,
  Trash2,
  Database,
  X,
} from "lucide-react";

export default function AdminSyncIndicator() {
  const [modalOpen, setModalOpen] = useState(false);
  const {
    isOnline,
    isSyncing,
    lastSync,
    totalPelanggan,
    isOfflineReady,
    lastMessage,
    downloadMaster,
    syncDelta,
    clearCache,
  } = useOfflineSync();

  const formatLastSync = (isoString: string | null) => {
    if (!isoString) return "Belum pernah sinkron";
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return isoString;
    }
  };

  return (
    <>
      {/* ── Compact Badge di Topbar ── */}
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        className={`h-9 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium transition-colors border shadow-sm select-none shrink-0 whitespace-nowrap ${
          !isOnline
            ? "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800"
            : isOfflineReady
            ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-950/60"
            : "bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-950/60"
        }`}
        title="Penyimpanan Data Lokal di HP"
      >
        {isSyncing ? (
          <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
        ) : !isOnline ? (
          <WifiOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
        ) : isOfflineReady ? (
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
        ) : (
          <HardDriveDownload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
        )}

        <span className="hidden sm:inline whitespace-nowrap">
          {isSyncing
            ? "Sinkron..."
            : !isOnline
            ? "Offline (HP)"
            : isOfflineReady
            ? `HP Sync (${totalPelanggan})`
            : "Simpan ke HP"}
        </span>
        <span className="sm:hidden text-xs whitespace-nowrap">
          {isSyncing ? "Sync" : !isOnline ? "Offline" : isOfflineReady ? "HP" : "Cache"}
        </span>
      </button>

      {/* ── Modal Pengaturan Offline & Sinkronisasi ── */}
      {modalOpen && (
        <ClientPortal onClose={() => setModalOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pengaturan Penyimpanan Data Offline"
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="bg-white dark:bg-zinc-900 rounded-xl max-w-md w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden text-slate-800 dark:text-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/80 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-zinc-100 text-sm">
                    Penyimpanan Data di HP (Offline)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Akses cepat 0 detik tanpa tarik ulang Supabase
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup dialog penyimpanan data offline"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-200/50 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 text-xs flex-1 min-h-0 overflow-y-auto">
              {/* Status Ringkasan */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-zinc-800">
                  <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium block">
                    Koneksi Server
                  </span>
                  <div className="flex items-center gap-1.5 mt-1 font-bold">
                    {isOnline ? (
                      <>
                        <Wifi className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span className="text-emerald-700 dark:text-emerald-400">Online</span>
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                        <span className="text-amber-700 dark:text-amber-400">Offline</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-zinc-800">
                  <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium block">
                    Tersimpan di Memori HP
                  </span>
                  <div className="flex items-center gap-1.5 mt-1 font-bold text-slate-800 dark:text-zinc-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>{totalPelanggan} Pelanggan</span>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-zinc-800 flex items-center justify-between">
                <div>
                  <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium block">
                    Terakhir Sinkronisasi
                  </span>
                  <span className="font-semibold text-slate-700 dark:text-zinc-300">
                    {formatLastSync(lastSync)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium block">
                    Metode Update
                  </span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Delta Sync (Otomatis)
                  </span>
                </div>
              </div>

              {/* Status Message */}
              {lastMessage && (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-medium">
                  {lastMessage}
                </div>
              )}

              {/* Tombol Aksi */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={isSyncing || !isOnline}
                  onClick={syncDelta}
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 shadow-sm"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`}
                  />
                  <span>
                    {isSyncing ? "Sedang Menyinkronkan..." : "Sinkron Perubahan Baru (Delta)"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSyncing || !isOnline}
                  onClick={downloadMaster}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
                >
                  <HardDriveDownload className="w-4 h-4 text-slate-600 dark:text-zinc-400" />
                  <span>Unduh Ulang Seluruh Data Master</span>
                </button>

                {isOfflineReady && (
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={clearCache}
                    className="w-full py-2 px-3 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Bersihkan Cache Memori HP</span>
                  </button>
                )}
              </div>
            </div>

            {/* Modal Footer Note */}
            <div className="px-5 py-3 bg-slate-50 dark:bg-zinc-950/80 border-t border-slate-100 dark:border-zinc-800 text-xs text-slate-500 dark:text-zinc-400 leading-relaxed shrink-0">
              💡 <b>Tips</b>: Data yang tersimpan di HP memungkinkan Admin mencari pelanggan &amp; memeriksa data tanpa koneksi internet serta hemat kuota 99%.
            </div>
          </div>
        </div>
        </ClientPortal>
      )}
    </>
  );
}
