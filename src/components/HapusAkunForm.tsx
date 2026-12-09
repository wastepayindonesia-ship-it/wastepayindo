"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Trash2, AlertCircle } from "lucide-react";

export default function HapusAkunForm() {
  const [nama, setNama] = useState("");
  const [noTelepon, setNoTelepon] = useState("");
  const [kategoriAkun, setKategoriAkun] = useState<"pelanggan" | "petugas" | "mitra">("pelanggan");
  const [kodePelanggan, setKodePelanggan] = useState("");
  const [alasan, setAlasan] = useState("");
  const [konfirmasi, setKonfirmasi] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ticketRef, setTicketRef] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!konfirmasi) {
      setError("Centang pernyataan konfirmasi penghapusan terlebih dahulu.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/publik/hapus-akun", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama,
          noTelepon,
          kategoriAkun,
          kodePelanggan: kodePelanggan || undefined,
          alasan: alasan || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal mengirim permohonan penghapusan akun.");
        return;
      }
      setTicketRef(json.ticketRef || "DEL-RECORDED");
    } catch {
      setError("Koneksi gagal. Silakan coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  if (ticketRef) {
    return (
      <div className="p-6 rounded-3xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-3 text-center">
        <CheckCircle2 className="w-10 h-10 text-emerald-700 dark:text-emerald-400 mx-auto" />
        <h2 className="text-lg font-extrabold text-emerald-900 dark:text-emerald-200">
          Permohonan Penghapusan Diterima
        </h2>
        <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
          Nomor tiket referensi Anda: <span className="font-mono font-bold">{ticketRef}</span>. Tim kami akan memproses verifikasi kepemilikan nomor WhatsApp dan menghapus data pribadi paling lambat 7 hari kerja.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
            Nama Lengkap <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            placeholder="Sesuai akun terdaftar"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
            Nomor WhatsApp Terdaftar <span className="text-rose-500">*</span>
          </label>
          <input
            type="tel"
            required
            value={noTelepon}
            onChange={(e) => setNoTelepon(e.target.value)}
            placeholder="08xxxxxxxxxx"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
            Jenis Akun
          </label>
          <select
            value={kategoriAkun}
            onChange={(e) => setKategoriAkun(e.target.value as "pelanggan" | "petugas" | "mitra")}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
          >
            <option value="pelanggan">Warga / Pelanggan Retribusi</option>
            <option value="petugas">Petugas / Supir Armada (App Lapangan)</option>
            <option value="mitra">Admin Mitra Pengelola</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
            ID Pelanggan / Email (Opsional)
          </label>
          <input
            type="text"
            value={kodePelanggan}
            onChange={(e) => setKodePelanggan(e.target.value)}
            placeholder="Misal: 0101-0001 atau email"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
          Alasan Penghapusan (Opsional)
        </label>
        <textarea
          rows={3}
          value={alasan}
          onChange={(e) => setAlasan(e.target.value)}
          placeholder="Contoh: Pindah domisili atau berhenti berlangganan"
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
        />
      </div>

      <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-zinc-400 cursor-pointer">
        <input
          type="checkbox"
          checked={konfirmasi}
          onChange={(e) => setKonfirmasi(e.target.checked)}
          className="mt-0.5 rounded border-slate-300"
        />
        <span>
          Saya memahami bahwa penghapusan data bersifat permanen dan akses ke riwayat penjemputan atau tagihan terkait akan dihentikan setelah verifikasi selesai.
        </span>
      </label>

      <button
        type="submit"
        disabled={loading}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs sm:text-sm disabled:opacity-60 transition-all"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
        {loading ? "Mengirim Permohonan..." : "Ajukan Penghapusan Akun"}
      </button>
    </form>
  );
}
