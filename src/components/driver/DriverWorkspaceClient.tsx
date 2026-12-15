"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Truck,
  CheckCircle2,
  XCircle,
  Clock,
  Camera,
  LogOut,
  Search,
  Recycle,
  MessageSquareWarning,
  MapPin,
} from "lucide-react";
import { DemoModeBadge } from "@/components/admin/DemoModeBadge";

export interface DriverTaskItem {
  id: number;
  status: string;
  catatan: string | null;
  pelanggan: {
    kodePelanggan: string;
    alamat: string;
    patokanLokasi: string | null;
  };
}

export interface DriverWorkspaceData {
  driverName: string;
  vehicle: { nama: string; platNomor: string | null; jenis: string; kapasitas: number | null } | null;
  route: { nama: string; hari: string; jam: string | null } | null;
  attendance: { status: string; waktuMasuk: string | null; waktuSelesai: string | null } | null;
  tasks: DriverTaskItem[];
  complaints: Array<{ id: number; jenis: string; deskripsi: string; status: string; kodePelanggan: string; alamat: string }>;
  processingSummary: {
    completedCount: number;
    totalVolumeM3: number;
    totalBeratKg: number;
    destinationName: string;
  };
}

export function DriverWorkspaceClient({ data }: { data: DriverWorkspaceData }) {
  const router = useRouter();
  const [tab, setTab] = useState<"tugas" | "komplain" | "olah">("tugas");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [photoMarkers, setPhotoMarkers] = useState<Record<number, boolean>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const filteredTasks = data.tasks.filter((t) => {
    const hay = `${t.pelanggan.kodePelanggan} ${t.pelanggan.alamat} ${t.pelanggan.patokanLokasi || ""}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

  const totalTasks = data.tasks.length;
  const doneCount = data.tasks.filter((t) => t.status !== "terjadwal").length;
  const progressPct = totalTasks > 0 ? Math.round((doneCount / totalTasks) * 100) : 0;

  async function reportTask(task: DriverTaskItem, status: "diambil" | "kosong" | "tidak_diangkut") {
    setBusyId(task.id);
    setFeedback(null);
    const hasPhotoMarker = Boolean(photoMarkers[task.id]);
    const customNote = notes[task.id]?.trim();
    const catatan = [customNote, hasPhotoMarker ? "[Penanda Foto Simulasi Demo]" : ""].filter(Boolean).join(" ").trim();
    try {
      const res = await fetch("/api/pengangkutan/lapor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kodePelanggan: task.pelanggan.kodePelanggan,
          status,
          ...(catatan ? { catatan } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Laporan pengangkutan tidak dapat disimpan." });
      } else {
        setFeedback({ type: "ok", text: `Titik ${task.pelanggan.kodePelanggan} diperbarui (${status}).` });
        router.refresh();
      }
    } catch {
      setFeedback({ type: "err", text: "Gagal mengirim laporan lapangan." });
    } finally {
      setBusyId(null);
    }
  }

  async function handleAbsensi(action: "masuk" | "selesai") {
    setBusyId(-1);
    setFeedback(null);
    try {
      const res = await fetch("/api/absensi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, latitude: -6.4321, longitude: 106.8352 }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Absensi gagal dicatat." });
      } else {
        setFeedback({ type: "ok", text: action === "masuk" ? "Absen masuk shift tercatat." : "Absen selesai shift tercatat." });
        router.refresh();
      }
    } catch {
      setFeedback({ type: "err", text: "Kesalahan jaringan saat absensi." });
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.replace("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 pb-20 font-sans">
      {/* Top Emerald/Obsidian Driver Header */}
      <header className="bg-[#131211] text-[#f3f2f1] px-4 py-4 shadow-md">
        <div className="mx-auto max-w-3xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold truncate">{data.driverName}</h1>
                <DemoModeBadge />
              </div>
              <p className="text-xs text-zinc-400 truncate">
                {data.vehicle ? `${data.vehicle.nama} (${data.vehicle.platNomor || "-"})` : "Armada Lapangan"} ·{" "}
                {data.route ? data.route.nama : "Rute Hari Ini"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#363430] bg-[#201f1d] hover:bg-[#2a2825] px-3 py-2 text-xs font-semibold text-zinc-200"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-5 space-y-5">
        {/* Shift & Progress Card */}
        <section className="rounded-2xl bg-gradient-to-br from-emerald-800 to-emerald-950 text-white p-5 shadow-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-emerald-200 font-semibold uppercase tracking-wider">Progres Kartu Kontrol Hari Ini</p>
              <p className="text-2xl font-extrabold font-mono mt-1">
                {doneCount} / {totalTasks} Titik ({progressPct}%)
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!data.attendance?.waktuMasuk ? (
                <button
                  type="button"
                  disabled={busyId === -1}
                  onClick={() => void handleAbsensi("masuk")}
                  className="rounded-xl bg-white text-emerald-900 px-3.5 py-2 text-xs font-bold hover:bg-emerald-50 disabled:opacity-50"
                >
                  Absen Masuk Shift
                </button>
              ) : !data.attendance?.waktuSelesai ? (
                <button
                  type="button"
                  disabled={busyId === -1}
                  onClick={() => void handleAbsensi("selesai")}
                  className="rounded-xl bg-amber-400 text-slate-950 px-3.5 py-2 text-xs font-bold hover:bg-amber-300 disabled:opacity-50"
                >
                  Selesai Shift
                </button>
              ) : (
                <span className="rounded-xl bg-emerald-700/70 px-3 py-2 text-xs font-bold">Shift Selesai</span>
              )}
            </div>
          </div>
          <div className="h-2.5 w-full rounded-full bg-emerald-950/70 overflow-hidden">
            <div className="h-full bg-emerald-400 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </section>

        {feedback && (
          <div
            role={feedback.type === "err" ? "alert" : "status"}
            className={`rounded-xl border px-4 py-3 text-sm font-medium ${
              feedback.type === "err"
                ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setTab("tugas")}
            className={`rounded-xl py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5 min-h-11 ${
              tab === "tugas"
                ? "bg-emerald-700 text-white"
                : "bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300"
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Tugas ({totalTasks})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("komplain")}
            className={`rounded-xl py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5 min-h-11 ${
              tab === "komplain"
                ? "bg-emerald-700 text-white"
                : "bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300"
            }`}
          >
            <MessageSquareWarning className="w-4 h-4" />
            <span>Komplain ({data.complaints.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("olah")}
            className={`rounded-xl py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5 min-h-11 ${
              tab === "olah"
                ? "bg-emerald-700 text-white"
                : "bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300"
            }`}
          >
            <Recycle className="w-4 h-4" />
            <span>Setor TPST</span>
          </button>
        </div>

        {tab === "tugas" && (
          <div className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari kode rumah atau alamat titik angkut..."
                className="w-full rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 pl-9 pr-3 py-2.5 text-sm outline-none focus:border-emerald-600"
              />
            </div>

            {filteredTasks.length === 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center text-sm text-slate-500">
                Tidak ada tugas angkut aktif yang cocok.
              </div>
            )}

            <div className="space-y-3">
              {filteredTasks.map((task) => (
                <article
                  key={task.id}
                  className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                        {task.pelanggan.kodePelanggan}
                      </h2>
                      <p className="text-sm font-medium text-slate-800 dark:text-zinc-200 mt-0.5">{task.pelanggan.alamat}</p>
                      {task.pelanggan.patokanLokasi && (
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{task.pelanggan.patokanLokasi}</p>
                      )}
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold shrink-0 ${
                        task.status === "diambil"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : task.status === "tidak_diangkut"
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : task.status === "kosong"
                          ? "bg-slate-500/15 text-slate-600 dark:text-zinc-300"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {task.status}
                    </span>
                  </div>

                  {task.status === "terjadwal" ? (
                    <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-zinc-800">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Catatan lapangan (opsional)..."
                          value={notes[task.id] ?? ""}
                          onChange={(e) => setNotes((prev) => ({ ...prev, [task.id]: e.target.value }))}
                          className="flex-1 min-w-[160px] rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotoMarkers((prev) => ({ ...prev, [task.id]: !prev[task.id] }))}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                            photoMarkers[task.id]
                              ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300"
                          }`}
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>{photoMarkers[task.id] ? "Bukti Simulasi ✓" : "Tandai Bukti"}</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === task.id}
                          onClick={() => void reportTask(task, "diambil")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white min-h-10 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Selesai diangkut</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === task.id}
                          onClick={() => void reportTask(task, "kosong")}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-zinc-700 px-3.5 py-2 text-xs font-bold min-h-10 disabled:opacity-50"
                        >
                          <Clock className="w-4 h-4" />
                          <span>Sampah kosong</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === task.id}
                          onClick={() => void reportTask(task, "tidak_diangkut")}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3.5 py-2 text-xs font-bold min-h-10 disabled:opacity-50"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Tidak dapat diangkut</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    task.catatan && <p className="text-xs text-slate-500 dark:text-zinc-400">Catatan: {task.catatan}</p>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}

        {tab === "komplain" && (
          <div className="space-y-3">
            {data.complaints.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center text-sm text-slate-500">
                Tidak ada komplain terkait area rute Anda.
              </div>
            ) : (
              data.complaints.map((c) => (
                <article key={c.id} className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">{c.kodePelanggan}</span>
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">{c.status}</span>
                  </div>
                  <p className="text-xs text-slate-500">{c.alamat}</p>
                  <p className="text-sm text-slate-800 dark:text-zinc-200">{c.deskripsi}</p>
                </article>
              ))
            )}
          </div>
        )}

        {tab === "olah" && (
          <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
            <h2 className="text-base font-bold">Ringkasan Muatan &amp; Setoran Pengolahan</h2>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3">
                <dt className="text-xs text-slate-500">Titik Diangkut</dt>
                <dd className="text-xl font-extrabold font-mono mt-1">{data.processingSummary.completedCount} titik</dd>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3">
                <dt className="text-xs text-slate-500">Estimasi Berat</dt>
                <dd className="text-xl font-extrabold font-mono mt-1">{data.processingSummary.totalBeratKg} kg</dd>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3">
                <dt className="text-xs text-slate-500">Tujuan Olah</dt>
                <dd className="text-sm font-bold mt-1">{data.processingSummary.destinationName}</dd>
              </div>
            </dl>
          </section>
        )}
      </main>
    </div>
  );
}
