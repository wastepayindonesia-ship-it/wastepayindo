"use client";

import { useState, useEffect } from "react";
import {
  Wallet,
  Banknote,
  QrCode,
  Clock,
  CheckCircle2,
  AlertTriangle,
  X,
  ArrowDownToLine,
  Calendar,
} from "lucide-react";
import type {
  DriverPendingSetoranGroup,
  PickupCashRegisterSummary,
} from "@/lib/pickup-helpers";
import { useToast } from "@/components/Toast";

export type DatePreset = "hari_ini" | "7_hari" | "bulan_ini" | "semua" | "custom";

interface CashRegisterPanelProps {
  summary: PickupCashRegisterSummary | null;
  datePreset: DatePreset;
  dateFrom: string;
  dateTo: string;
  onSelectPreset: (preset: DatePreset) => void;
  onChangeCustomRange: (from: string, to: string) => void;
  onSettled: () => void;
}

export default function CashRegisterPanel({
  summary,
  datePreset,
  dateFrom,
  dateTo,
  onSelectPreset,
  onChangeCustomRange,
  onSettled,
}: CashRegisterPanelProps) {
  const { showToast } = useToast();
  const [showSetorModal, setShowSetorModal] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<DriverPendingSetoranGroup | null>(null);
  const [setorNote, setSetorNote] = useState("");
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    if (!showSetorModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowSetorModal(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showSetorModal]);

  const openSetorForGroup = (group: DriverPendingSetoranGroup) => {
    setSelectedGroup(group);
    setSetorNote("");
    setShowSetorModal(true);
  };

  const handleConfirmSetor = async () => {
    if (!selectedGroup || selectedGroup.orderIds.length === 0) return;
    setSettling(true);
    try {
      const res = await fetch("/api/admin/pickup/orders/setor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderIds: selectedGroup.orderIds,
          catatan: setorNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        showToast(json.message || "Setoran COD berhasil diverifikasi ke laci kasir", "success");
        setShowSetorModal(false);
        setSelectedGroup(null);
        onSettled();
      } else {
        showToast(json.error || "Gagal memverifikasi setoran COD", "error");
      }
    } catch {
      showToast("Gagal menghubungi server saat verifikasi setoran", "error");
    } finally {
      setSettling(false);
    }
  };

  const pendingDrivers = summary?.driverPendingSetoran ?? [];

  return (
    <section className="bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-600/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              Cash Register &amp; Laci Kasir Pickup
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Pemisahan realisasi tunai masuk laci, COD di driver, non-tunai, piutang, dan order batal (terhubung ke Rekonsiliasi Harian).
            </p>
          </div>
        </div>

        {/* Period Filter */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "hari_ini", label: "Hari Ini" },
              { id: "7_hari", label: "7 Hari" },
              { id: "bulan_ini", label: "Bulan Ini" },
              { id: "semua", label: "Semua Periode" },
              { id: "custom", label: "Custom" },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPreset(p.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                datePreset === p.id
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {datePreset === "custom" && (
        <div className="flex flex-wrap items-center gap-2 bg-slate-50 dark:bg-zinc-800/50 p-3 rounded-xl border border-slate-200/70 dark:border-zinc-800 text-xs">
          <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
          <span className="font-semibold text-slate-600 dark:text-zinc-300">Jadwal Jemput:</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => onChangeCustomRange(e.target.value, dateTo)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-slate-900 dark:text-white"
          />
          <span className="text-slate-400">s/d</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => onChangeCustomRange(dateFrom, e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-slate-900 dark:text-white"
          />
        </div>
      )}

      {/* 5 Cash Register Breakdown Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* 1. Tunai di Laci Kasir */}
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
            <span>Tunai di Laci Kasir</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-lg font-black text-emerald-900 dark:text-emerald-200 mt-1 tabular-nums">
            Rp {(summary?.tunaiDiLaciKasir ?? 0).toLocaleString("id-ID")}
          </p>
          <p className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
            COD disetor &amp; tunai loket terverifikasi
          </p>
        </div>

        {/* 2. COD di Driver (Belum Setor) */}
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-800 dark:text-amber-300">
            <span>COD di Driver</span>
            <Banknote className="w-4 h-4" />
          </div>
          <p className="text-lg font-black text-amber-900 dark:text-amber-200 mt-1 tabular-nums">
            Rp {(summary?.tunaiDiDriverBelumSetor ?? 0).toLocaleString("id-ID")}
          </p>
          <p className="text-[10px] text-amber-700/80 dark:text-amber-400/80 mt-0.5">
            {pendingDrivers.length > 0
              ? `${pendingDrivers.length} driver belum setor ke kasir`
              : "Semua COD sudah disetor"}
          </p>
        </div>

        {/* 3. Non-Tunai (QRIS / Transfer) */}
        <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/50 dark:bg-sky-950/20 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-sky-800 dark:text-sky-300">
            <span>Non-Tunai (QRIS/TF)</span>
            <QrCode className="w-4 h-4" />
          </div>
          <p className="text-lg font-black text-sky-900 dark:text-sky-200 mt-1 tabular-nums">
            Rp {(summary?.totalNonTunai ?? 0).toLocaleString("id-ID")}
          </p>
          <p className="text-[10px] text-sky-700/80 dark:text-sky-400/80 mt-0.5">
            Pembayaran digital lunas
          </p>
        </div>

        {/* 4. Piutang Belum Bayar */}
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-800/40 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-zinc-300">
            <span>Piutang (Belum Bayar)</span>
            <Clock className="w-4 h-4 text-slate-500" />
          </div>
          <p className="text-lg font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            Rp {(summary?.totalPiutang ?? 0).toLocaleString("id-ID")}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">
            {summary?.counts.belumBayar ?? 0} order aktif belum lunas
          </p>
        </div>

        {/* 5. Audit Selisih & Batal */}
        <div className="rounded-xl border border-rose-200/70 dark:border-rose-900/50 bg-rose-50/30 dark:bg-rose-950/10 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-rose-800 dark:text-rose-300">
            <span>Batal &amp; Selisih Tarif</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className="text-sm font-black text-rose-700 dark:text-rose-300 mt-1 tabular-nums">
            Batal: Rp {(summary?.nilaiDibatalkan ?? 0).toLocaleString("id-ID")}
          </p>
          <p className="text-[10px] text-slate-600 dark:text-zinc-400 mt-1 tabular-nums">
            Selisih Final vs Est:{" "}
            <strong
              className={
                (summary?.selisihPenyesuaianTarif ?? 0) >= 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }
            >
              {(summary?.selisihPenyesuaianTarif ?? 0) >= 0 ? "+" : ""}
              Rp {(summary?.selisihPenyesuaianTarif ?? 0).toLocaleString("id-ID")}
            </strong>
          </p>
        </div>
      </div>

      {/* Pending COD Driver Handover Bar */}
      {pendingDrivers.length > 0 && (
        <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <ArrowDownToLine className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              Antrean Setoran Tunai/COD ke Laci Kasir:
            </span>
            <span className="text-[11px] font-black text-amber-900 dark:text-amber-200 tabular-nums">
              Total Rp {(summary?.tunaiDiDriverBelumSetor ?? 0).toLocaleString("id-ID")}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {pendingDrivers.map((grp) => (
              <button
                key={grp.petugasId ?? "unassigned"}
                type="button"
                onClick={() => openSetorForGroup(grp)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 text-xs font-bold text-slate-800 dark:text-zinc-100 shadow-sm transition-all active:scale-95"
              >
                <span>{grp.petugasNama}</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 text-[10px] font-mono">
                  {grp.orderCount} order · Rp {grp.totalNominal.toLocaleString("id-ID")}
                </span>
                <span className="text-emerald-700 dark:text-emerald-400 text-[11px] underline">
                  Terima Setoran
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Setoran COD */}
      {showSetorModal && selectedGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-zinc-800">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 block">
                  Verifikasi Laci Kasir
                </span>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Terima Setoran COD Driver
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSetorModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 dark:bg-zinc-800/60 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-zinc-400">Petugas / Driver:</span>
                <span className="font-bold text-slate-900 dark:text-white">{selectedGroup.petugasNama}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-zinc-400">Jumlah Transaksi:</span>
                <span className="font-bold text-slate-900 dark:text-white">{selectedGroup.orderCount} order</span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-zinc-700">
                <span className="font-bold text-slate-700 dark:text-zinc-300">Total Uang Tunai Disetor:</span>
                <span className="text-base font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                  Rp {selectedGroup.totalNominal.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="pt-1">
                <span className="text-[10px] text-slate-400 block mb-1">Nomor Order:</span>
                <div className="flex flex-wrap gap-1">
                  {selectedGroup.noOrders.map((no) => (
                    <span
                      key={no}
                      className="px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 font-mono text-[10px] text-slate-700 dark:text-zinc-300"
                    >
                      {no}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                Catatan Kasir (Opsional)
              </label>
              <input
                type="text"
                value={setorNote}
                onChange={(e) => setSetorNote(e.target.value)}
                placeholder="Contoh: Diterima tunai lengkap shift sore..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setShowSetorModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={settling}
                onClick={handleConfirmSetor}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm disabled:opacity-50 active:scale-95 transition-all"
              >
                {settling ? "Memproses..." : "Konfirmasi Masuk Laci Kasir"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
