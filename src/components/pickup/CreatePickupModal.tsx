"use client";

import { useState, useEffect, useMemo } from "react";
import { X, PlusCircle } from "lucide-react";
import { useToast } from "@/components/Toast";
import { todayLocalISO } from "@/lib/utils";
import {
  computeCashPaymentSettlement,
  isCashPickupMethod,
} from "@/lib/pickup-helpers";
import type { KategoriPickup, KendaraanItem, PetugasItem } from "./PickupTypes";

interface CreatePickupModalProps {
  open: boolean;
  petugasList: PetugasItem[];
  kendaraanList: KendaraanItem[];
  onClose: () => void;
  onCreated: () => void;
}

export default function CreatePickupModal({
  open,
  petugasList,
  kendaraanList,
  onClose,
  onCreated,
}: CreatePickupModalProps) {
  const { showToast } = useToast();

  const [categories, setCategories] = useState<KategoriPickup[]>([]);
  const [loadingCats, setLoadingCats] = useState(false);

  const [kategoriPickupId, setKategoriPickupId] = useState<string>("");
  const [jumlahUnit, setJumlahUnit] = useState<string>("1");
  const [estimasiMuatan, setEstimasiMuatan] = useState("");
  const [tanggalJemput, setTanggalJemput] = useState(() => todayLocalISO());
  const [waktuJemput, setWaktuJemput] = useState("pagi");
  const [namaPemesan, setNamaPemesan] = useState("");
  const [noTelepon, setNoTelepon] = useState("");
  const [alamat, setAlamat] = useState("");
  const [kelurahan, setKelurahan] = useState("");
  const [kecamatan, setKecamatan] = useState("");
  const [patokan, setPatokan] = useState("");
  const [petugasId, setPetugasId] = useState("");
  const [kendaraanId, setKendaraanId] = useState("");
  const [metodeBayar, setMetodeBayar] = useState("tunai");
  const [statusBayar, setStatusBayar] = useState("belum_bayar");
  const [biayaFinal, setBiayaFinal] = useState("");
  const [jumlahDibayar, setJumlahDibayar] = useState("");
  const [sudahDisetor, setSudahDisetor] = useState(true);
  const [catatanPetugas, setCatatanPetugas] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoadingCats(true);
    fetch("/api/admin/pickup/kategori")
      .then((r) => r.json())
      .then((json) => {
        if (json.ok && Array.isArray(json.data)) {
          setCategories(json.data);
          if (json.data.length > 0 && !kategoriPickupId) {
            setKategoriPickupId(String(json.data[0].id));
          }
        }
      })
      .catch(() => {
        showToast("Gagal memuat kategori pickup", "error");
      })
      .finally(() => setLoadingCats(false));
  }, [open, kategoriPickupId, showToast]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const selectedCat = useMemo(
    () => categories.find((c) => String(c.id) === kategoriPickupId) || null,
    [categories, kategoriPickupId]
  );

  const estimasiBiaya = useMemo(() => {
    if (!selectedCat) return 0;
    const units = Math.max(1, Number(jumlahUnit) || 1);
    const extra = selectedCat.tarifPerUnit && units > 1 ? (units - 1) * selectedCat.tarifPerUnit : 0;
    return Math.round(selectedCat.tarifDasar + extra);
  }, [selectedCat, jumlahUnit]);

  const effectiveBill = useMemo(() => {
    if (biayaFinal.trim() !== "") {
      const n = Number(biayaFinal);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : estimasiBiaya;
    }
    return estimasiBiaya;
  }, [biayaFinal, estimasiBiaya]);

  const settlement = useMemo(() => {
    if (jumlahDibayar.trim() === "") return null;
    return computeCashPaymentSettlement(effectiveBill, Number(jumlahDibayar));
  }, [effectiveBill, jumlahDibayar]);

  if (!open) return null;

  const resetForm = () => {
    setJumlahUnit("1");
    setEstimasiMuatan("");
    setTanggalJemput(todayLocalISO());
    setWaktuJemput("pagi");
    setNamaPemesan("");
    setNoTelepon("");
    setAlamat("");
    setKelurahan("");
    setKecamatan("");
    setPatokan("");
    setPetugasId("");
    setKendaraanId("");
    setMetodeBayar("tunai");
    setStatusBayar("belum_bayar");
    setBiayaFinal("");
    setJumlahDibayar("");
    setSudahDisetor(true);
    setCatatanPetugas("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kategoriPickupId || !namaPemesan.trim() || !noTelepon.trim() || !alamat.trim()) {
      showToast("Kategori, nama pemesan, no WA, dan alamat wajib diisi", "error");
      return;
    }

    setSubmitting(true);
    try {
      const isCash = isCashPickupMethod(metodeBayar);
      const res = await fetch("/api/admin/pickup/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kategoriPickupId: Number(kategoriPickupId),
          jumlahUnit: Math.max(1, Number(jumlahUnit) || 1),
          estimasiMuatan: estimasiMuatan.trim() || undefined,
          tanggalJemput,
          waktuJemput,
          namaPemesan: namaPemesan.trim(),
          noTelepon: noTelepon.trim(),
          alamat: alamat.trim(),
          kelurahan: kelurahan.trim() || undefined,
          kecamatan: kecamatan.trim() || undefined,
          patokan: patokan.trim() || undefined,
          petugasId: petugasId ? Number(petugasId) : null,
          kendaraanId: kendaraanId ? Number(kendaraanId) : null,
          metodeBayar,
          statusBayar,
          setoranStatus:
            statusBayar === "lunas" && isCash && sudahDisetor ? "sudah_disetor" : "belum_disetor",
          biayaFinal: biayaFinal.trim() !== "" ? Number(biayaFinal) : null,
          jumlahDibayar: jumlahDibayar.trim() !== "" ? Number(jumlahDibayar) : null,
          catatanPetugas: catatanPetugas.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        showToast(`Order manual ${json.data?.noOrder || ""} berhasil dibuat`, "success");
        resetForm();
        onCreated();
        onClose();
      } else {
        showToast(json.error || "Gagal membuat order manual", "error");
      }
    } catch {
      showToast("Gagal menghubungi server", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-800 shrink-0">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                Input Order Manual (Loket / Telepon / WA)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Buat pesanan baru langsung oleh kasir atau admin beserta pembayaran tunai di loket.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
            {/* Kategori & Muatan */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Kategori Layanan Pickup *
                </label>
                <select
                  required
                  value={kategoriPickupId}
                  onChange={(e) => setKategoriPickupId(e.target.value)}
                  disabled={loadingCats}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-semibold text-slate-900 dark:text-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nama} (Rp {c.tarifDasar.toLocaleString("id-ID")})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Jumlah ({selectedCat?.satuanMuatan || "unit"})
                </label>
                <input
                  type="number"
                  min={1}
                  value={jumlahUnit}
                  onChange={(e) => setJumlahUnit(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-bold text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Keterangan Muatan
                </label>
                <input
                  type="text"
                  value={estimasiMuatan}
                  onChange={(e) => setEstimasiMuatan(e.target.value)}
                  placeholder={selectedCat ? `${jumlahUnit} ${selectedCat.satuanMuatan}` : "10 karung"}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Tanggal Jemput *
                </label>
                <input
                  type="date"
                  required
                  value={tanggalJemput}
                  onChange={(e) => setTanggalJemput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Shift
                </label>
                <select
                  value={waktuJemput}
                  onChange={(e) => setWaktuJemput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
                >
                  <option value="pagi">Pagi (08:00 - 12:00)</option>
                  <option value="siang">Siang (13:00 - 17:00)</option>
                  <option value="fleksibel">Fleksibel</option>
                </select>
              </div>
            </div>

            {/* Pemesan & Lokasi */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Nama Pemesan *
                </label>
                <input
                  type="text"
                  required
                  value={namaPemesan}
                  onChange={(e) => setNamaPemesan(e.target.value)}
                  placeholder="Nama warga / pemesan"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  No WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  value={noTelepon}
                  onChange={(e) => setNoTelepon(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                Alamat Lengkap Penjemputan *
              </label>
              <textarea
                rows={2}
                required
                value={alamat}
                onChange={(e) => setAlamat(e.target.value)}
                placeholder="Jl. / Blok / Nomor Rumah..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={kelurahan}
                onChange={(e) => setKelurahan(e.target.value)}
                placeholder="Kelurahan (opsional)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={kecamatan}
                onChange={(e) => setKecamatan(e.target.value)}
                placeholder="Kecamatan (opsional)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={patokan}
                onChange={(e) => setPatokan(e.target.value)}
                placeholder="Patokan lokasi"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
              />
            </div>

            {/* Penugasan Opsional */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Assign Driver (Opsional)
                </label>
                <select
                  value={petugasId}
                  onChange={(e) => {
                    setPetugasId(e.target.value);
                    if (e.target.value && !kendaraanId) {
                      const k = kendaraanList.find(
                        (item) => item.petugas?.id === Number(e.target.value)
                      );
                      if (k) setKendaraanId(String(k.id));
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
                >
                  <option value="">-- Belum Ditugaskan --</option>
                  {petugasList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Armada (Opsional)
                </label>
                <select
                  value={kendaraanId}
                  onChange={(e) => setKendaraanId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
                >
                  <option value="">-- Belum Ditugaskan --</option>
                  {kendaraanList.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.platNomor || k.nama} - {k.nama}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Kasir / Cash Register Box */}
            <div className="p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-black text-emerald-900 dark:text-emerald-300">
                  Pembayaran &amp; Kasir Loket
                </span>
                <span className="text-[11px] font-bold text-slate-700 dark:text-zinc-300">
                  Estimasi Sistem: Rp {estimasiBiaya.toLocaleString("id-ID")}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                    Biaya Final Deal (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder={String(estimasiBiaya)}
                    value={biayaFinal}
                    onChange={(e) => setBiayaFinal(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                    Metode Bayar
                  </label>
                  <select
                    value={metodeBayar}
                    onChange={(e) => setMetodeBayar(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-bold text-slate-900 dark:text-white"
                  >
                    <option value="tunai">Tunai Loket</option>
                    <option value="cod">COD (Tagih di Lokasi)</option>
                    <option value="qris">QRIS</option>
                    <option value="transfer">Transfer Bank</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                    Status Bayar
                  </label>
                  <select
                    value={statusBayar}
                    onChange={(e) => setStatusBayar(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-bold text-slate-900 dark:text-white"
                  >
                    <option value="belum_bayar">Belum Bayar</option>
                    <option value="lunas">Lunas</option>
                  </select>
                </div>
              </div>

              {statusBayar === "lunas" && isCashPickupMethod(metodeBayar) && (
                <div className="space-y-2 pt-1 border-t border-emerald-200/60 dark:border-emerald-800/50">
                  <div className="grid grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                        Uang Tunai Diterima (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder={String(effectiveBill)}
                        value={jumlahDibayar}
                        onChange={(e) => setJumlahDibayar(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-2">
                      <span className="text-[10px] text-slate-400 block">Kembalian</span>
                      <span
                        className={`font-black text-sm tabular-nums ${
                          settlement && !settlement.cukup
                            ? "text-rose-600"
                            : "text-emerald-700 dark:text-emerald-400"
                        }`}
                      >
                        {settlement
                          ? settlement.cukup
                            ? `Rp ${settlement.kembalian.toLocaleString("id-ID")}`
                            : "Kurang bayar!"
                          : "Rp 0"}
                      </span>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sudahDisetor}
                      onChange={(e) => setSudahDisetor(e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-700"
                    />
                    <span className="text-[11px] font-bold text-slate-800 dark:text-zinc-200">
                      Langsung catat masuk laci Cash Register kasir
                    </span>
                  </label>
                </div>
              )}
            </div>

            <div>
              <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                Catatan Admin / Driver
              </label>
              <input
                type="text"
                value={catatanPetugas}
                onChange={(e) => setCatatanPetugas(e.target.value)}
                placeholder="Catatan akses lokasi / kesepakatan harga..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="px-5 py-3.5 border-t border-slate-100 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/80 shrink-0 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 active:scale-95 transition-all"
            >
              {submitting ? "Menyimpan..." : "Buat Order Pickup"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
