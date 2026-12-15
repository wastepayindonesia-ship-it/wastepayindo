"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import {
  attemptBoundedChunkReload,
  clearChunkReloadGuard,
  isChunkLoadError,
} from "@/lib/chunk-error";

const ADMIN_CHUNK_RELOAD_KEY = "wastepay_admin_chunk_reloaded";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isChunkError = isChunkLoadError(error);

  useEffect(() => {
    console.error("Admin Page Error:", error);
    if (isChunkError) {
      attemptBoundedChunkReload(ADMIN_CHUNK_RELOAD_KEY);
    }
  }, [error, isChunkError]);

  const handleRetry = () => {
    clearChunkReloadGuard(ADMIN_CHUNK_RELOAD_KEY);
    if (isChunkError && typeof window !== "undefined") {
      window.location.reload();
      return;
    }
    reset();
  };

  return (
    <div className="p-6 md:p-8 bg-white rounded-3xl border border-slate-200/80 shadow-sm">
      <div className="flex items-center gap-3.5 mb-6">
        <div className="w-11 h-11 bg-rose-50 text-rose-600 border border-rose-200 rounded-2xl flex items-center justify-center font-bold shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-rose-600">
            {isChunkError ? "Pembaruan Versi Sistem" : "Error Modul Admin"}
          </div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isChunkError ? "Versi Baru Tersedia" : "Gagal Memuat Halaman Ini"}
          </h2>
        </div>
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 mb-6 font-mono text-xs space-y-2">
        {error.digest && (
          <div className="flex justify-between border-b border-slate-200 pb-2">
            <span className="text-slate-500 font-bold uppercase">Kode Error:</span>
            <span className="font-bold text-rose-600 bg-white px-2 py-0.5 rounded border border-slate-200">
              {error.digest}
            </span>
          </div>
        )}
        <div className="text-slate-700 break-words">
          {isChunkError
            ? "Aplikasi telah diperbarui ke versi baru di server. Silakan muat ulang untuk memperbarui cache."
            : error.message || "Terjadi kendala saat mengambil data modul dari server."}
        </div>
      </div>

      <div className="flex gap-3">
        <button
          onClick={handleRetry}
          className="py-2.5 px-5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" /> {isChunkError ? "Perbarui & Muat Ulang" : "Coba Lagi"}
        </button>
      </div>
    </div>
  );
}
