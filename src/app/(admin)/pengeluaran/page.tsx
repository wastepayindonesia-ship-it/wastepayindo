"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { formatRupiah, formatDate, KATEGORI_PENGELUARAN } from "@/lib/utils";
import { useUser } from "@/hooks/useUser";
import { useToast } from "@/components/Toast";
import ConfirmDialog from "@/components/ConfirmDialog";
import { X } from "lucide-react";

type Pengeluaran = {
  id: number;
  tanggal: string;
  kategori: string;
  jumlah: number;
  keterangan: string;
  bukti?: string;
  dicatatBy: { nama: string };
};

export default function PengeluaranPage() {
  const { user } = useUser();
  const { showToast } = useToast();
  const [pengeluaran, setPengeluaran] = useState<Pengeluaran[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Pengeluaran | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Pengeluaran | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [bulan, setBulan] = useState((new Date().getMonth() + 1).toString());
  const [tahun, setTahun] = useState(new Date().getFullYear().toString());
  const [form, setForm] = useState({ tanggal: "", kategori: "bbm", jumlah: "", keterangan: "" });

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/pengeluaran?bulan=${bulan}&tahun=${tahun}`);
      const data = await res.json();
      if (res.ok) {
        setPengeluaran(Array.isArray(data.data) ? data.data : []);
        setTotal(Number(data.total) || 0);
      } else {
        showToast(data.error || "Gagal memuat pengeluaran", "error");
      }
    } catch {
      showToast("Gagal memuat data", "error");
    } finally {
      setLoading(false);
    }
  }, [bulan, tahun, showToast]);

  useEffect(() => {
    (async () => { await fetchData(); })();
  }, [fetchData]);

  function openCreate() {
    setEditing(null);
    setForm({ tanggal: "", kategori: "bbm", jumlah: "", keterangan: "" });
    setShowForm(true);
  }

  function openEdit(p: Pengeluaran) {
    setEditing(p);
    setForm({
      tanggal: typeof p.tanggal === "string" ? p.tanggal.split("T")[0] : "",
      kategori: p.kategori || "bbm",
      jumlah: typeof p.jumlah === "number" ? p.jumlah.toString() : "",
      keterangan: p.keterangan || "",
    });
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) { showToast("Silakan login ulang", "error"); return; }

    const url = editing ? `/api/pengeluaran/${editing.id}` : "/api/pengeluaran";
    const method = editing ? "PUT" : "POST";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, dicatatById: user.id.toString() }),
    });

    if (res.ok) {
      setShowForm(false);
      setEditing(null);
      showToast(editing ? "Pengeluaran berhasil diperbarui" : "Pengeluaran berhasil dicatat");
      fetchData();
    } else {
      showToast("Gagal menyimpan", "error");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await fetch(`/api/pengeluaran/${deleteTarget.id}`, { method: "DELETE" });
    setDeleting(false);
    if (res.ok) {
      showToast("Pengeluaran berhasil dihapus");
      setDeleteTarget(null);
      fetchData();
    } else {
      showToast("Gagal menghapus pengeluaran", "error");
    }
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-none mb-1">Pengeluaran</h1>
          <p className="text-sm text-slate-500 font-medium">Catat pengeluaran operasional</p>
        </div>
        <button onClick={openCreate} className="bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm hover:shadow active:scale-[0.98] transition-all flex items-center gap-2">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
          Catat Pengeluaran
        </button>
      </div>

      {/* Filter & Total */}
      <div className="flex gap-3 mb-5 items-center flex-wrap">
        <select value={bulan} onChange={(e) => setBulan(e.target.value)} className="px-3.5 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500">
          <option value="">Semua Bulan</option>
          {[1,2,3,4,5,6,7,8,9,10,11,12].map((b) => <option key={b} value={b}>{["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"][b-1]}</option>)}
        </select>
        <select value={tahun} onChange={(e) => setTahun(e.target.value)} className="px-3.5 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500">
          {[2024, 2025, 2026, 2027, 2028].map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <div className="ml-auto text-right">
          <p className="text-xs text-slate-500 font-medium">Total Pengeluaran</p>
          <p className="text-xl font-bold text-rose-600">{formatRupiah(total)}</p>
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/80 text-slate-700 border-b border-slate-200/80 text-xs font-semibold uppercase tracking-wider">
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Tanggal</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Kategori</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Keterangan</th>
                <th className="text-right px-4 py-3 font-semibold text-slate-600">Jumlah</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Dicatat Oleh</th>
                <th className="text-center px-4 py-3 font-semibold text-slate-600">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-600">Memuat...</td></tr>
              ) : pengeluaran.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-600">Belum ada pengeluaran</td></tr>
              ) : (
                pengeluaran.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60 transition">
                    <td className="px-4 py-3 text-slate-600 text-xs font-medium">{formatDate(p.tanggal)}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">
                        {KATEGORI_PENGELUARAN.find((k) => k.value === p.kategori)?.label || p.kategori}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-xs truncate font-medium">{p.keterangan}</td>
                    <td className="px-4 py-3 text-right font-semibold text-rose-600">{formatRupiah(p.jumlah)}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs">{p.dicatatBy.nama}</td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Link
                          href={`/pengeluaran-cetak/${p.id}`}
                          target="_blank"
                          className="p-1.5 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition"
                          title="Cetak Slip"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4H8v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                        </Link>
                        <button onClick={() => openEdit(p)} className="p-1.5 text-slate-600 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition" title="Edit">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                        </button>
                        <button onClick={() => setDeleteTarget(p)} className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition" title="Hapus">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden space-y-3">
        {pengeluaran.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4">
            <div className="flex items-start justify-between mb-2">
              <div>
                <span className="text-xs text-slate-600 font-medium">{formatDate(p.tanggal)}</span>
                <h3 className="font-semibold text-slate-900 mt-0.5">{p.keterangan}</h3>
              </div>
              <span className="font-semibold text-rose-600">{formatRupiah(p.jumlah)}</span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                {KATEGORI_PENGELUARAN.find((k) => k.value === p.kategori)?.label || p.kategori}
              </span>
              <span className="text-slate-600">oleh {p.dicatatBy.nama}</span>
            </div>
            <div className="flex gap-2 mt-3 pt-3 border-t border-slate-100">
              <Link href={`/pengeluaran-cetak/${p.id}`} target="_blank" className="flex-1 text-center text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 py-2 rounded-xl transition">Cetak Slip</Link>
              <button onClick={() => openEdit(p)} className="flex-1 text-center text-xs font-semibold bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 py-2 rounded-xl transition">Edit</button>
              <button onClick={() => setDeleteTarget(p)} className="flex-1 text-center text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-600 py-2 rounded-xl hover:bg-rose-100 transition">Hapus</button>
            </div>
          </div>
        ))}
      </div>

      {/* Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden w-full max-w-md max-h-[90vh] flex flex-col text-slate-900 dark:text-zinc-100">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50 shrink-0">
              <h2 className="font-semibold text-slate-900 dark:text-zinc-100 text-base tracking-tight">{editing ? "Edit Pengeluaran" : "Catat Pengeluaran"}</h2>
              <button
                type="button"
                onClick={() => { setShowForm(false); setEditing(null); }}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden min-h-0">
              <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Tanggal</label>
                <input
                  type="date"
                  value={form.tanggal}
                  onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Kategori *</label>
                <select
                  value={form.kategori}
                  onChange={(e) => setForm({ ...form, kategori: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                  required
                >
                  {KATEGORI_PENGELUARAN.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Jumlah (Rp) *</label>
                <input
                  type="number"
                  value={form.jumlah}
                  onChange={(e) => setForm({ ...form, jumlah: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                  placeholder="50000"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Keterangan *</label>
                <textarea
                  value={form.keterangan}
                  onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500"
                  rows={2}
                  placeholder="Isi BBM motor"
                  required
                />
              </div>
              </div>
              <div className="flex gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50 shrink-0">
                <button
                  type="button"
                  onClick={() => { setShowForm(false); setEditing(null); }}
                  className="flex-1 px-4 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg text-sm text-slate-700 dark:text-zinc-200 font-semibold hover:bg-slate-100 dark:hover:bg-zinc-800 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 bg-emerald-700 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow-sm active:scale-95 transition-all"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Hapus Pengeluaran"
        message={`Yakin ingin menghapus pengeluaran "${deleteTarget?.keterangan}" sebesar ${deleteTarget ? formatRupiah(deleteTarget.jumlah) : ""}?`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
        loading={deleting}
      />
    </div>
  );
}
