"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Truck,
  ClipboardCheck,
  Route as RouteIcon,
  MessageSquareWarning,
  Building2,
  Recycle,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  MapPin,
  Users,
} from "lucide-react";

export interface OperationalWorkspaceData {
  estate: { id: number; kode: string; nama: string; alamat: string | null; kecamatan: string | null } | null;
  tasks: Array<{
    id: number;
    status: string;
    tanggal: string;
    berat: number | null;
    volume: number | null;
    jenisSampah: string | null;
    catatan: string | null;
    petugasId: number | null;
    kendaraanId: number | null;
    tpaId: number | null;
    pelanggan: { kodePelanggan: string; nama: string; alamat: string; patokanLokasi: string | null };
    petugas: { id: number; nama: string } | null;
    kendaraan: { id: number; nama: string; platNomor: string | null } | null;
    tpa: { id: number; nama: string } | null;
  }>;
  vehicles: Array<{ id: number; nama: string; platNomor: string | null; jenis: string; kapasitas: number | null; aktif: boolean; petugasNama: string | null }>;
  drivers: Array<{ id: number; nama: string; jabatan: string | null; aktif: boolean }>;
  routes: Array<{ id: number; nama: string; hari: string; jam: string | null; aktif: boolean; petugasNama: string | null; kendaraanNama: string | null }>;
  complaints: Array<{ id: number; jenis: string; deskripsi: string; status: string; tanggapan: string | null; createdAt: string; kodePelanggan: string; alamat: string }>;
  transits: Array<{ id: number; nama: string; alamat: string | null; aktif: boolean; catatan: string | null }>;
  tpas: Array<{ id: number; nama: string; kota: string | null; jarak: number | null; aktif: boolean }>;
  houses: Array<{ id: number; kode: string; alamat: string | null; status: string; areaNama: string | null }>;
}

type TabKey = "kontrol" | "armada" | "rute" | "komplain" | "estate";

export function OperationalWorkspaceClient({ data }: { data: OperationalWorkspaceData }) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("kontrol");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("semua");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [tanggapanMap, setTanggapanMap] = useState<Record<number, string>>({});

  const filteredTasks = data.tasks.filter((t) => {
    const matchStatus = statusFilter === "semua" || t.status === statusFilter;
    const hay = `${t.pelanggan.kodePelanggan} ${t.pelanggan.nama} ${t.pelanggan.alamat}`.toLowerCase();
    return matchStatus && hay.includes(query.trim().toLowerCase());
  });

  const selesaiCount = data.tasks.filter((t) => t.status === "diambil").length;
  const terjadwalCount = data.tasks.filter((t) => t.status === "terjadwal").length;
  const totalBeratKg = Math.round(data.tasks.reduce((s, t) => s + Number(t.berat ?? 0), 0));
  const openComplaints = data.complaints.filter((c) => c.status !== "selesai").length;

  async function postAction(payload: Record<string, unknown>, lockId: number, successMsg: string) {
    setBusyId(lockId);
    setFeedback(null);
    try {
      const res = await fetch("/api/operasional/tugas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Aksi operasional ditolak." });
      } else {
        setFeedback({ type: "ok", text: successMsg });
        router.refresh();
      }
    } catch {
      setFeedback({ type: "err", text: "Kesalahan jaringan saat menyimpan aksi operasional." });
    } finally {
      setBusyId(null);
    }
  }

  const tabs: Array<{ key: TabKey; label: string; icon: typeof ClipboardCheck }> = [
    { key: "kontrol", label: "Kartu Kontrol", icon: ClipboardCheck },
    { key: "armada", label: "Armada & Olah", icon: Recycle },
    { key: "rute", label: "Petugas & Rute", icon: RouteIcon },
    { key: "komplain", label: `Komplain (${openComplaints})`, icon: MessageSquareWarning },
    { key: "estate", label: "Estate & Unit", icon: Building2 },
  ];

  return (
    <div className="space-y-6 p-4 sm:p-6 pb-12 font-sans">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 mb-2">
            <MapPin className="w-3.5 h-3.5" />
            <span>{data.estate ? `${data.estate.nama} (${data.estate.kode})` : "Area Operasional"}</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--em-ink)]">
            Operasional Lapangan &amp; Pengolahan
          </h1>
          <p className="text-xs sm:text-sm text-[var(--em-muted)] mt-1">
            Kendali pengangkutan harian, penugasan armada-rute, tindak lanjut komplain, dan pengolahan sampah pada estate penugasan.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--em-muted)]">
            <span>Kartu Kontrol Aktif</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold font-mono tabular-nums text-[var(--em-ink)]">{terjadwalCount}</p>
          <p className="text-[11px] text-[var(--em-muted)] mt-0.5">{selesaiCount} titik sudah diangkut</p>
        </div>
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--em-muted)]">
            <span>Armada Aktif</span>
            <Truck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold font-mono tabular-nums text-[var(--em-ink)]">
            {data.vehicles.filter((v) => v.aktif).length}/{data.vehicles.length}
          </p>
          <p className="text-[11px] text-[var(--em-muted)] mt-0.5">{data.drivers.length} petugas siaga</p>
        </div>
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--em-muted)]">
            <span>Volume Terolah</span>
            <Recycle className="w-4 h-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold font-mono tabular-nums text-[var(--em-ink)]">{totalBeratKg} kg</p>
          <p className="text-[11px] text-[var(--em-muted)] mt-0.5">{data.transits.length} TPST · {data.tpas.length} TPA</p>
        </div>
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--em-muted)]">
            <span>Komplain Terbuka</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold font-mono tabular-nums text-[var(--em-ink)]">{openComplaints}</p>
          <p className="text-[11px] text-[var(--em-muted)] mt-0.5">{data.houses.length} unit hunian cluster</p>
        </div>
      </div>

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
      <div className="flex flex-wrap gap-2 border-b border-[var(--em-line)] pb-3">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors min-h-10 ${
                active
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "bg-[var(--em-card-2)] text-[var(--em-ink-2)] border border-[var(--em-line)] hover:bg-[var(--em-well)]"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === "kontrol" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--em-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari kode rumah, nama warga, alamat..."
                className="w-full rounded-xl border border-[var(--em-line)] bg-[var(--em-card)] pl-9 pr-3 py-2.5 text-sm text-[var(--em-ink)] outline-none focus:border-emerald-600"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card)] px-3 py-2.5 text-sm text-[var(--em-ink)]"
            >
              <option value="semua">Semua Status Kartu Kontrol</option>
              <option value="terjadwal">Terjadwal</option>
              <option value="diambil">Diangkut</option>
              <option value="kosong">Kosong</option>
              <option value="tidak_diangkut">Tidak Diangkut</option>
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredTasks.slice(0, 24).map((task) => (
              <article key={task.id} className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {task.pelanggan.kodePelanggan}
                      </span>
                      <span className="text-sm font-bold text-[var(--em-ink)]">{task.pelanggan.nama}</span>
                    </div>
                    <p className="text-xs text-[var(--em-muted)] mt-0.5">{task.pelanggan.alamat}</p>
                    {task.pelanggan.patokanLokasi && (
                      <p className="text-[11px] text-[var(--em-muted-2)]">{task.pelanggan.patokanLokasi}</p>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold shrink-0 ${
                      task.status === "diambil"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : task.status === "tidak_diangkut"
                        ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        : task.status === "kosong"
                        ? "bg-slate-500/15 text-slate-700 dark:text-slate-300"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {task.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--em-muted)] border-t border-[var(--em-line)] pt-2.5">
                  <span>Petugas: <strong className="text-[var(--em-ink)]">{task.petugas?.nama || "Belum ditentukan"}</strong></span>
                  <span>Armada: <strong className="text-[var(--em-ink)]">{task.kendaraan?.nama || "-"}</strong></span>
                  {task.tpa && <span>Fasilitas: <strong className="text-[var(--em-ink)]">{task.tpa.nama}</strong></span>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Tugaskan petugas untuk ${task.pelanggan.kodePelanggan}`}
                    value={task.petugasId ?? ""}
                    disabled={busyId === task.id}
                    onChange={(e) => {
                      const petugasId = Number(e.target.value);
                      if (petugasId) {
                        void postAction({ action: "assign_driver", taskId: task.id, petugasId }, task.id, `Petugas pada ${task.pelanggan.kodePelanggan} diperbarui.`);
                      }
                    }}
                    className="rounded-lg border border-[var(--em-line)] bg-[var(--em-card-2)] px-2.5 py-1.5 text-xs text-[var(--em-ink)]"
                  >
                    <option value="">Pilih Petugas...</option>
                    {data.drivers.map((d) => (
                      <option key={d.id} value={d.id}>{d.nama}</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={busyId === task.id}
                    onClick={() =>
                      void postAction({ action: "update_status", taskId: task.id, status: "diambil", berat: 18 }, task.id, `Kartu kontrol ${task.pelanggan.kodePelanggan} ditandai diangkut.`)
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Diangkut</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === task.id}
                    onClick={() =>
                      void postAction({ action: "update_status", taskId: task.id, status: "kosong" }, task.id, `Kartu kontrol ${task.pelanggan.kodePelanggan} ditandai kosong.`)
                    }
                    className="rounded-lg border border-[var(--em-line)] bg-[var(--em-card-2)] px-2.5 py-1.5 text-xs font-semibold text-[var(--em-ink)] hover:bg-[var(--em-well)] disabled:opacity-50"
                  >
                    Kosong
                  </button>
                </div>
              </article>
            ))}
            {filteredTasks.length === 0 && (
              <p className="text-sm text-[var(--em-muted)] col-span-full rounded-xl border border-[var(--em-line)] p-6 text-center">
                Tidak ada kartu kontrol pengangkutan yang cocok dengan filter.
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "armada" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--em-ink)] flex items-center gap-2">
              <Truck className="w-4 h-4 text-emerald-600" />
              <span>Armada Kendaraan Operasional</span>
            </h2>
            <div className="space-y-2.5">
              {data.vehicles.map((v) => (
                <div key={v.id} className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card-2)] p-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[var(--em-ink)]">{v.nama}</p>
                    <p className="text-xs text-[var(--em-muted)]">
                      {v.platNomor || "Tanpa Plat"} · {v.jenis} · Kapasitas {v.kapasitas ?? 0} kg
                    </p>
                    <p className="text-[11px] text-[var(--em-muted-2)] mt-0.5">Driver: {v.petugasNama || "Cadangan"}</p>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${v.aktif ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-slate-500/15 text-slate-600"}`}>
                    {v.aktif ? "Aktif" : "Nonaktif"}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-5 space-y-4">
            <h2 className="text-base font-bold text-[var(--em-ink)] flex items-center gap-2">
              <Recycle className="w-4 h-4 text-sky-600" />
              <span>Pengolahan Sampah — TPST / Titik Transit &amp; TPA</span>
            </h2>
            <div className="space-y-2.5">
              {data.transits.map((tr) => (
                <div key={tr.id} className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card-2)] p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-[var(--em-ink)]">{tr.nama}</p>
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">TPST Aktif</span>
                  </div>
                  <p className="text-xs text-[var(--em-muted)]">{tr.alamat || "Lokasi Transit"}</p>
                  {tr.catatan && <p className="text-[11px] text-[var(--em-muted-2)] mt-1">{tr.catatan}</p>}
                </div>
              ))}
              {data.tpas.map((tpa) => (
                <div key={tpa.id} className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card-2)] p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-[var(--em-ink)]">{tpa.nama}</p>
                    <span className="text-[11px] font-bold text-sky-700 dark:text-sky-300">{tpa.jarak ?? 0} km</span>
                  </div>
                  <p className="text-xs text-[var(--em-muted)]">{tpa.kota || "Depok"}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "rute" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--em-ink)] flex items-center gap-2">
              <RouteIcon className="w-4 h-4 text-emerald-600" />
              <span>Penugasan Rute Terjadwal</span>
            </h2>
            <div className="space-y-2.5">
              {data.routes.map((r) => (
                <div key={r.id} className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card-2)] p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-[var(--em-ink)]">{r.nama}</p>
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{r.hari}</span>
                  </div>
                  <p className="text-xs text-[var(--em-muted)]">
                    Jam {r.jam || "07:00"} · Driver: {r.petugasNama || "-"} · Armada: {r.kendaraanNama || "-"}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--em-ink)] flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-600" />
              <span>Petugas Lapangan</span>
            </h2>
            <div className="space-y-2.5">
              {data.drivers.map((d) => (
                <div key={d.id} className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card-2)] p-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-[var(--em-ink)]">{d.nama}</p>
                    <p className="text-xs text-[var(--em-muted)]">Tugas: {d.jabatan || "angkut"}</p>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${d.aktif ? "bg-emerald-500/15 text-emerald-700" : "bg-slate-500/15 text-slate-600"}`}>
                    {d.aktif ? "Siaga" : "Off"}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "komplain" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.complaints.map((c) => (
            <article key={c.id} className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">{c.kodePelanggan}</span>
                  <h3 className="text-sm font-bold text-[var(--em-ink)] mt-0.5">{c.jenis}</h3>
                  <p className="text-xs text-[var(--em-muted)]">{c.alamat}</p>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${c.status === "selesai" ? "bg-emerald-500/15 text-emerald-700" : "bg-amber-500/15 text-amber-700"}`}>
                  {c.status}
                </span>
              </div>
              <p className="text-sm text-[var(--em-ink-2)]">{c.deskripsi}</p>
              {c.tanggapan && <p className="rounded-lg bg-[var(--em-well)] p-2.5 text-xs text-[var(--em-ink)]">Tindak lanjut: {c.tanggapan}</p>}
              {c.status !== "selesai" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Catatan tindak lanjut lapangan..."
                    value={tanggapanMap[c.id] ?? ""}
                    onChange={(e) => setTanggapanMap((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    className="flex-1 min-w-[180px] rounded-lg border border-[var(--em-line)] bg-[var(--em-card-2)] px-3 py-1.5 text-xs text-[var(--em-ink)]"
                  />
                  <button
                    type="button"
                    disabled={busyId === 10000 + c.id}
                    onClick={() =>
                      void postAction(
                        { action: "resolve_complaint", complaintId: c.id, status: "selesai", tanggapan: tanggapanMap[c.id] || "Sudah ditangani tim operasional lapangan." },
                        10000 + c.id,
                        `Komplain ${c.kodePelanggan} ditandai selesai.`
                      )
                    }
                    className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Selesaikan
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {tab === "estate" && (
        <div className="rounded-2xl border border-[var(--em-line)] bg-[var(--em-card)] p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[var(--em-ink)]">Unit Hunian — {data.estate?.nama || "Estate"}</h2>
            <p className="text-xs text-[var(--em-muted)]">{data.estate?.alamat || "Cluster dalam cakupan penugasan operasional"}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {data.houses.map((h) => (
              <div key={h.id} className="rounded-xl border border-[var(--em-line)] bg-[var(--em-card-2)] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[var(--em-ink)]">{h.kode}</span>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">{h.status}</span>
                </div>
                <p className="text-xs text-[var(--em-muted)] mt-1">{h.areaNama || "Cluster"}</p>
                <p className="text-[11px] text-[var(--em-muted-2)] truncate">{h.alamat}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
