"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { useUser } from "@/hooks/useUser";
import { useToast } from "@/components/Toast";
import ConfirmDialog from "@/components/ConfirmDialog";
import { getBrandConfig } from "@/lib/brand";

type Pelanggan = { id: number; nama: string; noTelepon: string };
type Notifikasi = {
  id: number;
  tipe: string;
  judul: string;
  pesan: string;
  penerima: string;
  status: string;
  error?: string | null;
  createdAt: string;
  pelanggan?: { nama: string } | null;
};

type Pengumuman = {
  id: number;
  judul: string;
  isi: string;
  penting: boolean;
  createdAt: string;
  createdBy: { nama: string };
  untukWilayah?: { nama: string } | null;
};

const TIPE_NOTIF = [
  { value: "pengumuman", label: "Pengumuman" },
  { value: "tagihan_jatuh_tempo", label: "Tagihan Jatuh Tempo" },
  { value: "jadwal_pengangkutan", label: "Jadwal Pengangkutan" },
  { value: "komplain_diproses", label: "Komplain Diproses" },
];

export default function NotifikasiPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500 font-medium">Memuat Notifikasi & Pengumuman...</div>}>
      <NotifikasiContent />
    </Suspense>
  );
}

function NotifikasiContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "pengumuman" ? "pengumuman" : "broadcast";
  const [activeTab, setActiveTab] = useState<"broadcast" | "pengumuman" | "riwayat" | "template">(initialTab as any);

  const { user } = useUser();
  const { showToast } = useToast();

  // === STATE NOTIFIKASI WA ===
  const [pelangganList, setPelangganList] = useState<Pelanggan[]>([]);
  const [riwayat, setRiwayat] = useState<Notifikasi[]>([]);
  const [loadingNotif, setLoadingNotif] = useState(true);
  const [filterStatus, setFilterStatus] = useState<"semua" | "terkirim" | "gagal">("semua");
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [retryingBatch, setRetryingBatch] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{
    message: string;
    links?: string[];
    failures?: string[];
  } | null>(null);
  const [form, setForm] = useState({
    tipe: "pengumuman",
    judul: "",
    pesan: "",
    pelangganId: "",
    semuaPelanggan: true,
  });

  // === STATE PENGUMUMAN ===
  const [pengumuman, setPengumuman] = useState<Pengumuman[]>([]);
  const [wilayahList, setWilayahList] = useState<{ id: number; nama: string }[]>([]);
  const [loadingPengumuman, setLoadingPengumuman] = useState(true);
  const [showPengumumanForm, setShowPengumumanForm] = useState(false);
  const [deletePengumumanTarget, setDeletePengumumanTarget] = useState<Pengumuman | null>(null);
  const [deletingPengumuman, setDeletingPengumuman] = useState(false);
  const [pengumumanForm, setPengumumanForm] = useState({
    judul: "",
    isi: "",
    penting: false,
    untukWilayahId: "",
  });

  const isAdminOrSuper = user?.role === "admin" || user?.role === "superadmin";

  // Sync tab with URL if changed
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "pengumuman") {
      setActiveTab("pengumuman");
    } else if (tabParam === "broadcast") {
      setActiveTab("broadcast");
    } else if (tabParam === "riwayat") {
      setActiveTab("riwayat");
    } else if (tabParam === "template" && isAdminOrSuper) {
      setActiveTab("template");
    }
  }, [searchParams, isAdminOrSuper]);

  // Fetch Notifikasi data
  const fetchNotifData = useCallback(async (statusOverride?: string) => {
    try {
      setLoadingNotif(true);
      const activeFilter = statusOverride !== undefined ? statusOverride : filterStatus;
      const query = activeFilter && activeFilter !== "semua" ? `?status=${activeFilter}&limit=100` : "?limit=100";
      const [pelRes, notifRes] = await Promise.all([
        fetch("/api/pelanggan"),
        fetch(`/api/notifikasi${query}`),
      ]);
      if (pelRes.ok) {
        const pelData = await pelRes.json();
        setPelangganList(Array.isArray(pelData) ? pelData : []);
      }
      if (notifRes.ok) {
        const notifData = await notifRes.json();
        setRiwayat(Array.isArray(notifData) ? notifData : []);
      } else {
        const err = await notifRes.json().catch(() => ({}));
        showToast(err.error || "Gagal memuat riwayat notifikasi", "error");
      }
    } catch {
      showToast("Gagal memuat notifikasi", "error");
    } finally {
      setLoadingNotif(false);
    }
  }, [filterStatus, showToast]);

  async function handleRetry(n: Notifikasi) {
    setRetryingId(n.id);
    try {
      const res = await fetch("/api/notifikasi/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast("Notifikasi berhasil dikirim ulang! ✅", "success");
        setRiwayat((prev) =>
          prev.map((item) =>
            item.id === n.id ? { ...item, status: "terkirim", error: null } : item
          )
        );
      } else {
        const errorMsg = data.details?.[0]?.error || data.error || "Gagal mengirim ulang";
        showToast(errorMsg, "error");
        if (data.details?.[0]?.waLink) {
          window.open(data.details[0].waLink, "_blank");
        }
      }
    } catch {
      showToast("Terjadi kesalahan jaringan saat kirim ulang", "error");
    } finally {
      setRetryingId(null);
    }
  }

  async function handleRetryBatch() {
    if (!confirm("Kirim ulang hingga 20 notifikasi yang gagal via gateway WhatsApp?")) return;
    setRetryingBatch(true);
    try {
      const res = await fetch("/api/notifikasi/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retryAllFailed: true, limit: 20 }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || `Selesai: ${data.successCount} berhasil dikirim ulang`, data.successCount > 0 ? "success" : "info");
        fetchNotifData();
      } else {
        showToast(data.error || "Gagal memproses batch kirim ulang", "error");
      }
    } catch {
      showToast("Terjadi kesalahan jaringan", "error");
    } finally {
      setRetryingBatch(false);
    }
  }

  // Fetch Pengumuman data
  const fetchPengumumanData = useCallback(async () => {
    try {
      const [pengumumanRes, wilayahRes] = await Promise.all([
        fetch("/api/pengumuman"),
        fetch("/api/wilayah"),
      ]);
      if (pengumumanRes.ok) {
        const pengData = await pengumumanRes.json();
        setPengumuman(Array.isArray(pengData) ? pengData : []);
      }
      if (wilayahRes.ok) {
        const wilData = await wilayahRes.json();
        setWilayahList(Array.isArray(wilData) ? wilData : []);
      }
    } catch {
      showToast("Gagal memuat pengumuman", "error");
    } finally {
      setLoadingPengumuman(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchNotifData();
    fetchPengumumanData();
  }, [fetchNotifData, fetchPengumumanData]);

  // Handle Kirim Notifikasi WA
  async function handleSubmitNotif(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setResult(null);

    try {
      const res = await fetch("/api/notifikasi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipe: form.tipe,
          judul: form.judul,
          pesan: form.pesan,
          pelangganId: form.semuaPelanggan ? undefined : form.pelangganId || undefined,
        }),
      });

      const data = await res.json();
      setResult(data);

      if (res.ok) {
        setForm({ tipe: "pengumuman", judul: "", pesan: "", pelangganId: "", semuaPelanggan: true });
        showToast("Notifikasi berhasil disiapkan/dikirim");
        fetchNotifData();
      } else {
        showToast(data.error || "Gagal mengirim notifikasi", "error");
      }
    } catch {
      showToast("Terjadi kesalahan jaringan", "error");
    } finally {
      setSending(false);
    }
  }

  // Handle Terbitkan Pengumuman
  async function handleSubmitPengumuman(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      showToast("Silakan login ulang", "error");
      return;
    }

    try {
      const res = await fetch("/api/pengumuman", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...pengumumanForm,
          penting: pengumumanForm.penting,
          createdById: user.id.toString(),
        }),
      });

      if (res.ok) {
        setShowPengumumanForm(false);
        setPengumumanForm({ judul: "", isi: "", penting: false, untukWilayahId: "" });
        showToast("Pengumuman berhasil dipublikasikan");
        fetchPengumumanData();
      } else {
        showToast("Gagal menyimpan pengumuman", "error");
      }
    } catch {
      showToast("Gagal menghubungi server", "error");
    }
  }

  // Handle Hapus Pengumuman
  async function confirmDeletePengumuman() {
    if (!deletePengumumanTarget) return;
    setDeletingPengumuman(true);
    try {
      const res = await fetch(`/api/pengumuman/${deletePengumumanTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        showToast("Pengumuman berhasil dihapus");
        setDeletePengumumanTarget(null);
        fetchPengumumanData();
      } else {
        showToast("Gagal menghapus pengumuman", "error");
      }
    } catch {
      showToast("Terjadi kesalahan jaringan", "error");
    } finally {
      setDeletingPengumuman(false);
    }
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-none mb-1">
            Pusat Notifikasi & Pengumuman
          </h1>
          <p className="text-sm text-slate-500 font-medium">
            Kirim broadcast WhatsApp ke warga serta kelola papan pengumuman resmi
          </p>
        </div>

        {activeTab === "broadcast" || activeTab === "riwayat" ? (
          <button
            onClick={() => { setShowForm(true); setResult(null); }}
            className="bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm hover:shadow active:scale-[0.98] transition-all flex items-center gap-2 self-start sm:self-auto"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Kirim Notifikasi WA
          </button>
        ) : activeTab === "pengumuman" && isAdminOrSuper ? (
          <button
            onClick={() => setShowPengumumanForm(true)}
            className="bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm hover:shadow active:scale-[0.98] transition-all flex items-center gap-2 self-start sm:self-auto"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Buat Pengumuman Baru
          </button>
        ) : null}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 mb-6 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab("broadcast")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
            activeTab === "broadcast"
              ? "bg-emerald-700 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <span>💬 Broadcast WhatsApp</span>
        </button>

        <button
          onClick={() => setActiveTab("pengumuman")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
            activeTab === "pengumuman"
              ? "bg-emerald-700 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <span>📢 Papan Pengumuman</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-mono ${activeTab === "pengumuman" ? "bg-emerald-800 text-white" : "bg-slate-200 text-slate-700"}`}>
            {pengumuman.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("riwayat")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
            activeTab === "riwayat"
              ? "bg-emerald-700 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <span>📜 Riwayat Notifikasi</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-mono ${activeTab === "riwayat" ? "bg-emerald-800 text-white" : "bg-slate-200 text-slate-700"}`}>
            {riwayat.length}
          </span>
        </button>

        {isAdminOrSuper && (
          <button
            onClick={() => setActiveTab("template")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
              activeTab === "template"
                ? "bg-emerald-700 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <span>Template Pesan</span>
          </button>
        )}
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: BROADCAST WHATSAPP */}
      {/* ========================================================================= */}
      {activeTab === "broadcast" && (
        <div className="space-y-6">
          {/* Quick Actions */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              onClick={() => {
                setForm({
                  tipe: "tagihan_jatuh_tempo",
                  judul: "Pengingat Tagihan",
                  pesan: `Yth. Pelanggan ${getBrandConfig().name},\n\nTagihan bulan ini sudah tersedia. Mohon segera melakukan pembayaran sebelum tanggal 15.\n\nTerima kasih.`,
                  pelangganId: "",
                  semuaPelanggan: true,
                });
                setShowForm(true);
              }}
              className="bg-white border border-slate-200/80 rounded-2xl p-5 text-left hover:border-emerald-500/40 hover:shadow-sm transition-all text-sm shadow-sm"
            >
              <p className="font-bold text-slate-900 text-sm">📋 Pengingat Tagihan</p>
              <p className="text-slate-500 text-xs mt-1">Kirim pengingat pembayaran ke semua pelanggan</p>
            </button>

            <button
              onClick={() => {
                setForm({
                  tipe: "jadwal_pengangkutan",
                  judul: "Jadwal Pengangkutan",
                  pesan: `Yth. Pelanggan ${getBrandConfig().name},\n\nPengangkutan sampah akan dilakukan besok sesuai jadwal. Mohon siapkan sampah di depan rumah.\n\nTerima kasih.`,
                  pelangganId: "",
                  semuaPelanggan: true,
                });
                setShowForm(true);
              }}
              className="bg-white border border-slate-200/80 rounded-2xl p-5 text-left hover:border-emerald-500/40 hover:shadow-sm transition-all text-sm shadow-sm"
            >
              <p className="font-bold text-slate-900 text-sm">🗑️ Pengingat Jadwal</p>
              <p className="text-slate-500 text-xs mt-1">Info jadwal pengangkutan besok</p>
            </button>

            <button
              onClick={() => {
                setForm({
                  tipe: "pengumuman",
                  judul: "Pengumuman Libur",
                  pesan: `Yth. Pelanggan ${getBrandConfig().name},\n\nDiberitahukan bahwa layanan pengangkutan sampah libur pada hari besar nasional. Jadwal akan kembali normal pada hari berikutnya.\n\nTerima kasih.`,
                  pelangganId: "",
                  semuaPelanggan: true,
                });
                setShowForm(true);
              }}
              className="bg-white border border-slate-200/80 rounded-2xl p-5 text-left hover:border-emerald-500/40 hover:shadow-sm transition-all text-sm shadow-sm"
            >
              <p className="font-bold text-slate-900 text-sm">📢 Pengumuman Libur</p>
              <p className="text-slate-500 text-xs mt-1">Info libur & perubahan jadwal</p>
            </button>

            <button
              onClick={() => setShowForm(true)}
              className="bg-white border border-slate-200/80 rounded-2xl p-5 text-left hover:border-emerald-500/40 hover:shadow-sm transition-all text-sm shadow-sm"
            >
              <p className="font-bold text-slate-900 text-sm">✏️ Pesan Kustom</p>
              <p className="text-slate-500 text-xs mt-1">Buat pesan broadcast mandiri</p>
            </button>
          </div>

          {/* Banner Riwayat Terkini */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900 text-sm">5 Notifikasi Terakhir</h3>
              <button
                onClick={() => setActiveTab("riwayat")}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
              >
                Lihat Semua Riwayat ({riwayat.length}) &rarr;
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {loadingNotif ? (
                <div className="py-4 text-center text-xs text-slate-500">Memuat riwayat...</div>
              ) : riwayat.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-500">Belum ada riwayat notifikasi</div>
              ) : (
                riwayat.slice(0, 5).map((n) => (
                  <div key={n.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{n.judul}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">
                          {TIPE_NOTIF.find((t) => t.value === n.tipe)?.label || n.tipe}
                        </span>
                      </div>
                      <p className="text-slate-500 mt-0.5">{n.pesan.slice(0, 80)}...</p>
                    </div>
                    <span className="text-slate-400 font-mono text-[11px] shrink-0">{formatDate(n.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: PAPAN PENGUMUMAN */}
      {/* ========================================================================= */}
      {activeTab === "pengumuman" && (
        <div className="space-y-4">
          {loadingPengumuman ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
              Memuat pengumuman...
            </div>
          ) : pengumuman.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
              Belum ada pengumuman yang diterbitkan
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pengumuman.map((p) => (
                <div
                  key={p.id}
                  className={`bg-white rounded-2xl border shadow-sm p-5 transition-all ${
                    p.penting ? "border-amber-300 bg-amber-50/20" : "border-slate-200/80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      {p.penting && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          ⚠️ PENTING
                        </span>
                      )}
                      <h3 className="font-bold text-slate-900 text-base">{p.judul}</h3>
                    </div>
                    <button
                      onClick={() => setDeletePengumumanTarget(p)}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition"
                      title="Hapus Pengumuman"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap mb-4">
                    {p.isi}
                  </p>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-100 pt-3">
                    <span>Oleh: <strong className="text-slate-600">{p.createdBy?.nama || "Admin"}</strong></span>
                    <span>{formatDate(p.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: RIWAYAT NOTIFIKASI LENGKAP */}
      {/* ========================================================================= */}

      {/* ========================================================================= */}
      {/* TAB 4: TEMPLATE PESAN */}
      {/* ========================================================================= */}
      {activeTab === "template" && <TemplateSettingsForm showToast={showToast} />}

      {activeTab === "riwayat" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-900 text-sm">Riwayat Notifikasi WhatsApp</h2>
              <p className="text-xs text-slate-500 mt-0.5">Pantau status pengiriman pesan dan kirim ulang notifikasi yang gagal</p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Filter Status */}
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                {(["semua", "terkirim", "gagal"] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setFilterStatus(s);
                      fetchNotifData(s);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-all ${
                      filterStatus === s
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              {/* Tombol Batch Retry */}
              <button
                onClick={handleRetryBatch}
                disabled={retryingBatch}
                className="bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 active:scale-95"
              >
                {retryingBatch ? (
                  <>
                    <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    <span>Mengirim...</span>
                  </>
                ) : (
                  <>
                    <span>🔄</span>
                    <span>Kirim Ulang 20 Gagal</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {loadingNotif ? (
              <div className="px-4 py-12 text-center text-slate-500 font-medium flex items-center justify-center gap-2">
                <svg className="w-4 h-4 animate-spin text-emerald-700" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                <span>Memuat riwayat notifikasi...</span>
              </div>
            ) : riwayat.length === 0 ? (
              <div className="px-4 py-12 text-center text-slate-500 font-medium">
                Tidak ada riwayat notifikasi {filterStatus !== "semua" ? `berstatus ${filterStatus}` : ""}
              </div>
            ) : (
              riwayat.map((n) => {
                const isGagal = n.status === "gagal";
                const cleanPhone = (n.penerima || "").replace(/[^0-9]/g, "");
                const waUrl = `https://wa.me/${cleanPhone.replace(/^0/, "62")}?text=${encodeURIComponent(n.pesan || "")}`;

                return (
                  <div key={n.id} className={`px-5 py-4 transition ${isGagal ? "bg-rose-50/20 hover:bg-rose-50/40" : "hover:bg-slate-50/70"}`}>
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="font-bold text-slate-900 text-sm">{n.judul}</span>
                          <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                            n.tipe === "pengumuman" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                            n.tipe === "tagihan_jatuh_tempo" ? "bg-rose-50 text-rose-700 border border-rose-200" :
                            n.tipe === "pembayaran_diterima" ? "bg-blue-50 text-blue-700 border border-blue-200" :
                            "bg-amber-50 text-amber-700 border border-amber-200"
                          }`}>
                            {TIPE_NOTIF.find((t) => t.value === n.tipe)?.label ||
                              (typeof n.tipe === "string" && n.tipe.trim() ? n.tipe.replace(/_/g, " ") : "Umum")}
                          </span>
                        </div>

                        <p className="text-xs text-slate-700 whitespace-pre-line line-clamp-3 font-mono bg-slate-50 p-2 rounded-lg border border-slate-200/60 my-2">
                          {n.pesan}
                        </p>

                        <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                          <span>Penerima: <strong className="text-slate-600">{n.pelanggan?.nama || n.penerima}</strong> ({n.penerima})</span>
                          <span>•</span>
                          <span>{formatDate(n.createdAt)}</span>
                        </div>

                        {isGagal && n.error && (
                          <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md">
                            <span>⚠️</span>
                            <span>Alasan gagal: <strong>{n.error}</strong></span>
                          </div>
                        )}
                      </div>

                      <div className="flex sm:flex-col items-end sm:items-end justify-between sm:justify-start gap-2 shrink-0">
                        <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                          n.status === "terkirim"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-rose-50 text-rose-700 border border-rose-200"
                        }`}>
                          {n.status === "terkirim" ? "✓ Terkirim" : "✕ Gagal"}
                        </span>

                        {isGagal && (
                          <div className="flex items-center gap-1.5 mt-1">
                            <button
                              onClick={() => handleRetry(n)}
                              disabled={retryingId === n.id}
                              className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition flex items-center gap-1 shadow-sm"
                              title="Kirim ulang otomatis via Gateway WhatsApp"
                            >
                              {retryingId === n.id ? (
                                <>
                                  <svg className="w-3 h-3 animate-spin" viewBox="0 0 24 24" fill="none">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                                  </svg>
                                  <span>...</span>
                                </>
                              ) : (
                                <>
                                  <span>🔄</span>
                                  <span>Kirim Ulang</span>
                                </>
                              )}
                            </button>

                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold border border-slate-200 transition flex items-center gap-1"
                              title="Buka WhatsApp Web untuk kirim manual"
                            >
                              <span>💬</span>
                              <span>WA Web</span>
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL FORM KIRIM NOTIFIKASI WA */}
      {/* ========================================================================= */}
      {showForm && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-150 overflow-y-auto">
          <div className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col text-slate-900 dark:text-zinc-100">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50 shrink-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Kirim Notifikasi WhatsApp</h2>
              <button
                onClick={() => { setShowForm(false); setResult(null); }}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitNotif} className="flex-1 min-h-0 flex flex-col">
              <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Tipe Notifikasi</label>
                <select
                  value={form.tipe}
                  onChange={(e) => setForm({ ...form, tipe: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 transition-colors"
                >
                  {TIPE_NOTIF.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Judul <span className="text-rose-500">*</span></label>
                <input
                  type="text"
                  value={form.judul}
                  onChange={(e) => setForm({ ...form, judul: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 transition-colors"
                  placeholder="cth: Pengingat Tagihan Bulan Ini"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Pesan WhatsApp <span className="text-rose-500">*</span></label>
                <textarea
                  rows={4}
                  value={form.pesan}
                  onChange={(e) => setForm({ ...form, pesan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 resize-none transition-colors"
                  placeholder="Tulis pesan..."
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Penerima</label>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-700 dark:text-zinc-300 font-medium">
                    <input
                      type="radio"
                      name="penerima"
                      checked={form.semuaPelanggan}
                      onChange={() => setForm({ ...form, semuaPelanggan: true, pelangganId: "" })}
                      className="text-emerald-700 focus:ring-emerald-500"
                    />
                    Semua Pelanggan Aktif ({pelangganList.length} orang)
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-700 dark:text-zinc-300 font-medium">
                    <input
                      type="radio"
                      name="penerima"
                      checked={!form.semuaPelanggan}
                      onChange={() => setForm({ ...form, semuaPelanggan: false })}
                      className="text-emerald-700 focus:ring-emerald-500"
                    />
                    Pilih Satu Pelanggan Tertentu
                  </label>
                </div>

                {!form.semuaPelanggan && (
                  <select
                    value={form.pelangganId}
                    onChange={(e) => setForm({ ...form, pelangganId: e.target.value })}
                    className="w-full mt-2 px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 transition-colors"
                    required={!form.semuaPelanggan}
                  >
                    <option value="">-- Pilih Pelanggan --</option>
                    {pelangganList.map((p) => (
                      <option key={p.id} value={p.id}>{p.nama} ({p.noTelepon})</option>
                    ))}
                  </select>
                )}
              </div>

              {/* Tampilan Hasil / Link WA */}
              {result && (
                <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-xl text-xs space-y-2 text-emerald-800 dark:text-emerald-300">
                  <p className="font-semibold">{result.message}</p>
                  {result.links && result.links.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-medium text-emerald-700 dark:text-emerald-400">Tautan Manual WhatsApp:</p>
                      {result.links.slice(0, 3).map((link, i) => (
                        <a
                          key={i}
                          href={link}
                          target="_blank"
                          rel="noreferrer"
                          className="block text-emerald-700 dark:text-emerald-400 hover:underline truncate"
                        >
                          🔗 Buka Chat WA #{i + 1}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
              </div>

              <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50 shrink-0">
                <button
                  type="button"
                  onClick={() => { setShowForm(false); setResult(null); }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-sm transition-colors"
                >
                  {sending ? "Mengirim..." : "Kirim Sekarang"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL FORM BUAT PENGUMUMAN BARU */}
      {/* ========================================================================= */}
      {showPengumumanForm && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-150">
          <div className="w-full max-w-lg max-h-[90vh] flex flex-col bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden text-slate-900 dark:text-zinc-100">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50 shrink-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Buat Pengumuman Baru</h2>
              <button
                onClick={() => setShowPengumumanForm(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitPengumuman} className="flex flex-col flex-1 overflow-hidden min-h-0">
              <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Judul Pengumuman <span className="text-rose-500">*</span></label>
                <input
                  type="text"
                  value={pengumumanForm.judul}
                  onChange={(e) => setPengumumanForm({ ...pengumumanForm, judul: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 transition-colors"
                  placeholder="cth: Perubahan Jadwal Libur Lebaran"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Wilayah Spesifik (Opsional)</label>
                <select
                  value={pengumumanForm.untukWilayahId}
                  onChange={(e) => setPengumumanForm({ ...pengumumanForm, untukWilayahId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 transition-colors"
                >
                  <option value="">-- Semua Wilayah --</option>
                  {wilayahList.map((w) => (
                    <option key={w.id} value={w.id}>{w.nama}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Isi Pengumuman <span className="text-rose-500">*</span></label>
                <textarea
                  rows={5}
                  value={pengumumanForm.isi}
                  onChange={(e) => setPengumumanForm({ ...pengumumanForm, isi: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 resize-none transition-colors"
                  placeholder="Tulis rincian pengumuman..."
                  required
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-slate-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={pengumumanForm.penting}
                  onChange={(e) => setPengumumanForm({ ...pengumumanForm, penting: e.target.checked })}
                  className="rounded text-emerald-700 focus:ring-emerald-500"
                />
                Tandai sebagai Pengumuman Penting (High Priority)
              </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPengumumanForm(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-700 text-white shadow-sm transition-colors"
                >
                  Terbitkan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Hapus Pengumuman */}
      <ConfirmDialog
        open={Boolean(deletePengumumanTarget)}
        title="Hapus Pengumuman"
        message={`Yakin ingin menghapus pengumuman "${deletePengumumanTarget?.judul}"?`}
        confirmText="Hapus"
        variant="danger"
        loading={deletingPengumuman}
        onConfirm={confirmDeletePengumuman}
        onCancel={() => setDeletePengumumanTarget(null)}
      />
    </div>
  );
}



// --- TemplateSettingsForm Component ---
function TemplateSettingsForm({ showToast }: { showToast: (msg: string, type: 'success'|'error') => void }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [templates, setTemplates] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch('/api/pengaturan/template-pesan')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || data.error) {
          showToast(data.error || "Gagal memuat template pesan", "error");
        } else {
          setTemplates(data);
        }
      })
      .catch(() => {
        showToast("Gagal terhubung saat memuat template pesan", "error");
      })
      .finally(() => {
        setLoading(false);
      });
  }, [showToast]);

  const handleChange = (key: string, val: string) => setTemplates(p => ({ ...p, [key]: val }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/pengaturan/template-pesan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(templates)
      });
      const data = await res.json();
      if (data.ok) showToast("Template berhasil disimpan", "success");
      else showToast(data.error || "Gagal menyimpan", "error");
    } catch (e: any) {
      showToast(e.message, "error");
    }
    setSaving(false);
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Memuat template...</div>;

  const tpls = [
    { key: "WA_TEMPLATE_TAGIHAN_BARU", label: "Tagihan Baru / Perdana", vars: "[NAMA], [KODE], [PERIODE], [TOTAL], [JATUH_TEMPO], [PAKET], [LINK]" },
    { key: "WA_TEMPLATE_TAGIHAN_JATUH_TEMPO", label: "Pengingat Tagihan (Jatuh Tempo)", vars: "[NAMA], [NO_INVOICE], [PERIODE], [TOTAL], [JATUH_TEMPO], [SISA_HARI], [LINK]" },
    { key: "WA_TEMPLATE_TUNGGAKAN", label: "Tagihan Menunggak (Denda)", vars: "[NAMA], [NO_INVOICE], [PERIODE], [TOTAL], [DENDA], [LINK]" },
    { key: "WA_TEMPLATE_PEMBAYARAN_DITERIMA", label: "Pembayaran Diterima", vars: "[NAMA], [NO_INVOICE], [PERIODE], [TOTAL], [METODE], [LINK]" },
    { key: "WA_TEMPLATE_PEMBAYARAN_GAGAL", label: "Pembayaran Gagal/Kadaluarsa", vars: "[NAMA], [NO_INVOICE], [PERIODE], [TOTAL], [LINK]" },
    { key: "WA_TEMPLATE_PENDAFTARAN_DITERIMA", label: "Pendaftaran Diterima", vars: "[NAMA], [KODE]" },
    { key: "WA_TEMPLATE_PENDAFTARAN_DISETUJUI", label: "Pendaftaran Disetujui", vars: "[NAMA], [KODE]" },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden p-5 space-y-6">
      <div className="flex justify-between items-center mb-4">
        <div>
          <h2 className="font-bold text-slate-900 text-lg">Pengaturan Template Pesan Otomatis</h2>
          <p className="text-slate-500 text-sm mt-1">Sesuaikan kalimat untuk berbagai notifikasi WhatsApp otomatis. Kosongkan untuk menggunakan template bawaan sistem.</p>
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="bg-emerald-700 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold shadow-sm transition-all flex items-center gap-2"
        >
          {saving ? "Menyimpan..." : "💾 Simpan Perubahan"}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {tpls.map(t => {
          const varChips = t.vars.split(",").map(v => v.trim()).filter(Boolean);
          return (
            <div key={t.key} className="space-y-2 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-bold text-slate-900">{t.label}</label>
                <span className="text-[10px] text-slate-400 font-mono font-semibold">{t.key}</span>
              </div>
              
              {/* Tap-to-Insert Variable Chips (Kenyamanan Keyboard Ponsel Android) */}
              <div className="flex flex-wrap items-center gap-1.5 py-1">
                <span className="text-[10px] uppercase font-bold text-slate-400 mr-0.5">Sisipkan:</span>
                {varChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setTemplates((prev) => {
                        const cur = prev[t.key] || "";
                        const sep = cur.length > 0 && !cur.endsWith(" ") && !cur.endsWith("\n") ? " " : "";
                        return { ...prev, [t.key]: cur + sep + chip };
                      });
                    }}
                    className="px-2 py-0.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-[11px] font-mono font-bold border border-emerald-300 shadow-sm active:scale-95 transition-all"
                    title={`Klik untuk menyisipkan ${chip} ke pesan`}
                  >
                    + {chip}
                  </button>
                ))}
              </div>

              <textarea
                className="w-full rounded-xl border-slate-300 shadow-sm focus:border-emerald-500 focus:ring-emerald-500 p-3 text-xs sm:text-sm h-36 font-mono bg-white"
                value={templates[t.key] || ""}
                onChange={e => handleChange(t.key, e.target.value)}
                placeholder="Kosongkan untuk menggunakan template default sistem..."
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
