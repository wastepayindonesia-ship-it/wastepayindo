"use client";

import { useState, useEffect, useCallback } from "react";
import { Building2, Plus, Home, ChevronDown, ChevronRight } from "lucide-react";
import { useToast } from "@/components/Toast";

type EstateItem = {
  id: number;
  kode: string;
  nama: string;
  alamat: string | null;
  kota: string | null;
  kecamatan: string | null;
  status: string;
  _count?: { areas: number; houses: number };
};

type HouseUnitItem = {
  id: number;
  kode: string;
  alamat: string | null;
  status: string;
  area?: { nama: string } | null;
  occupancies?: Array<{ pelanggan?: { nama: string } | null }>;
};

export function PerumahanEstateSection() {
  const { showToast } = useToast();
  const [estates, setEstates] = useState<EstateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [unitsByEstate, setUnitsByEstate] = useState<Record<number, HouseUnitItem[]>>({});
  const [showAddEstate, setShowAddEstate] = useState(false);
  const [estateForm, setEstateForm] = useState({ kode: "", nama: "", kecamatan: "Cilodong", alamat: "" });
  const [unitForm, setUnitForm] = useState<Record<number, { kode: string; alamat: string }>>({});

  const loadEstates = useCallback(async () => {
    try {
      const res = await fetch("/api/perumahan");
      if (res.ok) {
        const list = await res.json();
        setEstates(Array.isArray(list) ? list : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEstates();
  }, [loadEstates]);

  async function toggleEstate(estateId: number) {
    if (expandedId === estateId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(estateId);
    if (!unitsByEstate[estateId]) {
      const res = await fetch(`/api/perumahan/${estateId}/unit`);
      if (res.ok) {
        const list = await res.json();
        setUnitsByEstate((prev) => ({ ...prev, [estateId]: Array.isArray(list) ? list : [] }));
      }
    }
  }

  async function handleCreateEstate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/perumahan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...estateForm, kota: "Kota Depok", status: "aktif" }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(json.error || "Gagal menambah perumahan", "error");
      return;
    }
    showToast("Perumahan / Estate berhasil ditambahkan");
    setEstateForm({ kode: "", nama: "", kecamatan: "Cilodong", alamat: "" });
    setShowAddEstate(false);
    await loadEstates();
  }

  async function handleAddUnit(estateId: number, e: React.FormEvent) {
    e.preventDefault();
    const f = unitForm[estateId] || { kode: "", alamat: "" };
    const res = await fetch(`/api/perumahan/${estateId}/unit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kode: f.kode, alamat: f.alamat, status: "aktif" }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(json.error || "Gagal menambah unit rumah", "error");
      return;
    }
    showToast("Unit rumah berhasil ditambahkan");
    setUnitForm((prev) => ({ ...prev, [estateId]: { kode: "", alamat: "" } }));
    const listRes = await fetch(`/api/perumahan/${estateId}/unit`);
    if (listRes.ok) {
      const list = await listRes.json();
      setUnitsByEstate((prev) => ({ ...prev, [estateId]: Array.isArray(list) ? list : [] }));
    }
    await loadEstates();
  }

  return (
    <section className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-emerald-700" />
            <span>Manajemen Perumahan / Residential Estate ({estates.length})</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Daftar cluster &amp; perumahan terkelola beserta unit hunian (Blok/Rumah) yang terhubung ke penugasan kasir &amp; operasional.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddEstate((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Perumahan</span>
        </button>
      </div>

      {showAddEstate && (
        <form onSubmit={handleCreateEstate} className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 items-end">
          <label className="text-xs font-semibold text-slate-700">
            Kode Estate
            <input
              type="text"
              required
              placeholder="EST-BARU-01"
              value={estateForm.kode}
              onChange={(e) => setEstateForm((p) => ({ ...p, kode: e.target.value.toUpperCase() }))}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
            />
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Nama Perumahan
            <input
              type="text"
              required
              placeholder="Cluster Melati Indah"
              value={estateForm.nama}
              onChange={(e) => setEstateForm((p) => ({ ...p, nama: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Kecamatan / Alamat
            <input
              type="text"
              placeholder="Cilodong, Depok"
              value={estateForm.alamat}
              onChange={(e) => setEstateForm((p) => ({ ...p, alamat: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </label>
          <button type="submit" className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white">
            Simpan Estate
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-xs text-slate-500">Memuat data perumahan...</p>
      ) : (
        <div className="space-y-2.5">
          {estates.map((est) => {
            const isOpen = expandedId === est.id;
            const units = unitsByEstate[est.id] || [];
            const uForm = unitForm[est.id] || { kode: "", alamat: "" };
            return (
              <div key={est.id} className="rounded-xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => void toggleEstate(est.id)}
                  className="w-full flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50/70 hover:bg-slate-100/70 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    {isOpen ? <ChevronDown className="w-4 h-4 text-slate-500" /> : <ChevronRight className="w-4 h-4 text-slate-500" />}
                    <span className="font-mono text-xs font-bold text-emerald-700">{est.kode}</span>
                    <span className="text-sm font-bold text-slate-900">{est.nama}</span>
                    <span className="text-xs text-slate-500">{est.kecamatan || est.kota || ""}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-bold text-emerald-700">
                      {est._count?.areas ?? 0} Blok · {est._count?.houses ?? 0} Unit
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="p-4 border-t border-slate-200 space-y-3 bg-white">
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                      {units.map((u) => (
                        <div key={u.id} className="rounded-lg border border-slate-200 p-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-slate-900 flex items-center gap-1">
                              <Home className="w-3 h-3 text-emerald-600" />
                              {u.kode}
                            </span>
                            <span className="text-[11px] font-semibold text-emerald-700">{u.status}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1 truncate">
                            {u.occupancies?.[0]?.pelanggan?.nama || u.alamat || "Unit Hunian"}
                          </p>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={(e) => void handleAddUnit(est.id, e)} className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        required
                        placeholder="Kode Unit (cth: A-19)"
                        value={uForm.kode}
                        onChange={(e) => setUnitForm((p) => ({ ...p, [est.id]: { ...uForm, kode: e.target.value.toUpperCase() } }))}
                        className="w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                      />
                      <input
                        type="text"
                        placeholder="Alamat blok/nomor..."
                        value={uForm.alamat}
                        onChange={(e) => setUnitForm((p) => ({ ...p, [est.id]: { ...uForm, alamat: e.target.value } }))}
                        className="flex-1 min-w-[160px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <button type="submit" className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white">
                        + Tambah Unit
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
