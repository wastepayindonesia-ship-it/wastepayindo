"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  PackageCheck,
  Search,
  RefreshCw,
  Clock,
  Calendar,
  MapPin,
  Truck,
  UserCheck,
  CheckCircle2,
  X,
  ExternalLink,
  MessageCircle,
  Eye,
  Edit3,
  DollarSign,
  Send,
  Receipt,
  ChevronLeft,
  ChevronRight,
  Scale,
  Plus,
  Download,
  Printer,
} from "lucide-react";
import { useToast } from "@/components/Toast";
import { todayLocalISO } from "@/lib/utils";
import {
  computeCashPaymentSettlement,
  isCashPickupMethod,
  normalizeWaPhone,
  resolveEffectiveAmount,
  resolveEffectivePaymentMethod,
  resolveSetoranStatus,
  type PickupCashRegisterSummary,
} from "@/lib/pickup-helpers";
import CashRegisterPanel, { type DatePreset } from "@/components/pickup/CashRegisterPanel";
import ForwardPickupModal from "@/components/pickup/ForwardPickupModal";
import CreatePickupModal from "@/components/pickup/CreatePickupModal";
import type { KendaraanItem, PesananPickup, PetugasItem } from "@/components/pickup/PickupTypes";

const STATUS_TABS = [
  { id: "semua", label: "Semua" },
  { id: "menunggu_konfirmasi", label: "Menunggu Konfirmasi" },
  { id: "dikonfirmasi", label: "Dikonfirmasi" },
  { id: "ditugaskan", label: "Ditugaskan" },
  { id: "otw", label: "OTW" },
  { id: "dijemput", label: "Dijemput" },
  { id: "selesai", label: "Selesai" },
  { id: "dibatalkan", label: "Dibatalkan" },
];

const STATUS_BADGES: Record<string, { label: string; bg: string; text: string; border: string }> = {
  menunggu_konfirmasi: {
    label: "Menunggu Konfirmasi",
    bg: "bg-amber-50 dark:bg-amber-950/40",
    text: "text-amber-700 dark:text-amber-400",
    border: "border-amber-200 dark:border-amber-800",
  },
  dikonfirmasi: {
    label: "Dikonfirmasi",
    bg: "bg-blue-50 dark:bg-blue-950/40",
    text: "text-blue-700 dark:text-blue-400",
    border: "border-blue-200 dark:border-blue-800",
  },
  ditugaskan: {
    label: "Ditugaskan",
    bg: "bg-indigo-50 dark:bg-indigo-950/40",
    text: "text-indigo-700 dark:text-indigo-400",
    border: "border-indigo-200 dark:border-indigo-800",
  },
  otw: {
    label: "Armada OTW",
    bg: "bg-purple-50 dark:bg-purple-950/40",
    text: "text-purple-700 dark:text-purple-400",
    border: "border-purple-200 dark:border-purple-800",
  },
  dijemput: {
    label: "Sedang Dimuat",
    bg: "bg-teal-50 dark:bg-teal-950/40",
    text: "text-teal-700 dark:text-teal-400",
    border: "border-teal-200 dark:border-teal-800",
  },
  selesai: {
    label: "Selesai",
    bg: "bg-emerald-50 dark:bg-emerald-950/40",
    text: "text-emerald-700 dark:text-emerald-400",
    border: "border-emerald-200 dark:border-emerald-800",
  },
  dibatalkan: {
    label: "Dibatalkan",
    bg: "bg-rose-50 dark:bg-rose-950/40",
    text: "text-rose-700 dark:text-rose-400",
    border: "border-rose-200 dark:border-rose-800",
  },
};

function computeDateRangeForPreset(preset: DatePreset): { from: string; to: string } {
  const today = new Date();
  const to = todayLocalISO(today);
  if (preset === "hari_ini") return { from: to, to };
  if (preset === "7_hari") {
    const start = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000);
    return { from: todayLocalISO(start), to };
  }
  if (preset === "bulan_ini") {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return { from: todayLocalISO(start), to };
  }
  return { from: "", to: "" };
}

export default function PickupInsidentalPage() {
  const { showToast } = useToast();

  const [orders, setOrders] = useState<PesananPickup[]>([]);
  const [summary, setSummary] = useState<PickupCashRegisterSummary | null>(null);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 24, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [activeStatus, setActiveStatus] = useState("semua");
  const [statusBayarFilter, setStatusBayarFilter] = useState("semua");
  const [metodeBayarFilter, setMetodeBayarFilter] = useState("semua");
  const [setoranFilter, setSetoranFilter] = useState("semua");
  const [petugasFilter, setPetugasFilter] = useState("semua");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("semua");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  // Resource dropdowns
  const [petugasList, setPetugasList] = useState<PetugasItem[]>([]);
  const [kendaraanList, setKendaraanList] = useState<KendaraanItem[]>([]);

  // Modal Kelola / Kasir
  const [selectedOrder, setSelectedOrder] = useState<PesananPickup | null>(null);
  const [editStatus, setEditStatus] = useState("");
  const [editPetugasId, setEditPetugasId] = useState<number | string>("");
  const [editKendaraanId, setEditKendaraanId] = useState<number | string>("");
  const [editBiayaFinal, setEditBiayaFinal] = useState<string>("");
  const [editBiayaTambahan, setEditBiayaTambahan] = useState<string>("0");
  const [editDiskon, setEditDiskon] = useState<string>("0");
  const [editAlasanHarga, setEditAlasanHarga] = useState<string>("");
  const [editStatusBayar, setEditStatusBayar] = useState("belum_bayar");
  const [editMetodeAktual, setEditMetodeAktual] = useState("cod");
  const [editJumlahDibayar, setEditJumlahDibayar] = useState<string>("");
  const [editSudahDisetor, setEditSudahDisetor] = useState<boolean>(false);
  const [editCatatan, setEditCatatan] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Modal Forward Detail Pesanan
  const [forwardOrder, setForwardOrder] = useState<PesananPickup | null>(null);

  // Modal Input Order Manual
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Modal Foto Preview
  const [previewFoto, setPreviewFoto] = useState<{ url: string; caption: string } | null>(null);

  const exportCsvUrl = useMemo(() => {
    const q = new URLSearchParams();
    if (activeStatus !== "semua") q.set("status", activeStatus);
    if (statusBayarFilter !== "semua") q.set("statusBayar", statusBayarFilter);
    if (metodeBayarFilter !== "semua") q.set("metodeBayar", metodeBayarFilter);
    if (setoranFilter !== "semua") q.set("setoranStatus", setoranFilter);
    if (petugasFilter !== "semua") q.set("petugasId", petugasFilter);
    if (dateFrom) q.set("dateFrom", dateFrom);
    if (dateTo) q.set("dateTo", dateTo);
    if (debouncedSearch) q.set("search", debouncedSearch);
    return `/api/admin/pickup/orders/export?${q.toString()}`;
  }, [
    activeStatus,
    statusBayarFilter,
    metodeBayarFilter,
    setoranFilter,
    petugasFilter,
    dateFrom,
    dateTo,
    debouncedSearch,
  ]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Escape handler for edit & preview modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (previewFoto) setPreviewFoto(null);
        else if (selectedOrder) setSelectedOrder(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewFoto, selectedOrder]);

  // Fetch Petugas & Kendaraan
  useEffect(() => {
    async function fetchResources() {
      try {
        const [resPetugas, resKendaraan] = await Promise.all([
          fetch("/api/petugas"),
          fetch("/api/kendaraan"),
        ]);
        if (resPetugas.ok) {
          const data = await resPetugas.json();
          setPetugasList(Array.isArray(data) ? data : []);
        }
        if (resKendaraan.ok) {
          const data = await resKendaraan.json();
          setKendaraanList(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error("Gagal load petugas / armada:", err);
      }
    }
    fetchResources();
  }, []);

  // Fetch Orders
  const fetchOrders = useCallback(async () => {
    try {
      setRefreshing(true);
      const q = new URLSearchParams();
      if (activeStatus !== "semua") q.set("status", activeStatus);
      if (statusBayarFilter !== "semua") q.set("statusBayar", statusBayarFilter);
      if (metodeBayarFilter !== "semua") q.set("metodeBayar", metodeBayarFilter);
      if (setoranFilter !== "semua") q.set("setoranStatus", setoranFilter);
      if (petugasFilter !== "semua") q.set("petugasId", petugasFilter);
      if (dateFrom) q.set("dateFrom", dateFrom);
      if (dateTo) q.set("dateTo", dateTo);
      if (debouncedSearch) q.set("search", debouncedSearch);
      q.set("page", String(page));
      q.set("limit", "24");

      const res = await fetch(`/api/admin/pickup/orders?${q.toString()}`);
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        setOrders(json.data);
        if (json.summary) setSummary(json.summary);
        if (json.pagination) setPagination(json.pagination);
      } else {
        showToast(json.error || "Gagal memuat daftar pesanan pickup", "error");
      }
    } catch {
      showToast("Gagal memuat pesanan pickup", "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    activeStatus,
    statusBayarFilter,
    metodeBayarFilter,
    setoranFilter,
    petugasFilter,
    dateFrom,
    dateTo,
    debouncedSearch,
    page,
    showToast,
  ]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleSelectDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    setPage(1);
    if (preset !== "custom") {
      const range = computeDateRangeForPreset(preset);
      setDateFrom(range.from);
      setDateTo(range.to);
    }
  };

  const openEditModal = (order: PesananPickup) => {
    setSelectedOrder(order);
    setEditStatus(order.status);
    setEditPetugasId(order.petugasId ?? "");
    setEditKendaraanId(order.kendaraanId ?? "");
    setEditBiayaFinal(order.biayaFinal !== null ? String(order.biayaFinal) : "");
    setEditBiayaTambahan(String(order.biayaTambahan ?? 0));
    setEditDiskon(String(order.diskon ?? 0));
    setEditAlasanHarga(order.alasanPenyesuaianHarga ?? "");
    setEditStatusBayar(order.statusBayar);
    setEditMetodeAktual(resolveEffectivePaymentMethod(order));
    setEditJumlahDibayar(
      order.jumlahDibayar !== null && order.jumlahDibayar !== undefined
        ? String(order.jumlahDibayar)
        : ""
    );
    setEditSudahDisetor(order.setoranStatus === "sudah_disetor");
    setEditCatatan(order.catatanPetugas ?? "");
  };

  const liveKembalian = useMemo(() => {
    if (!selectedOrder) return null;
    const bill =
      editBiayaFinal.trim() !== ""
        ? Number(editBiayaFinal)
        : selectedOrder.estimasiBiaya +
          (Number(editBiayaTambahan) || 0) -
          (Number(editDiskon) || 0);
    if (editJumlahDibayar.trim() === "") return null;
    return computeCashPaymentSettlement(bill, Number(editJumlahDibayar));
  }, [selectedOrder, editBiayaFinal, editBiayaTambahan, editDiskon, editJumlahDibayar]);

  const handleRecalcFinal = (tambahanStr: string, diskonStr: string) => {
    if (!selectedOrder) return;
    const base = selectedOrder.estimasiBiaya;
    const add = Math.max(0, Number(tambahanStr) || 0);
    const disc = Math.max(0, Number(diskonStr) || 0);
    setEditBiayaFinal(String(Math.max(0, Math.round(base + add - disc))));
  };

  const handleSaveEdit = async () => {
    if (!selectedOrder) return;
    setSavingEdit(true);
    try {
      const nextSetoranStatus = resolveSetoranStatus(
        editMetodeAktual,
        editStatusBayar,
        editSudahDisetor ? "sudah_disetor" : "belum_disetor"
      );

      const res = await fetch(`/api/admin/pickup/orders/${selectedOrder.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: editStatus,
          petugasId: editPetugasId ? Number(editPetugasId) : null,
          kendaraanId: editKendaraanId ? Number(editKendaraanId) : null,
          biayaFinal: editBiayaFinal.trim() !== "" ? Number(editBiayaFinal) : null,
          biayaTambahan: Number(editBiayaTambahan) || 0,
          diskon: Number(editDiskon) || 0,
          alasanPenyesuaianHarga: editAlasanHarga.trim() || null,
          statusBayar: editStatusBayar,
          metodeBayarAktual: editMetodeAktual,
          jumlahDibayar: editJumlahDibayar.trim() !== "" ? Number(editJumlahDibayar) : null,
          setoranStatus: nextSetoranStatus,
          catatanPetugas: editCatatan,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        showToast("Perubahan pesanan & kasir berhasil disimpan", "success");
        setSelectedOrder(null);
        fetchOrders();
      } else {
        showToast(json.error || "Gagal menyimpan perubahan", "error");
      }
    } catch {
      showToast("Gagal menyimpan perubahan ke server", "error");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto pb-20">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-600/10 dark:bg-teal-500/20 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <PackageCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-white">
              Pickup Sampah Sekali Angkut
            </h1>
            <p className="text-xs md:text-sm text-slate-500 dark:text-zinc-400">
              Manajemen penjemputan on-demand, forward detail pesanan ke driver, dan cash register kasir.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-teal-600 hover:bg-teal-700 text-white active:scale-95 transition-all shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Order Manual</span>
          </button>
          <a
            href={exportCsvUrl}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 active:scale-95 transition-all shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </a>
          <Link
            href="/rekonsiliasi"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/40 active:scale-95 transition-all shadow-sm"
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Rekonsiliasi Kas</span>
          </Link>
          <Link
            href="/manajemen-tarif?tab=pickup"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 active:scale-95 transition-all shadow-sm"
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>Tarif Pickup</span>
          </Link>
          <button
            type="button"
            onClick={() => fetchOrders()}
            disabled={refreshing}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 active:scale-95 transition-all shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-teal-600" : ""}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Operational KPI Cards (Server-Computed, Accurate across pagination) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-sm">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Order Periode Ini
          </span>
          <span className="text-2xl font-black text-slate-900 dark:text-white mt-1 block tabular-nums">
            {summary?.totalOrder ?? 0}
          </span>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 block">
            Termasuk {summary?.counts.dibatalkan ?? 0} dibatalkan
          </span>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-amber-200/70 dark:border-amber-900/50 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider block">
              Menunggu
            </span>
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
          </div>
          <span className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1 block tabular-nums">
            {summary?.counts.menunggu ?? 0}
          </span>
          <span className="text-[10px] text-amber-700/80 dark:text-amber-400/80 mt-0.5 block">
            Perlu konfirmasi &amp; forward
          </span>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-blue-200/70 dark:border-blue-900/50 rounded-2xl p-4 shadow-sm">
          <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider block">
            Dalam Proses
          </span>
          <span className="text-2xl font-black text-blue-700 dark:text-blue-300 mt-1 block tabular-nums">
            {summary?.counts.aktif ?? 0}
          </span>
          <span className="text-[10px] text-blue-600/80 dark:text-blue-400/80 mt-0.5 block">
            Ditugaskan / OTW / Muat
          </span>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-emerald-200/70 dark:border-emerald-900/50 rounded-2xl p-4 shadow-sm">
          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block">
            Selesai Angkut
          </span>
          <span className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1 block tabular-nums">
            {summary?.counts.selesai ?? 0}
          </span>
          <span className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5 block">
            {summary?.counts.lunas ?? 0} transaksi lunas
          </span>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-zinc-900 border border-teal-200/80 dark:border-teal-900/50 rounded-2xl p-4 shadow-sm">
          <span className="text-[11px] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wider block">
            Kas Diterima (Lunas)
          </span>
          <span className="text-xl font-black text-teal-700 dark:text-teal-300 mt-1 block tabular-nums truncate">
            Rp {(summary?.totalLunas ?? 0).toLocaleString("id-ID")}
          </span>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 block tabular-nums">
            Omzet aktif: Rp {(summary?.grossOrderNonBatal ?? 0).toLocaleString("id-ID")}
          </span>
        </div>
      </div>

      {/* Cash Register & Driver Setoran Panel */}
      <CashRegisterPanel
        summary={summary}
        datePreset={datePreset}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onSelectPreset={handleSelectDatePreset}
        onChangeCustomRange={(from, to) => {
          setDateFrom(from);
          setDateTo(to);
          setPage(1);
        }}
        onSettled={fetchOrders}
      />

      {/* Filter & Search Bar */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          <div className="relative lg:col-span-4">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
            <input
              type="text"
              placeholder="Cari No Order, Nama, No WA, Alamat..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:col-span-8 gap-2">
            <select
              value={statusBayarFilter}
              onChange={(e) => {
                setStatusBayarFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200"
            >
              <option value="semua">Semua Status Bayar</option>
              <option value="lunas">Sudah Lunas</option>
              <option value="belum_bayar">Belum Bayar (Piutang)</option>
            </select>

            <select
              value={metodeBayarFilter}
              onChange={(e) => {
                setMetodeBayarFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200"
            >
              <option value="semua">Semua Metode Bayar</option>
              <option value="cod">COD (Bayar di Lokasi)</option>
              <option value="tunai">Tunai Loket</option>
              <option value="qris">QRIS</option>
              <option value="transfer">Transfer Bank</option>
            </select>

            <select
              value={setoranFilter}
              onChange={(e) => {
                setSetoranFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200"
            >
              <option value="semua">Semua Status Kas</option>
              <option value="belum_disetor">Belum Disetor / Driver</option>
              <option value="sudah_disetor">Sudah Masuk Laci Kasir</option>
              <option value="non_tunai">Non-Tunai (Bank/QRIS)</option>
            </select>

            <select
              value={petugasFilter}
              onChange={(e) => {
                setPetugasFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200"
            >
              <option value="semua">Semua Driver</option>
              <option value="unassigned">Belum Ada Driver</option>
              {petugasList.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.nama}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Horizontal Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {STATUS_TABS.map((tab) => {
            const active = activeStatus === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveStatus(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  active
                    ? "bg-teal-600 text-white shadow-sm"
                    : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Order List */}
      {loading ? (
        <div className="py-20 text-center">
          <div className="w-10 h-10 border-4 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-bold text-slate-500 dark:text-zinc-400">
            Memuat pesanan penjemputan...
          </p>
        </div>
      ) : orders.length === 0 ? (
        <div className="py-16 text-center bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-3xl p-6">
          <PackageCheck className="w-12 h-12 text-slate-300 dark:text-zinc-700 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800 dark:text-zinc-200">
            Tidak ada pesanan pickup
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
            Belum ada data pesanan penjemputan sampah untuk filter atau periode ini.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {orders.map((order) => {
              const badge = STATUS_BADGES[order.status] || {
                label: order.status,
                bg: "bg-slate-100",
                text: "text-slate-700",
                border: "border-slate-200",
              };

              const waPhone = normalizeWaPhone(order.noTelepon);
              const metodeEfektif = resolveEffectivePaymentMethod(order);
              const nominalEfektif = resolveEffectiveAmount(order);
              const isCash = isCashPickupMethod(metodeEfektif);

              return (
                <div
                  key={order.id}
                  className="bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:border-teal-400/70 transition-all space-y-4"
                >
                  {/* Header Card */}
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black font-mono text-slate-400 uppercase tracking-wider">
                            {order.noOrder}
                          </span>
                          <Link
                            href={`/pickup/order/${encodeURIComponent(order.noOrder)}`}
                            target="_blank"
                            className="text-slate-400 hover:text-teal-600"
                            title="Buka halaman tracking publik"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                        <h4 className="text-sm font-black text-slate-900 dark:text-white mt-0.5 truncate">
                          {order.kategoriPickup?.nama || "Pickup Sampah"}
                        </h4>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black border ${badge.bg} ${badge.text} ${badge.border} shrink-0`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    {/* Jadwal Jemput */}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-zinc-400 bg-slate-50 dark:bg-zinc-800/50 p-2 rounded-xl">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Calendar className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                        <span>{order.tanggalJemput.slice(0, 10)}</span>
                      </div>
                      <div className="flex items-center gap-1 text-slate-500">
                        <Clock className="w-3.5 h-3.5" />
                        <span className="capitalize">{order.waktuJemput || "Fleksibel"}</span>
                      </div>
                    </div>

                    {/* Detail Pemesan */}
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-slate-900 dark:text-white truncate">
                          {order.namaPemesan}
                        </p>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 shrink-0">
                          {order.noTelepon}
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5 text-slate-500 dark:text-zinc-400 text-[11px]">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400 mt-0.5" />
                        <span className="line-clamp-2">{order.alamat}</span>
                      </div>
                      {(order.kelurahan || order.kecamatan) && (
                        <p className="text-[10px] text-slate-500 dark:text-zinc-400 pl-5">
                          {[order.kelurahan ? `Kel. ${order.kelurahan}` : null, order.kecamatan ? `Kec. ${order.kecamatan}` : null]
                            .filter(Boolean)
                            .join(", ")}
                        </p>
                      )}
                      {order.patokan && (
                        <p className="text-[10px] text-slate-400 italic pl-5">
                          Patokan: {order.patokan}
                        </p>
                      )}
                    </div>

                    {/* Muatan & Cash Register Box */}
                    <div className="bg-teal-50/50 dark:bg-teal-950/20 border border-teal-100 dark:border-teal-900/40 rounded-xl p-2.5 text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-teal-800 dark:text-teal-300 font-bold">
                          Estimasi Muatan:
                        </span>
                        <span className="font-extrabold text-teal-900 dark:text-teal-200">
                          {order.estimasiMuatan}
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-teal-100 dark:border-teal-900/40">
                        <span className="text-[11px] text-slate-500">Biaya Tagihan:</span>
                        <div className="text-right">
                          <span className="font-black text-slate-900 dark:text-white tabular-nums">
                            Rp {nominalEfektif.toLocaleString("id-ID")}
                          </span>
                          {order.biayaFinal !== null && order.biayaFinal !== order.estimasiBiaya && (
                            <span className="text-[10px] text-slate-400 line-through ml-1.5 tabular-nums">
                              Rp {order.estimasiBiaya.toLocaleString("id-ID")}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Badges Metode + Status Bayar + Setoran Kasir */}
                      <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1">
                        <span className="px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-[10px] font-bold uppercase text-slate-700 dark:text-zinc-300">
                          {metodeEfektif}
                        </span>

                        <div className="flex items-center gap-1">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black ${
                              order.statusBayar === "lunas"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                            }`}
                          >
                            {order.statusBayar === "lunas" ? "LUNAS" : "BELUM BAYAR"}
                          </span>

                          {order.statusBayar === "lunas" && isCash && (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                order.setoranStatus === "sudah_disetor"
                                  ? "bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300"
                                  : "bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300"
                              }`}
                            >
                              {order.setoranStatus === "sudah_disetor" ? "Masuk Laci" : "Di Driver"}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Penugasan Lapangan & Forward Trail */}
                    <div className="space-y-1 text-xs pt-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400 flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5" /> Petugas:
                        </span>
                        <span className="font-bold text-slate-800 dark:text-zinc-200">
                          {order.petugas?.nama || "Belum Ditugaskan"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Truck className="w-3.5 h-3.5" /> Armada:
                        </span>
                        <span className="font-bold text-slate-800 dark:text-zinc-200">
                          {order.kendaraan
                            ? `${order.kendaraan.nama} (${order.kendaraan.platNomor || "-"})`
                            : "Belum Ditugaskan"}
                        </span>
                      </div>
                      {order.lastForwardedAt && (
                        <p className="text-[10px] text-teal-700 dark:text-teal-400 pt-0.5">
                          ✓ Diteruskan ke <b>{order.lastForwardedTo || "Tim"}</b> (
                          {new Date(order.lastForwardedAt).toLocaleString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          )
                        </p>
                      )}
                    </div>

                    {/* Preview Foto Buttons */}
                    <div className="flex flex-wrap gap-3 pt-1">
                      {order.fotoSampah && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewFoto({
                              url: order.fotoSampah!,
                              caption: `Foto Sampah — ${order.noOrder}`,
                            })
                          }
                          className="text-[11px] font-bold text-teal-600 dark:text-teal-400 flex items-center gap-1 hover:underline"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Foto Sampah</span>
                        </button>
                      )}

                      {order.fotoSelesai && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewFoto({
                              url: order.fotoSelesai!,
                              caption: `Bukti Selesai Angkut — ${order.noOrder}`,
                            })
                          }
                          className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 hover:underline"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Bukti Selesai</span>
                        </button>
                      )}

                      {order.buktiBayar && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewFoto({
                              url: order.buktiBayar!,
                              caption: `Bukti Pembayaran — ${order.noOrder}`,
                            })
                          }
                          className="text-[11px] font-bold text-sky-700 dark:text-sky-400 flex items-center gap-1 hover:underline"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>Bukti Bayar</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Footer Buttons */}
                  <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 shrink-0">
                      {waPhone && (
                        <a
                          href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                            `Halo Kak ${order.namaPemesan}, kami dari Layanan Pickup Sekali Angkut mengenai jadwal jemput No Order: ${order.noOrder}.`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 transition-all border border-emerald-200 dark:border-emerald-800"
                          title="Chat Pemesan via WhatsApp"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </a>
                      )}

                      {order.latitude && order.longitude && (
                        <a
                          href={`https://www.google.com/maps?q=${order.latitude},${order.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-xl bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 transition-all border border-slate-200 dark:border-zinc-700"
                          title="Buka Peta GPS"
                        >
                          <MapPin className="w-4 h-4 text-rose-500" />
                        </a>
                      )}

                      <Link
                        href={`/pickup-cetak/${order.id}`}
                        target="_blank"
                        className="p-2 rounded-xl bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 transition-all border border-slate-200 dark:border-zinc-700"
                        title="Cetak Nota / Kwitansi Kasir"
                      >
                        <Printer className="w-4 h-4" />
                      </Link>
                    </div>

                    <button
                      type="button"
                      onClick={() => setForwardOrder(order)}
                      className="px-2.5 py-2 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 active:scale-95"
                      title="Teruskan detail pesanan ke Driver / Grup WA"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Teruskan</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(order)}
                      className="flex-1 px-3 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 active:scale-95 shadow-sm"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Kelola &amp; Kasir</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl px-4 py-3 text-xs">
              <span className="text-slate-500 dark:text-zinc-400 font-medium">
                Halaman <b className="text-slate-900 dark:text-white">{pagination.page}</b> dari{" "}
                <b>{pagination.totalPages}</b> ({pagination.total} pesanan)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 font-bold text-slate-700 dark:text-zinc-200 disabled:opacity-40 flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 font-bold text-slate-700 dark:text-zinc-200 disabled:opacity-40 flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* MODAL KELOLA / ASSIGN & CASH REGISTER KASIR */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl max-w-lg w-full max-h-[92vh] flex flex-col p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-zinc-800 shrink-0">
              <div>
                <span className="text-[10px] font-mono font-black text-slate-400 block">
                  {selectedOrder.noOrder}
                </span>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Kelola Pesanan &amp; Kasir Pickup
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form Fields */}
            <div className="flex-1 min-h-0 overflow-y-auto py-3 space-y-4 text-xs pr-1">
              {/* Info Ringkas */}
              <div className="bg-slate-50 dark:bg-zinc-800/60 p-3 rounded-2xl space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">
                  {selectedOrder.namaPemesan} ({selectedOrder.noTelepon})
                </p>
                <p className="text-slate-500 dark:text-zinc-400">{selectedOrder.alamat}</p>
                <p className="text-teal-700 dark:text-teal-300 font-semibold">
                  {selectedOrder.kategoriPickup?.nama} • {selectedOrder.estimasiMuatan}
                </p>
              </div>

              {/* Status Order */}
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Status Penjemputan
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  <option value="menunggu_konfirmasi">Menunggu Konfirmasi</option>
                  <option value="dikonfirmasi">Dikonfirmasi (Siap Jadwal)</option>
                  <option value="ditugaskan">Ditugaskan ke Driver</option>
                  <option value="otw">Armada Sedang OTW</option>
                  <option value="dijemput">Sedang Dimuat / Dijemput</option>
                  <option value="selesai">Selesai (Sampah Terangkut)</option>
                  <option value="dibatalkan">Dibatalkan</option>
                </select>
              </div>

              {/* Penugasan Petugas & Kendaraan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                    Supir / Petugas Lapangan
                  </label>
                  <select
                    value={editPetugasId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditPetugasId(val);
                      if (val) {
                        if (["menunggu_konfirmasi", "dikonfirmasi"].includes(editStatus)) {
                          setEditStatus("ditugaskan");
                        }
                        if (!editKendaraanId) {
                          const matched = kendaraanList.find(
                            (k) => k.petugas?.id === Number(val)
                          );
                          if (matched) setEditKendaraanId(matched.id);
                        }
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <option value="">-- Belum Ditugaskan --</option>
                    {petugasList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama} {p.noTelepon ? `(${p.noTelepon})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                    Armada Kendaraan
                  </label>
                  <select
                    value={editKendaraanId}
                    onChange={(e) => setEditKendaraanId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <option value="">-- Belum Ditugaskan --</option>
                    {kendaraanList.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.platNomor || k.nama} - {k.nama} ({k.jenis})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Seksi Cash Register & Penyesuaian Tarif */}
              <div className="p-3.5 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-black text-emerald-900 dark:text-emerald-300">
                    Perhitungan Kasir &amp; Cash Register
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Estimasi Awal: Rp {selectedOrder.estimasiBiaya.toLocaleString("id-ID")}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-zinc-400 block mb-1 text-[11px]">
                      Tambahan (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editBiayaTambahan}
                      onChange={(e) => {
                        setEditBiayaTambahan(e.target.value);
                        handleRecalcFinal(e.target.value, editDiskon);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-zinc-400 block mb-1 text-[11px]">
                      Diskon (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editDiskon}
                      onChange={(e) => {
                        setEditDiskon(e.target.value);
                        handleRecalcFinal(editBiayaTambahan, e.target.value);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1 text-[11px]">
                      Biaya Final (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder={String(selectedOrder.estimasiBiaya)}
                      value={editBiayaFinal}
                      onChange={(e) => setEditBiayaFinal(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-zinc-900 font-black text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {(editBiayaFinal !== "" &&
                  Number(editBiayaFinal) !== selectedOrder.estimasiBiaya) && (
                  <input
                    type="text"
                    value={editAlasanHarga}
                    onChange={(e) => setEditAlasanHarga(e.target.value)}
                    placeholder="Alasan penyesuaian tarif (mis. tambah 4 karung puing)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white"
                  />
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                      Status Bayar
                    </label>
                    <select
                      value={editStatusBayar}
                      onChange={(e) => setEditStatusBayar(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-bold text-slate-900 dark:text-white"
                    >
                      <option value="belum_bayar">Belum Bayar</option>
                      <option value="lunas">Lunas</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                      Metode Bayar Aktual
                    </label>
                    <select
                      value={editMetodeAktual}
                      onChange={(e) => setEditMetodeAktual(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-bold text-slate-900 dark:text-white"
                    >
                      <option value="cod">COD (Bayar di Lokasi)</option>
                      <option value="tunai">Tunai Loket Kasir</option>
                      <option value="qris">QRIS</option>
                      <option value="transfer">Transfer Bank</option>
                      <option value="duitku">Gateway Duitku</option>
                    </select>
                  </div>
                </div>

                {editStatusBayar === "lunas" && isCashPickupMethod(editMetodeAktual) && (
                  <div className="space-y-2.5 pt-1 border-t border-emerald-200/60 dark:border-emerald-800/50">
                    <div className="grid grid-cols-2 gap-3 items-end">
                      <div>
                        <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                          Uang Tunai Diterima (Rp)
                        </label>
                        <input
                          type="number"
                          min={0}
                          placeholder={
                            editBiayaFinal || String(selectedOrder.estimasiBiaya)
                          }
                          value={editJumlahDibayar}
                          onChange={(e) => setEditJumlahDibayar(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-bold text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl px-3 py-2">
                        <span className="text-[10px] text-slate-400 block">Kembalian</span>
                        <span
                          className={`font-black text-sm tabular-nums ${
                            liveKembalian && !liveKembalian.cukup
                              ? "text-rose-600"
                              : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          {liveKembalian
                            ? liveKembalian.cukup
                              ? `Rp ${liveKembalian.kembalian.toLocaleString("id-ID")}`
                              : "Kurang bayar!"
                            : "Rp 0"}
                        </span>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer select-none bg-white dark:bg-zinc-900 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800">
                      <input
                        type="checkbox"
                        checked={editSudahDisetor}
                        onChange={(e) => setEditSudahDisetor(e.target.checked)}
                        className="w-4 h-4 rounded text-emerald-700"
                      />
                      <span className="text-[11px] font-bold text-slate-800 dark:text-zinc-200">
                        Uang tunai sudah disetor &amp; masuk laci Cash Register kasir
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {/* Catatan Admin / Petugas */}
              <div>
                <label className="font-bold text-slate-700 dark:text-zinc-300 block mb-1">
                  Catatan untuk Driver / Warga
                </label>
                <textarea
                  rows={2}
                  value={editCatatan}
                  onChange={(e) => setEditCatatan(e.target.value)}
                  placeholder="Instruksi khusus muatan, akses jalan masuk gang, dll..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-zinc-800 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const target = selectedOrder;
                  setSelectedOrder(null);
                  setForwardOrder(target);
                }}
                className="px-3.5 py-2.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Teruskan Detail</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-xl transition-all"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={savingEdit}
                  className="px-5 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95 disabled:opacity-50"
                >
                  {savingEdit ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL FORWARD DETAIL PESANAN */}
      <ForwardPickupModal
        order={forwardOrder}
        petugasList={petugasList}
        kendaraanList={kendaraanList}
        onClose={() => setForwardOrder(null)}
        onSuccess={fetchOrders}
      />

      {/* MODAL BUAT ORDER MANUAL */}
      <CreatePickupModal
        open={showCreateModal}
        petugasList={petugasList}
        kendaraanList={kendaraanList}
        onClose={() => setShowCreateModal(false)}
        onCreated={fetchOrders}
      />

      {/* MODAL FOTO PREVIEW */}
      {previewFoto && (
        <div
          onClick={() => setPreviewFoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full bg-white dark:bg-zinc-900 rounded-3xl overflow-hidden p-3 shadow-2xl space-y-2"
          >
            <div className="flex items-center justify-between px-2 pt-1">
              <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                {previewFoto.caption}
              </span>
              <button
                type="button"
                onClick={() => setPreviewFoto(null)}
                className="p-1.5 bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-white rounded-full hover:bg-slate-200 transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewFoto.url}
              alt={previewFoto.caption}
              className="w-full max-h-[75vh] object-contain rounded-2xl bg-slate-50 dark:bg-zinc-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}
