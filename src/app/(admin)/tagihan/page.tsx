"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { formatRupiah, formatDate } from "@/lib/utils";
import { getBrandConfig } from "@/lib/brand";
import { useToast } from "@/components/Toast";
import { duitkuChannelLabel } from "@/lib/duitku-channels";
import { useUser } from "@/hooks/useUser";
import { hitungRincian, buildDirectWaLinkTagihan } from "@/lib/invoice-format";
import { X, Search, Check, AlertCircle, Sparkles, Send, Upload, ExternalLink, RefreshCw, Printer, ShieldCheck, FileText, ChevronDown, Clock, Users, SlidersHorizontal, CreditCard, MessageCircle } from "lucide-react";
import ModalBayarKolektif from "@/components/ModalBayarKolektif";
import EmbrixInvoiceDrawer, { getStatusPillInfo } from "@/components/tagihan/EmbrixInvoiceDrawer";
import EmbrixClientsGrid from "@/components/tagihan/EmbrixClientsGrid";
import ClientPortal from "@/components/ui/ClientPortal";
import { kompresGambar, formatMediaUrl } from "@/lib/foto";

const METODE_LABEL: Record<string, string> = {
  tunai: "Tunai",
  transfer: "Transfer Bank",
  ewallet: "E-Wallet",
  qris: "QRIS",
  virtual_account: "Virtual Account",
  duitku: "Payment Gateway",
};

function labelMetode(metode: string) {
  if (metode.startsWith("duitku")) {
    return duitkuChannelLabel(metode.replace(/^duitku(\s*[:|-]\s*)?/, ""));
  }
  return METODE_LABEL[metode] || metode;
}

type Tagihan = {
  id: number;
  noInvoice?: string;
  bulan: number;
  tahun: number;
  jumlah: number;
  denda?: number;
  status: string;
  jatuhTempo: string;
  tanggalLunas?: string;
  pelanggan: {
    id: number;
    nama: string;
    alamat: string;
    noTelepon: string;
    kodePelanggan?: string;
    kategori?: string;
    customTarif?: number;
    rtRw?: string | null;
    createdAt?: string;
    kelurahanId?: number | null;
    kelurahan?: {
      id: number;
      nama: string;
      kecamatan?: string | null;
    } | null;
    wilayah?: {
      id: number;
      nama: string;
      rt?: string | null;
      rw?: string | null;
      zonaId?: number | null;
      zona?: {
        id: number;
        nama: string;
        warna?: string | null;
      } | null;
    } | null;
  };
  pembayaran: { id: number; jumlah: number; metode: string; status: string; createdAt: string; buktiBayar?: string | null }[];
};

type KelurahanItem = {
  id: number;
  nama: string;
  kecamatan?: string | null;
};

type ZonaItem = {
  id: number;
  nama: string;
  keterangan?: string | null;
  warna?: string | null;
  kelurahanId: number;
  kelurahan?: { id: number; nama: string } | null;
};

type WilayahItem = {
  id: number;
  nama: string;
  rt?: string | null;
  rw?: string | null;
  kelurahanId?: number | null;
  zonaId?: number | null;
  zona?: { id: number; nama: string; warna?: string | null } | null;
  kelurahanRef?: { nama: string } | null;
};

type BlastRecipient = {
  pelangganId: number;
  nama: string;
  noTelepon: string;
  tagihanId: number;
  noInvoice: string;
  total: number;
  denda: number;
  status: string;
  rtRw: string;
  zonaNama?: string;
  zonaWarna?: string | null;
  kelurahanNama?: string;
  waLink?: string;
};

type BlastPreviewData = {
  totalWarga: number;
  totalNominal: number;
  sampleMessage: string;
  recipients: BlastRecipient[];
  isWaConfigured: boolean;
  zonaNama?: string | null;
};

type BlastResultData = {
  message: string;
  autoSend: boolean;
  hasil: {
    batchId?: string;
    total: number;
    terkirim: number;
    pending: number;
    gagal: number;
    links?: Array<{ pelangganId: number; nama: string; noTelepon: string; link: string }>;
  };
};

type PembayaranPending = {
  id: number;
  jumlah: number;
  metode: string;
  catatan?: string;
  buktiBayar?: string | null;
  createdAt: string;
  pelanggan: { id: number; nama: string; kodePelanggan: string };
  tagihan: { bulan: number; tahun: number; jumlah: number };
  duitkuTransaction?: { orderId: string; statusCode?: string | null; paymentUrl?: string | null } | null;
};

type PreviewItem = {
  pelangganId: number;
  nama: string;
  kodePelanggan: string;
  kategori: string;
  noTelepon: string | null;
  paket: string | null;
  jumlah: number;
  createdAt?: string;
  hariSiklus?: number;
  jatuhTempo?: string;
};

function isGateway(metode: string) {
  return metode.startsWith("duitku");
}

export default function TagihanPage() {
  const { user } = useUser();
  const isPetugas = user?.role === "petugas";
  const canManageBilling = user?.role === "admin" || user?.role === "superadmin";
  const { showToast } = useToast();
  const [tagihan, setTagihan] = useState<Tagihan[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortConfig, setSortConfig] = useState<{key: "kode" | "nama" | null, direction: "asc" | "desc"}>({ key: null, direction: "asc" });

  const handleSort = (key: "kode" | "nama") => {
    let direction: "asc" | "desc" = "asc";
    if (sortConfig.key === key && sortConfig.direction === "asc") {
      direction = "desc";
    }
    setSortConfig({ key, direction });
  };
  const [pageSize, setPageSize] = useState(25);
  const [pending, setPending] = useState<PembayaranPending[]>([]);
  const [loading, setLoading] = useState(true);
  const [bulan, setBulan] = useState((new Date().getMonth() + 1).toString());
  const [tahun, setTahun] = useState(new Date().getFullYear().toString());
  const [status, setStatus] = useState("");

  // Master Data Wilayah & Zona
  const [kelurahanList, setKelurahanList] = useState<KelurahanItem[]>([]);
  const [zonaList, setZonaList] = useState<ZonaItem[]>([]);
  const [wilayahList, setWilayahList] = useState<WilayahItem[]>([]);

  // Filter Active State
  const [kelurahanId, setKelurahanId] = useState("");
  const [zonaId, setZonaId] = useState("");
  const [wilayahId, setWilayahId] = useState("");
  const [rtFilter, setRtFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "clients">("all");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null);
  const [showAreaFilters, setShowAreaFilters] = useState(false);

  // Bayar Kolektif Modal State
  const [showKolektifModal, setShowKolektifModal] = useState(false);
  const [showActionDropdown, setShowActionDropdown] = useState(false);

  // Blast WA Modal State
  const [showBlastModal, setShowBlastModal] = useState(false);
  const [blastKelurahanId, setBlastKelurahanId] = useState("");
  const [blastZonaId, setBlastZonaId] = useState("");
  const [blastWilayahId, setBlastWilayahId] = useState("");
  const [blastRt, setBlastRt] = useState("");
  const [blastStatusFilter, setBlastStatusFilter] = useState("semua_belum_lunas");
  const [blastBulan, setBlastBulan] = useState((new Date().getMonth() + 1).toString());
  const [blastTahun, setBlastTahun] = useState(new Date().getFullYear().toString());
  const [blastLoading, setBlastLoading] = useState(false);
  const [blastSending, setBlastSending] = useState(false);
  const [blastPreview, setBlastPreview] = useState<BlastPreviewData | null>(null);
  const [blastResult, setBlastResult] = useState<BlastResultData | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const [showGenerate, setShowGenerate] = useState(false);
  const [showAutoGenerate, setShowAutoGenerate] = useState(false);
  const [autoResult, setAutoResult] = useState<{ message: string; created: number; skipped: number } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [preview, setPreview] = useState<PreviewItem[] | null>(null);
  const [selectedPreviewIds, setSelectedPreviewIds] = useState<Set<number>>(new Set());
  const [previewSearchQuery, setPreviewSearchQuery] = useState("");
  const [previewSortConfig, setPreviewSortConfig] = useState<{ key: keyof PreviewItem; direction: "asc" | "desc" } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showBayar, setShowBayar] = useState<{ tagihanId: number; pelangganId: number; jumlah: number } | null>(null);
  const [durasiBulan, setDurasiBulan] = useState<number>(1);
  const [checkingGatewayId, setCheckingGatewayId] = useState<number | null>(null);
  const [blastSafeMode, setBlastSafeMode] = useState<boolean>(true);
  const [formBayar, setFormBayar] = useState({ metode: "transfer", catatan: "", buktiBayar: "" });

  // Ringkasan Cashflow Real-time (Embrix 4-stat KPI + chip counts)
  const summaryCashflow = useMemo(() => {
    let totalTagihan = 0;
    let digitalTotal = 0;
    let tunaiTotal = 0;
    let waitingTotal = 0;
    let waitingCount = 0;
    let tunggakanTotal = 0;
    let tunggakanCount = 0;
    let belumBayarCount = 0;
    let lunasTotal = 0;
    let lunasCount = 0;

    tagihan.forEach((t) => {
      const nominal = t.jumlah + (t.denda || 0);
      totalTagihan += nominal;

      if (t.status === "lunas") {
        lunasCount++;
        lunasTotal += nominal;
        const verifiedPayments = t.pembayaran.filter((pb) => pb.status === "terverifikasi");
        if (verifiedPayments.length > 0) {
          verifiedPayments.forEach((pb) => {
            if (pb.metode === "tunai") {
              tunaiTotal += pb.jumlah;
            } else {
              digitalTotal += pb.jumlah;
            }
          });
        } else {
          tunaiTotal += nominal;
        }
      } else if (t.status === "tunggakan") {
        tunggakanTotal += nominal;
        tunggakanCount++;
        waitingTotal += nominal;
        waitingCount++;
      } else {
        belumBayarCount++;
        waitingTotal += nominal;
        waitingCount++;
      }
    });

    const clientCount = new Set(tagihan.map((t) => t.pelanggan.id)).size;

    return {
      totalTagihan,
      digitalTotal,
      tunaiTotal,
      waitingTotal,
      waitingCount,
      tunggakanTotal,
      tunggakanCount,
      belumBayarCount,
      lunasTotal,
      lunasCount,
      clientCount,
    };
  }, [tagihan]);

  const selectedInvoice = useMemo(
    () => (selectedInvoiceId ? tagihan.find((t) => t.id === selectedInvoiceId) || null : null),
    [tagihan, selectedInvoiceId]
  );

  // Cek Status Gateway Duitku on-demand
  async function handleCheckGateway(tagihanId: number) {
    setCheckingGatewayId(tagihanId);
    try {
      const res = await fetch(`/api/tagihan/${tagihanId}/check-gateway`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal memeriksa status gateway");
      }
      if (data.status === "lunas") {
        showToast("Pembayaran gateway terverifikasi LUNAS!", "success");
        fetchTagihan();
      } else {
        showToast(`Status Gateway: ${data.message || data.status || "Belum dibayar"}`, "info");
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Terjadi kesalahan saat cek gateway", "error");
    } finally {
      setCheckingGatewayId(null);
    }
  }
  const [editNominalModal, setEditNominalModal] = useState<{
    id: number;
    nama: string;
    kodePelanggan?: string;
    noInvoice?: string;
    bulan: number;
    tahun: number;
    jumlah: number;
  } | null>(null);
  const [inputNominal, setInputNominal] = useState("");
  const [isSavingNominal, setIsSavingNominal] = useState(false);
  const [previewBuktiModal, setPreviewBuktiModal] = useState<{
    url: string;
    nama: string;
    kode?: string;
    metode?: string;
    nominal?: number;
  } | null>(null);
  const [previewBuktiImgError, setPreviewBuktiImgError] = useState(false);
  const [nowMs] = useState(() => Date.now());

  const openBuktiModal = (data: {
    url: string;
    nama: string;
    kode?: string;
    metode?: string;
    nominal?: number;
  }) => {
    setPreviewBuktiImgError(false);
    setPreviewBuktiModal({
      ...data,
      url: formatMediaUrl(data.url),
    });
  };

  const filteredAndSortedPreview = useMemo(() => {
    if (!preview) return [];
    let result = [...preview];

    // Filter
    if (previewSearchQuery) {
      const lowerQuery = previewSearchQuery.toLowerCase();
      result = result.filter(
        (p) =>
          p.nama.toLowerCase().includes(lowerQuery) ||
          p.kodePelanggan.toLowerCase().includes(lowerQuery)
      );
    }

    // Sort
    if (previewSortConfig) {
      result.sort((a, b) => {
        const aVal = a[previewSortConfig.key];
        const bVal = b[previewSortConfig.key];
        if (aVal === bVal) return 0;
        if (aVal === null || aVal === undefined) return 1;
        if (bVal === null || bVal === undefined) return -1;
        if (aVal < bVal) return previewSortConfig.direction === "asc" ? -1 : 1;
        if (aVal > bVal) return previewSortConfig.direction === "asc" ? 1 : -1;
        return 0;
      });
    }

    return result;
  }, [preview, previewSearchQuery, previewSortConfig]);

  const togglePreviewSort = (key: keyof PreviewItem) => {
    setPreviewSortConfig((current) => {
      if (current?.key === key) {
        if (current.direction === "asc") return { key, direction: "desc" };
        return null;
      }
      return { key, direction: "asc" };
    });
  };

  const handleSelectAllPreview = () => {
    if (selectedPreviewIds.size === filteredAndSortedPreview.length) {
      // Deselect all currently filtered items
      const newSelected = new Set(selectedPreviewIds);
      filteredAndSortedPreview.forEach(p => newSelected.delete(p.pelangganId));
      setSelectedPreviewIds(newSelected);
    } else {
      // Select all currently filtered items
      const newSelected = new Set(selectedPreviewIds);
      filteredAndSortedPreview.forEach(p => newSelected.add(p.pelangganId));
      setSelectedPreviewIds(newSelected);
    }
  };

  const toggleSelectPreview = (id: number) => {
    const newSelected = new Set(selectedPreviewIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedPreviewIds(newSelected);
  };

  const fetchTagihan = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (bulan) params.set("bulan", bulan);
      if (tahun) params.set("tahun", tahun);
      if (kelurahanId) params.set("kelurahanId", kelurahanId);
      if (zonaId) params.set("zonaId", zonaId);
      if (wilayahId) params.set("wilayahId", wilayahId);
      if (rtFilter.trim()) params.set("rt", rtFilter.trim());
      // Petugas tagih → hanya tagihan pelanggan di wilayahnya
      if (isPetugas) params.set("saya", "1");

      const res = await fetch(`/api/tagihan?${params}`);
      if (!res.ok) {
        throw new Error("Gagal memuat data tagihan");
      }
      const data = await res.json();
      setTagihan(Array.isArray(data) ? data : data.data || []);
      setCurrentPage(1);

      const pendingParams = new URLSearchParams();
      pendingParams.set("status", "pending");
      if (isPetugas) pendingParams.set("saya", "1");
      const pendingRes = await fetch(`/api/pembayaran?${pendingParams}`);
      if (pendingRes.ok) {
        setPending(await pendingRes.json());
      }
    } catch (error) {
      console.error(error);
      showToast("Gagal memuat daftar tagihan. Coba muat ulang.", "error");
    } finally {
      setLoading(false);
    }
  }, [bulan, tahun, kelurahanId, zonaId, wilayahId, rtFilter, isPetugas, showToast]);

  useEffect(() => {
    (async () => { await fetchTagihan(); })();
  }, [fetchTagihan]);

  useEffect(() => {
    // Load Kelurahan, Zona, dan Wilayah secara paralel
    Promise.all([
      fetch("/api/kelurahan").then((r) => r.json()).catch(() => []),
      fetch("/api/zona").then((r) => r.json()).catch(() => []),
      fetch("/api/wilayah").then((r) => r.json()).catch(() => []),
    ]).then(([kelData, zonaData, wilData]) => {
      if (Array.isArray(kelData)) setKelurahanList(kelData);
      if (Array.isArray(zonaData)) setZonaList(zonaData);
      if (Array.isArray(wilData)) setWilayahList(wilData);
    });
  }, []);

  // Filter daftar zona berdasarkan kelurahan yang dipilih
  const availableZonas = zonaList.filter((z) =>
    !kelurahanId ? true : z.kelurahanId === parseInt(kelurahanId)
  );

  const availableBlastZonas = zonaList.filter((z) =>
    !blastKelurahanId ? true : z.kelurahanId === parseInt(blastKelurahanId)
  );

  async function loadBlastPreview(params?: {
    kelurahanId?: string;
    zonaId?: string;
    wilayahId?: string;
    rt?: string;
    bulan?: string;
    tahun?: string;
    statusFilter?: string;
  }) {
    const kId = params?.kelurahanId !== undefined ? params.kelurahanId : blastKelurahanId;
    const zId = params?.zonaId !== undefined ? params.zonaId : blastZonaId;
    const wId = params?.wilayahId !== undefined ? params.wilayahId : blastWilayahId;
    const rtVal = params?.rt !== undefined ? params.rt : blastRt;
    const bln = params?.bulan !== undefined ? params.bulan : blastBulan;
    const thn = params?.tahun !== undefined ? params.tahun : blastTahun;
    const stFilter = params?.statusFilter !== undefined ? params.statusFilter : blastStatusFilter;

    setBlastLoading(true);
    setBlastResult(null);
    try {
      const res = await fetch("/api/tagihan/blast-rt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kelurahanId: kId ? parseInt(kId) : undefined,
          zonaId: zId ? parseInt(zId) : undefined,
          wilayahId: wId ? parseInt(wId) : undefined,
          rt: rtVal.trim() || undefined,
          bulan: bln || undefined,
          tahun: thn || undefined,
          statusFilter: stFilter,
          previewOnly: true,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setBlastPreview(data);
      } else {
        showToast(data.error || "Gagal memuat target blast WA", "error");
      }
    } catch {
      showToast("Gagal memuat preview blast WA", "error");
    } finally {
      setBlastLoading(false);
    }
  }

  function handleOpenBlastModal() {
    const initKel = kelurahanId;
    const initZona = zonaId;
    const initWilayah = wilayahId;
    const initRt = rtFilter;
    const initBulan = bulan;
    const initTahun = tahun;
    const initStatus = status === "belum_bayar" || status === "tunggakan" ? status : "semua_belum_lunas";

    setBlastKelurahanId(initKel);
    setBlastZonaId(initZona);
    setBlastWilayahId(initWilayah);
    setBlastRt(initRt);
    setBlastBulan(initBulan);
    setBlastTahun(initTahun);
    setBlastStatusFilter(initStatus);
    setBlastResult(null);
    setShowBlastModal(true);

    loadBlastPreview({
      kelurahanId: initKel,
      zonaId: initZona,
      wilayahId: initWilayah,
      rt: initRt,
      bulan: initBulan,
      tahun: initTahun,
      statusFilter: initStatus,
    });
  }

  async function handleSendBlast() {
    if (!blastPreview || blastPreview.totalWarga === 0) {
      showToast("Tidak ada tagihan yang perlu dikirim", "error");
      return;
    }

    const targetDesc = blastPreview.zonaNama ? `Zona ${blastPreview.zonaNama}` : (blastRt ? `RT ${blastRt}` : "seluruh warga");
    const confirmText = blastPreview.isWaConfigured
      ? `Kirim notifikasi WhatsApp otomatis ke ${blastPreview.totalWarga} warga (${targetDesc})?`
      : `Siapkan tautan WhatsApp manual untuk ${blastPreview.totalWarga} warga (${targetDesc})?`;

    if (!window.confirm(confirmText)) return;

    setBlastSending(true);
    try {
      const res = await fetch("/api/tagihan/blast-rt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kelurahanId: blastKelurahanId ? parseInt(blastKelurahanId) : undefined,
          zonaId: blastZonaId ? parseInt(blastZonaId) : undefined,
          wilayahId: blastWilayahId ? parseInt(blastWilayahId) : undefined,
          rt: blastRt.trim() || undefined,
          bulan: blastBulan || undefined,
          tahun: blastTahun || undefined,
          statusFilter: blastStatusFilter,
          previewOnly: false,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setBlastResult(data);
        showToast(data.message || "Blast WA berhasil diproses", "success");
      } else {
        showToast(data.error || "Gagal memproses blast WA", "error");
      }
    } catch {
      showToast("Terjadi kesalahan sistem saat mengirim blast WA", "error");
    } finally {
      setBlastSending(false);
    }
  }

  function copySampleMessage(text: string) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedMessage(true);
      showToast("Format pesan disalin ke clipboard", "success");
      setTimeout(() => setCopiedMessage(false), 2000);
    }
  }

  const [formGenerate, setFormGenerate] = useState<{
    jumlah: string;
    bulan: string;
    tahun: string;
    untukSemua: boolean;
    pelangganId?: string;
  }>({
    jumlah: "",
    bulan: (new Date().getMonth() + 1).toString(),
    tahun: new Date().getFullYear().toString(),
    untukSemua: true,
    pelangganId: "",
  });

  const [pelangganList, setPelangganList] = useState<{ id: number; nama: string; kodePelanggan: string }[]>([]);
  const [selectedPelangganIds, setSelectedPelangganIds] = useState<number[]>([]);
  const [searchPelanggan, setSearchPelanggan] = useState("");

  useEffect(() => {
    if (showGenerate && pelangganList.length === 0) {
      fetch("/api/pelanggan?limit=1000") // Ambil max pelanggan untuk dicentang
        .then(res => res.json())
        .then(data => {
          if (data.data) {
            setPelangganList(data.data);
          }
        });
    }
  }, [showGenerate, pelangganList.length]);

  const [formAuto, setFormAuto] = useState({
    bulan: (new Date().getMonth() + 1).toString(),
    tahun: new Date().getFullYear().toString(),
  });

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!formGenerate.untukSemua && !formGenerate.pelangganId) {
      showToast("Pilih pelanggan terlebih dahulu", "error");
      return;
    }
    const res = await fetch("/api/tagihan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formGenerate.untukSemua
        ? { jumlah: formGenerate.jumlah, bulan: formGenerate.bulan, tahun: formGenerate.tahun }
        : { jumlah: formGenerate.jumlah, bulan: formGenerate.bulan, tahun: formGenerate.tahun, pelangganId: Number(formGenerate.pelangganId) }),
    });
    if (res.ok) {
      setShowGenerate(false);
      showToast("Tagihan berhasil digenerate");
      fetchTagihan();
    } else {
      const data = await res.json();
      showToast(data.error || "Gagal generate", "error");
    }
  }

  async function handleAutoPreview() {
    setPreviewLoading(true);
    setAutoResult(null);
    setPreview(null);
    setSelectedPreviewIds(new Set());
    setPreviewSearchQuery("");
    setPreviewSortConfig(null);
    try {
      const res = await fetch("/api/tagihan/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bulan: parseInt(formAuto.bulan),
          tahun: parseInt(formAuto.tahun),
          preview: true,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const pData = data.preview || [];
        setPreview(pData);
        setSelectedPreviewIds(new Set(pData.map((p: PreviewItem) => p.pelangganId)));
        if (pData.length === 0) {
          setAutoResult({ message: "Tidak ada pelanggan aktif yang perlu ditagih di periode ini.", created: 0, skipped: 0 });
        }
      } else {
        showToast(data.error || "Gagal memuat preview", "error");
      }
    } finally {
      setPreviewLoading(false);
    }
  }

  function updatePreviewJumlah(pelangganId: number, jumlah: number) {
    setPreview((prev) =>
      prev ? prev.map((p) => (p.pelangganId === pelangganId ? { ...p, jumlah } : p)) : prev
    );
  }

  async function handleAutoGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    setAutoResult(null);
    const body = preview
      ? {
          bulan: parseInt(formAuto.bulan),
          tahun: parseInt(formAuto.tahun),
          items: preview
            .filter((p) => selectedPreviewIds.has(p.pelangganId))
            .map((p) => ({ pelangganId: p.pelangganId, jumlah: p.jumlah })),
        }
      : {
          bulan: parseInt(formAuto.bulan),
          tahun: parseInt(formAuto.tahun),
        };
    const res = await fetch("/api/tagihan/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    setAutoResult(data);
    setGenerating(false);
    if (res.ok) {
      setPreview(null);
      fetchTagihan();
    } else {
      showToast(data.error || "Gagal generate", "error");
    }
  }

  async function verifikasiPembayaran(id: number, statusBaru: string) {
    const res = await fetch(`/api/pembayaran/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: statusBaru }),
    });
    if (res.ok) {
      showToast(
        statusBaru === "terverifikasi"
          ? "Pembayaran terverifikasi — tagihan lunas"
          : "Pembayaran ditolak"
      );
      fetchTagihan();
    } else {
      const data = await res.json();
      showToast(data.error || "Gagal memproses", "error");
    }
  }

  // Pembayaran gateway (Duitku) tidak bisa diverifikasi manual — cek status live ke penyedia.
  const [cekLoading, setCekLoading] = useState<number | null>(null);
  const [cekSemuaLoading, setCekSemuaLoading] = useState(false);

  async function cekStatusGateway(pembayaranId: number, orderId: string) {
    setCekLoading(pembayaranId);
    try {
      const res = await fetch(`/api/publik/duitku/status?orderId=${encodeURIComponent(orderId)}`);
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal cek status", "error");
      } else if (data.tagihanStatus === "lunas") {
        showToast("Pembayaran lunas — tagihan terverifikasi otomatis");
        fetchTagihan();
      } else {
        showToast(
          `Status Duitku: ${data.duitkuStatus?.statusMessage || data.pembayaranStatus || "pending"}`,
          data.pembayaranStatus === "ditolak" ? "error" : "info"
        );
        fetchTagihan();
      }
    } catch {
      showToast("Gagal menghubungi Duitku", "error");
    } finally {
      setCekLoading(null);
    }
  }

  async function cekSemuaGateway() {
    const gatewayItems = pending.filter(
      (p) => isGateway(p.metode) && p.duitkuTransaction?.orderId
    );
    if (gatewayItems.length === 0) {
      showToast("Tidak ada transaksi gateway yang perlu dicek", "info");
      return;
    }

    setCekSemuaLoading(true);
    let lunasCount = 0;
    let ditolakCount = 0;
    let pendingCount = 0;

    try {
      for (const item of gatewayItems) {
        try {
          const res = await fetch(
            `/api/publik/duitku/status?orderId=${encodeURIComponent(item.duitkuTransaction!.orderId!)}`
          );
          if (res.ok) {
            const data = await res.json();
            if (data.tagihanStatus === "lunas" || data.pembayaranStatus === "terverifikasi") {
              lunasCount++;
            } else if (data.pembayaranStatus === "ditolak") {
              ditolakCount++;
            } else {
              pendingCount++;
            }
          }
        } catch {
          // ignore single item failure
        }
      }
      showToast(
        `Pengecekan selesai: ${lunasCount} lunas, ${ditolakCount} expired/ditolak, ${pendingCount} masih pending.`,
        lunasCount > 0 ? "success" : "info"
      );
      fetchTagihan();
    } catch {
      showToast("Terjadi kendala saat memeriksa status live", "error");
    } finally {
      setCekSemuaLoading(false);
    }
  }

  async function handleBayar(e: React.FormEvent) {
    e.preventDefault();
    if (!showBayar) return;

    if (durasiBulan > 1) {
      const res = await fetch("/api/tagihan/bayar-multi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tagihanId: showBayar.tagihanId,
          durasiBulan,
          metode: formBayar.metode,
          catatan: formBayar.catatan,
          buktiBayar: formBayar.buktiBayar,
        }),
      });

      if (res.ok) {
        setShowBayar(null);
        setDurasiBulan(1);
        showToast(`Pembayaran di muka untuk ${durasiBulan} bulan berhasil dicatat!`, "success");
        fetchTagihan();
      } else {
        const data = await res.json();
        showToast(data.error || "Gagal mencatat pembayaran di muka", "error");
      }
      return;
    }

    const res = await fetch("/api/pembayaran", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tagihanId: showBayar.tagihanId,
        pelangganId: showBayar.pelangganId,
        jumlah: showBayar.jumlah,
        ...formBayar,
      }),
    });
    if (res.ok) {
      setShowBayar(null);
      setDurasiBulan(1);
      showToast("Pembayaran berhasil dicatat");
      fetchTagihan();
    } else {
      const data = await res.json();
      showToast(data.error || "Gagal bayar", "error");
    }
  }

  async function handleUpdateNominal(e: React.FormEvent) {
    e.preventDefault();
    if (!editNominalModal) return;
    const num = parseFloat(inputNominal.replace(/[^0-9]/g, ""));
    if (isNaN(num) || num < 0) {
      showToast("Nominal tagihan harus berupa angka valid", "error");
      return;
    }

    setIsSavingNominal(true);
    try {
      const res = await fetch(`/api/tagihan/${editNominalModal.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jumlah: num }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal mengubah nominal tagihan");
      }

      showToast(`Nominal tagihan ${editNominalModal.nama} berhasil diubah menjadi ${formatRupiah(num)}`, "success");
      setTagihan((prev) =>
        prev.map((t) => (t.id === editNominalModal.id ? { ...t, jumlah: num } : t))
      );
      setEditNominalModal(null);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Terjadi kesalahan", "error");
    } finally {
      setIsSavingNominal(false);
    }
  }

  const bulanList = [
    { value: "1", label: "Januari" }, { value: "2", label: "Februari" },
    { value: "3", label: "Maret" }, { value: "4", label: "April" },
    { value: "5", label: "Mei" }, { value: "6", label: "Juni" },
    { value: "7", label: "Juli" }, { value: "8", label: "Agustus" },
    { value: "9", label: "September" }, { value: "10", label: "Oktober" },
    { value: "11", label: "November" }, { value: "12", label: "Desember" },
  ];

  const avatarHues = [
    "var(--em-h-peach)",
    "var(--em-h-moss)",
    "var(--em-h-teal)",
    "var(--em-h-sky)",
    "var(--em-h-sand)",
    "var(--em-h-clay)",
  ];

  const getInitials = (name: string) => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  };

  const openBayarFor = (t: Tagihan) => {
    setDurasiBulan(1);
    setFormBayar({
      metode: isPetugas ? "tunai" : "transfer",
      catatan: isPetugas ? "Bayar tunai via petugas tagih" : "",
      buktiBayar: "",
    });
    setShowBayar({
      tagihanId: t.id,
      pelangganId: t.pelanggan.id,
      jumlah: hitungRincian(t.jumlah, t.denda).total,
    });
  };

  const openEditNominalFor = (t: Tagihan) => {
    setEditNominalModal({
      id: t.id,
      nama: t.pelanggan.nama,
      kodePelanggan: t.pelanggan.kodePelanggan,
      noInvoice: t.noInvoice,
      bulan: t.bulan,
      tahun: t.tahun,
      jumlah: t.jumlah,
    });
    setInputNominal(String(t.jumlah));
  };

  const hasAreaFilter = Boolean(kelurahanId || zonaId || rtFilter);

  return (
    <div className="em-page">
      {/* ── EMBRIX PAGE HEADER ── */}
      <div className="em-phead">
        <div className="em-phead-text">
          <h1>{isPetugas ? "Tagihan Saya" : "Tagihan & Invoice"}</h1>
          <p>
            {isPetugas
              ? "Tunggakan & tagihan warga di wilayah Anda — terima bayar tunai langsung."
              : "Kelola tagihan iuran pelanggan, kirim pengingat WhatsApp, dan pantau pelunasan."}
          </p>
        </div>

        <div className="em-phead-actions">
          {canManageBilling && (
            <button
              type="button"
              onClick={() => {
                setShowAutoGenerate(true);
                setAutoResult(null);
              }}
              className="em-btn em-btn-primary"
            >
              <Sparkles className="w-4 h-4" />
              <span>+ Auto-Generate</span>
            </button>
          )}
          {!isPetugas && (
            <button
              type="button"
              onClick={() => setShowKolektifModal(true)}
              className="em-btn"
              title="Pelunasan kolektif satu pintu untuk seluruh warga di bawah koordinator RT / pengelola"
            >
              <Users className="w-4 h-4" />
              <span>Bayar Kolektif</span>
            </button>
          )}

          {/* Dropdown Aksi & Cetak */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowActionDropdown((prev) => !prev)}
              className="em-btn w-full"
            >
              <Printer className="w-4 h-4" />
              <span>Aksi &amp; Cetak</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
            </button>

            {showActionDropdown && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setShowActionDropdown(false)}
                />
                <div
                  className="absolute right-0 mt-2 w-64 rounded-2xl py-1.5 z-30 text-xs animate-in fade-in zoom-in-95 duration-100"
                  style={{
                    background: "var(--em-card)",
                    color: "var(--em-ink)",
                    boxShadow: "var(--em-shadow-lg), inset 0 0 0 1px var(--em-line-2)",
                  }}
                >
                  {!isPetugas && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setShowActionDropdown(false);
                          handleOpenBlastModal();
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--em-card-2)] flex items-center gap-2.5 font-semibold rounded-lg"
                      >
                        <span>📢</span>
                        <span>Blast WA per RT</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowActionDropdown(false);
                          setShowGenerate(true);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--em-card-2)] flex items-center gap-2.5 font-semibold rounded-lg"
                      >
                        <span>⚡</span>
                        <span>Generate Manual</span>
                      </button>
                      <div className="my-1 border-t border-[var(--em-line)]" />
                      <Link
                        href={`/laporan-pembayaran-cetak?bulan=${bulan || new Date().getMonth() + 1}&tahun=${tahun || new Date().getFullYear()}&status=${status || "all"}`}
                        target="_blank"
                        onClick={() => setShowActionDropdown(false)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--em-card-2)] flex items-center gap-2.5 font-semibold rounded-lg"
                      >
                        <span>📊</span>
                        <span>Rekap Laporan Pembayaran</span>
                      </Link>
                    </>
                  )}
                  <Link
                    href={`/tagihan-cetak?bulan=${bulan || new Date().getMonth() + 1}&tahun=${tahun || new Date().getFullYear()}`}
                    target="_blank"
                    onClick={() => setShowActionDropdown(false)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--em-card-2)] flex items-center gap-2.5 font-semibold rounded-lg"
                  >
                    <span>🖨️</span>
                    <span>Cetak Tagihan Massal</span>
                  </Link>
                  <Link
                    href={`/rekap-rt-cetak?bulan=${bulan || new Date().getMonth() + 1}&tahun=${tahun || new Date().getFullYear()}${kelurahanId ? `&kelurahanId=${kelurahanId}` : ""}${zonaId ? `&zonaId=${zonaId}` : ""}`}
                    target="_blank"
                    onClick={() => setShowActionDropdown(false)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--em-card-2)] flex items-center gap-2.5 font-semibold rounded-lg"
                  >
                    <span>✍️</span>
                    <span>Rekap Formulir TTD RT</span>
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── EMBRIX UNDERLINE TABS + PERIOD SELECTOR ── */}
      <div className="em-tabs">
        <div className="em-tab-list" role="tablist" aria-label="Tampilan Tagihan">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "all"}
            onClick={() => setActiveTab("all")}
            className="em-tab"
          >
            <span>Semua Tagihan</span>
            <span className="em-badge">{tagihan.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "clients"}
            onClick={() => setActiveTab("clients")}
            className="em-tab"
          >
            <span>Per Pelanggan</span>
            <span className="em-badge">{summaryCashflow.clientCount}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 pb-2 shrink-0">
          <select
            aria-label="Filter Bulan"
            value={bulan}
            onChange={(e) => setBulan(e.target.value)}
            className="em-select !h-[34px] text-xs"
          >
            <option value="">Semua Bulan</option>
            {bulanList.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter Tahun"
            value={tahun}
            onChange={(e) => setTahun(e.target.value)}
            className="em-select !h-[34px] text-xs"
          >
            {[2024, 2025, 2026, 2027, 2028].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeTab === "clients" ? (
        <div className="space-y-4">
          <div className="em-card em-card-flush">
            <div className="em-toolbar">
              <label className="em-inwrap em-inv-search !ml-0 !flex-1">
                <Search />
                <input
                  className="em-input"
                  type="search"
                  placeholder="Cari nama pelanggan, kode, no. WA, atau kelurahan..."
                  aria-label="Cari pelanggan"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </label>
            </div>
          </div>
          <EmbrixClientsGrid
            tagihan={tagihan}
            searchQuery={searchQuery}
            onFilterByClient={(kodeOrNama) => {
              setSearchQuery(kodeOrNama);
              setStatus("");
              setActiveTab("all");
            }}
            onBayarTagihan={openBayarFor}
          />
        </div>
      ) : (
        <>
          {/* ── EMBRIX 4-STAT KPI ROW (Ringkasan Metrik, filter status terpusat di toolbar chips) ── */}
          <div className="em-statrow">
            <div className="em-card em-stat">
              <small>
                <Clock className="w-3.5 h-3.5" />
                <span>Menunggu Bayar</span>
              </small>
              <span className="em-stat-v">{formatRupiah(summaryCashflow.waitingTotal)}</span>
              <span className="em-stat-sub">{summaryCashflow.waitingCount} tagihan belum lunas</span>
            </div>

            <div className="em-card em-stat">
              <small>
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Tunggakan</span>
              </small>
              <span className="em-stat-v" style={{ color: "var(--em-bad)" }}>
                {formatRupiah(summaryCashflow.tunggakanTotal)}
              </span>
              <span className="em-stat-sub">{summaryCashflow.tunggakanCount} melewati jatuh tempo</span>
            </div>

            <div className="em-card em-stat">
              <small>
                <Check className="w-3.5 h-3.5" />
                <span>Lunas Periode Ini</span>
              </small>
              <span className="em-stat-v" style={{ color: "var(--em-good)" }}>
                {formatRupiah(summaryCashflow.lunasTotal)}
              </span>
              <span className="em-stat-sub truncate">
                Digital {formatRupiah(summaryCashflow.digitalTotal)} · Tunai {formatRupiah(summaryCashflow.tunaiTotal)}
              </span>
            </div>

            <div className="em-card em-stat">
              <small>
                <FileText className="w-3.5 h-3.5" />
                <span>Total Tagihan</span>
              </small>
              <span className="em-stat-v">{formatRupiah(summaryCashflow.totalTagihan)}</span>
              <span className="em-stat-sub">{tagihan.length.toLocaleString("id-ID")} invoice terfilter</span>
            </div>
          </div>

          {/* ── PEMBAYARAN PENDING MENUNGGU VERIFIKASI ── */}
          {pending.length > 0 && (
            <div
              className="em-card mb-4"
              style={{
                background: "var(--em-warn-soft)",
                boxShadow: "inset 0 0 0 1px var(--em-line-2)",
              }}
            >
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <h3 className="font-bold text-sm flex items-center gap-2" style={{ color: "var(--em-warn)" }}>
                  <Clock className="w-4 h-4" />
                  <span>Pembayaran Menunggu Verifikasi ({pending.length})</span>
                </h3>
                {pending.some((p) => isGateway(p.metode) && p.duitkuTransaction?.orderId) && (
                  <button
                    type="button"
                    onClick={cekSemuaGateway}
                    disabled={cekSemuaLoading}
                    className="em-btn em-btn-sm em-btn-primary"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${cekSemuaLoading ? "animate-spin" : ""}`} />
                    <span>{cekSemuaLoading ? "Memeriksa Semua..." : "Cek Semua Status Live"}</span>
                  </button>
                )}
              </div>
              <div className="space-y-2.5">
                {pending.map((p) => (
                  <div
                    key={p.id}
                    className="em-card !p-3.5 flex items-center justify-between flex-wrap gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[var(--em-ink)]">
                        {p.pelanggan.nama}{" "}
                        <span className="text-xs text-[var(--em-muted)] font-mono font-normal">
                          ({p.pelanggan.kodePelanggan})
                        </span>
                      </div>
                      <div className="text-xs text-[var(--em-muted)] mt-0.5">
                        <span className="font-semibold" style={{ color: "var(--em-good)" }}>
                          {formatRupiah(p.jumlah)}
                        </span>{" "}
                        · {labelMetode(p.metode)} ·{" "}
                        {bulanList.find((b) => b.value === p.tagihan.bulan.toString())?.label} {p.tagihan.tahun}
                      </div>
                      {p.buktiBayar && (
                        <div className="mt-2 flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() =>
                              openBuktiModal({
                                url: p.buktiBayar!,
                                nama: p.pelanggan.nama,
                                kode: p.pelanggan.kodePelanggan,
                                metode: p.metode,
                                nominal: p.jumlah,
                              })
                            }
                            className="em-btn em-btn-sm"
                          >
                            <span>📷 Lihat Bukti Transfer</span>
                          </button>
                          <a
                            href={formatMediaUrl(p.buktiBayar)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-[var(--em-muted)] hover:text-[var(--em-ink)] underline font-medium"
                          >
                            ↗ Buka Tab Baru
                          </a>
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2">
                      {isGateway(p.metode) ? (
                        <>
                          {p.duitkuTransaction?.orderId ? (
                            <button
                              type="button"
                              onClick={() => cekStatusGateway(p.id, p.duitkuTransaction!.orderId!)}
                              disabled={cekLoading === p.id}
                              className="em-btn em-btn-sm em-btn-primary"
                            >
                              {cekLoading === p.id ? "Mengecek…" : "⟳ Cek Status Live"}
                            </button>
                          ) : (
                            <span className="text-xs text-[var(--em-muted)] italic">Tanpa orderId</span>
                          )}
                          <button
                            type="button"
                            onClick={() => verifikasiPembayaran(p.id, "ditolak")}
                            className="em-btn em-btn-sm em-btn-danger"
                          >
                            Batalkan
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => verifikasiPembayaran(p.id, "terverifikasi")}
                            className="em-btn em-btn-sm em-btn-primary"
                          >
                            Verifikasi
                          </button>
                          <button
                            type="button"
                            onClick={() => verifikasiPembayaran(p.id, "ditolak")}
                            className="em-btn em-btn-sm em-btn-danger"
                          >
                            Tolak
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── EMBRIX MAIN FLUSH CARD (TOOLBAR + DESKTOP TABLE / MOBILE CARD GRID) ── */}
          {(() => {
            const filteredTagihan = tagihan.filter((t) => {
              if (status && t.status !== status) return false;
              if (!searchQuery.trim()) return true;
              const query = searchQuery.toLowerCase();
              const kode = t.pelanggan.kodePelanggan?.toLowerCase() || "";
              const nama = t.pelanggan.nama?.toLowerCase() || "";
              const inv = t.noInvoice?.toLowerCase() || "";
              return kode.includes(query) || nama.includes(query) || inv.includes(query);
            });

            const sortedTagihan = [...filteredTagihan].sort((a, b) => {
              if (sortConfig.key === "kode") {
                const valA = a.pelanggan.kodePelanggan || "";
                const valB = b.pelanggan.kodePelanggan || "";
                return sortConfig.direction === "asc" ? valA.localeCompare(valB) : valB.localeCompare(valA);
              }
              if (sortConfig.key === "nama") {
                const valA = a.pelanggan.nama || "";
                const valB = b.pelanggan.nama || "";
                return sortConfig.direction === "asc" ? valA.localeCompare(valB) : valB.localeCompare(valA);
              }
              return 0;
            });

            const totalItems = sortedTagihan.length;
            const totalPages = Math.ceil(totalItems / pageSize) || 1;
            const safePage = Math.min(currentPage, totalPages);
            const displayedTagihan = sortedTagihan.slice((safePage - 1) * pageSize, safePage * pageSize);

            return (
              <section className="em-card em-card-flush">
                {/* Embrix Toolbar: Chips + Search + Area Filter Toggle */}
                <div className="em-toolbar">
                  <div className="em-chips" role="group" aria-label="Filter Status Tagihan">
                    {[
                      { id: "", label: "Semua", count: tagihan.length },
                      { id: "belum_bayar", label: "Belum Bayar", count: summaryCashflow.belumBayarCount },
                      { id: "tunggakan", label: "Tunggakan", count: summaryCashflow.tunggakanCount },
                      { id: "lunas", label: "Lunas", count: summaryCashflow.lunasCount },
                    ].map((chip) => (
                      <button
                        key={chip.id || "all"}
                        type="button"
                        className="em-chip"
                        aria-pressed={status === chip.id}
                        onClick={() => {
                          setStatus(chip.id);
                          setCurrentPage(1);
                        }}
                      >
                        <span>{chip.label}</span>
                        <span className="em-badge">{chip.count}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
                    <label className="em-inwrap em-inv-search !ml-0 flex-1 sm:flex-initial sm:w-[250px]">
                      <Search />
                      <input
                        type="search"
                        placeholder="Cari invoice, kode, atau nama..."
                        aria-label="Cari invoice"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="em-input"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAreaFilters((v) => !v)}
                      aria-expanded={showAreaFilters}
                      className="em-btn em-btn-sm shrink-0 relative"
                      title="Filter Kelurahan, Zona & RT"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Wilayah</span>
                      {hasAreaFilter && (
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ background: "var(--em-accent)" }}
                        />
                      )}
                    </button>
                  </div>
                </div>

                {/* Collapsible Area Filter Bar */}
                {(showAreaFilters || hasAreaFilter) && (
                  <div className="px-3.5 pb-3 pt-1 flex flex-wrap items-center gap-2 border-b border-[var(--em-line)]">
                    <select
                      value={kelurahanId}
                      onChange={(e) => {
                        setKelurahanId(e.target.value);
                        setZonaId("");
                      }}
                      className="em-select !h-[34px] text-xs"
                    >
                      <option value="">Semua Kelurahan</option>
                      {kelurahanList.map((k) => (
                        <option key={k.id} value={k.id.toString()}>
                          {k.nama} {k.kecamatan ? `(${k.kecamatan})` : ""}
                        </option>
                      ))}
                    </select>

                    <select
                      value={zonaId}
                      onChange={(e) => setZonaId(e.target.value)}
                      className="em-select !h-[34px] text-xs"
                    >
                      <option value="">Semua Zona</option>
                      {availableZonas.map((z) => (
                        <option key={z.id} value={z.id.toString()}>
                          {z.nama} {z.kelurahan?.nama ? `(${z.kelurahan.nama})` : ""}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      placeholder="No. RT (misal: 01)"
                      value={rtFilter}
                      onChange={(e) => setRtFilter(e.target.value)}
                      className="em-input !h-[34px] text-xs w-36"
                    />

                    {(hasAreaFilter || status || searchQuery) && (
                      <button
                        type="button"
                        onClick={() => {
                          setKelurahanId("");
                          setZonaId("");
                          setWilayahId("");
                          setRtFilter("");
                          setStatus("");
                          setSearchQuery("");
                          setBulan((new Date().getMonth() + 1).toString());
                          setTahun(new Date().getFullYear().toString());
                        }}
                        className="em-btn em-btn-sm"
                      >
                        Reset Filter
                      </button>
                    )}
                  </div>
                )}

                {/* Unified Desktop Table + Mobile Card Grid */}
                {loading ? (
                  <div className="py-12 text-center text-sm text-[var(--em-muted)] font-medium">
                    Memuat data tagihan...
                  </div>
                ) : displayedTagihan.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-2">
                    <div className="w-11 h-11 rounded-2xl bg-[var(--em-card-2)] mx-auto flex items-center justify-center text-[var(--em-muted)]">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="font-semibold text-sm text-[var(--em-ink)]">
                      {tagihan.length ? "Tidak ada tagihan yang cocok" : "Belum ada tagihan pada periode ini"}
                    </div>
                    <p className="text-xs text-[var(--em-muted)]">
                      {tagihan.length
                        ? "Coba ubah status filter atau kata kunci pencarian."
                        : "Gunakan tombol + Auto-Generate untuk membuat tagihan bulanan."}
                    </p>
                    {(status || searchQuery || hasAreaFilter) && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatus("");
                          setSearchQuery("");
                          setKelurahanId("");
                          setZonaId("");
                          setRtFilter("");
                        }}
                        className="em-btn em-btn-sm mt-2"
                      >
                        Tampilkan Semua
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="em-table-wrap">
                    <table className="em-inv-table">
                      <thead>
                        <tr>
                          <th
                            className="cursor-pointer hover:text-[var(--em-ink)]"
                            onClick={() => handleSort("kode")}
                          >
                            Invoice / Kode {sortConfig.key === "kode" ? (sortConfig.direction === "asc" ? "▲" : "▼") : ""}
                          </th>
                          <th
                            className="cursor-pointer hover:text-[var(--em-ink)]"
                            onClick={() => handleSort("nama")}
                          >
                            Pelanggan {sortConfig.key === "nama" ? (sortConfig.direction === "asc" ? "▲" : "▼") : ""}
                          </th>
                          <th data-col="ref">Periode</th>
                          <th>Jatuh Tempo</th>
                          <th className="r">Nominal</th>
                          <th>Status</th>
                          <th data-col="actions" className="r">
                            Aksi
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayedTagihan.map((t) => {
                          const { label, toneClass, overdueDays } = getStatusPillInfo(t, nowMs);
                          const total = t.jumlah + (t.denda || 0);
                          const areaLabel =
                            [t.pelanggan.kelurahan?.nama, t.pelanggan.wilayah?.zona?.nama || t.pelanggan.wilayah?.nama]
                              .filter(Boolean)
                              .join(" · ") || "—";
                          const periodeShort = `${bulanList.find((b) => b.value === t.bulan.toString())?.label || t.bulan} ${t.tahun}`;
                          const primaryVerified = t.pembayaran.find((pb) => pb.status === "terverifikasi");

                          return (
                            <tr
                              key={t.id}
                              tabIndex={0}
                              onClick={() => setSelectedInvoiceId(t.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setSelectedInvoiceId(t.id);
                                }
                              }}
                              aria-label={`${t.noInvoice || t.pelanggan.kodePelanggan}, ${t.pelanggan.nama}, ${label}`}
                              className="is-click"
                            >
                              {/* Invoice & Kode */}
                              <td data-col="ref" className="whitespace-nowrap">
                                <div className="font-mono text-xs font-bold text-[var(--em-ink)]">
                                  {t.noInvoice || `INV-${t.id}`}
                                </div>
                                <div className="text-[11px] font-mono text-[var(--em-muted)]">
                                  {t.pelanggan.kodePelanggan}
                                </div>
                              </td>

                              {/* Pelanggan (Desktop Col 2 & Mobile Row 1 Col 1) */}
                              <td className="em-inv-cl">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className="em-av"
                                    style={{ background: avatarHues[t.pelanggan.id % avatarHues.length] }}
                                  >
                                    {getInitials(t.pelanggan.nama)}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="font-semibold text-[13.5px] text-[var(--em-ink)] truncate">
                                      {t.pelanggan.nama}
                                    </div>
                                    <div className="text-xs text-[var(--em-muted)] truncate">
                                      {areaLabel}
                                      {t.pelanggan.rtRw ? ` · ${t.pelanggan.rtRw}` : ""}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Periode (Desktop Only) */}
                              <td data-col="ref" className="text-xs text-[var(--em-muted)] whitespace-nowrap">
                                {periodeShort}
                              </td>

                              {/* Jatuh Tempo / Meta (Desktop Col 4 & Mobile Row 2 Col 1) */}
                              <td
                                className="em-inv-meta-row"
                                style={{
                                  color: overdueDays > 0 && t.status !== "lunas" ? "var(--em-bad)" : "var(--em-muted)",
                                }}
                              >
                                <span className="md:hidden font-mono font-semibold text-[var(--em-ink-2)]">
                                  {t.pelanggan.kodePelanggan || t.noInvoice}
                                </span>
                                <span>
                                  <span className="em-inv-lbl">Tempo </span>
                                  {formatDate(t.jatuhTempo)}
                                </span>
                                {overdueDays > 0 && t.status !== "lunas" && (
                                  <small className="block font-semibold" style={{ color: "var(--em-bad)" }}>
                                    {overdueDays} hari telat
                                  </small>
                                )}
                              </td>

                              {/* Nominal (Desktop Col 5 & Mobile Row 1 Col 2) */}
                              <td className="r em-inv-amt whitespace-nowrap">
                                <b className="font-bold text-[13.5px] text-[var(--em-ink)] tabular-nums">
                                  {formatRupiah(total)}
                                </b>
                                {t.denda ? (
                                  <small className="block text-[11px] font-medium" style={{ color: "var(--em-bad)" }}>
                                    + denda {formatRupiah(t.denda)}
                                  </small>
                                ) : null}
                              </td>

                              {/* Status Pill (Desktop Col 6 & Mobile Row 2 Col 2) */}
                              <td className="em-inv-st">
                                <span className={`em-pill ${toneClass}`}>{label}</span>
                              </td>

                              {/* Desktop Quick Actions */}
                              <td data-col="actions" className="r whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                {t.status !== "lunas" ? (
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openBayarFor(t)}
                                      className="em-btn em-btn-sm em-btn-primary"
                                      title="Input Pembayaran"
                                    >
                                      <CreditCard className="w-3.5 h-3.5" />
                                      <span>Bayar</span>
                                    </button>
                                    {t.pelanggan.noTelepon && (
                                      <a
                                        href={buildDirectWaLinkTagihan(t)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="em-btn em-btn-sm"
                                        title={`Kirim WA Tagihan ke ${t.pelanggan.nama}`}
                                      >
                                        <MessageCircle className="w-3.5 h-3.5" />
                                      </a>
                                    )}
                                  </div>
                                ) : primaryVerified ? (
                                  <Link
                                    href={`/kwitansi/${primaryVerified.id}`}
                                    target="_blank"
                                    className="em-btn em-btn-sm"
                                  >
                                    Kwitansi
                                  </Link>
                                ) : (
                                  <span className="text-xs text-[var(--em-muted)]">
                                    {t.tanggalLunas ? formatDate(t.tanggalLunas) : "Lunas"}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Pagination Footer */}
                {sortedTagihan.length > 0 && (
                  <div
                    className="px-4 py-3.5 border-t border-[var(--em-line)] flex flex-wrap items-center justify-between gap-3 text-xs"
                    style={{ background: "var(--em-card-2)", color: "var(--em-muted)" }}
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span>Tampilkan</span>
                      <select
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setCurrentPage(1);
                        }}
                        className="em-select !h-[30px] text-xs"
                      >
                        <option value={25}>25</option>
                        <option value={50}>50</option>
                        <option value={100}>100</option>
                      </select>
                      <span>
                        · <b>{(safePage - 1) * pageSize + 1}</b>–<b>{Math.min(safePage * pageSize, totalItems)}</b> dari{" "}
                        <b>{totalItems}</b> tagihan
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={safePage <= 1}
                        className="em-btn em-btn-sm"
                      >
                        ← Sebelumnya
                      </button>
                      <span className="px-2 font-semibold text-[var(--em-ink)]">
                        {safePage} / {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={safePage >= totalPages}
                        className="em-btn em-btn-sm"
                      >
                        Berikutnya →
                      </button>
                    </div>
                  </div>
                )}
              </section>
            );
          })()}
        </>
      )}

      {/* Modal Auto Generate */}
      {showAutoGenerate && (
        <ClientPortal onClose={() => { setShowAutoGenerate(false); setAutoResult(null); setPreview(null); }}>
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[9999] p-3 sm:p-4 animate-in fade-in duration-150 overflow-y-auto"
            onClick={() => { setShowAutoGenerate(false); setAutoResult(null); setPreview(null); }}
          >
            <div
              className="bg-[var(--em-card)] w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--em-line-2)] shadow-2xl overflow-hidden text-[var(--em-ink)]"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--em-line)] bg-[var(--em-well)] shrink-0">
              <div>
                <h2 className="font-bold text-[var(--em-ink)] text-base tracking-tight">Auto-Generate Tagihan</h2>
                <p className="text-xs text-[var(--em-muted)]">Buat tagihan massal secara otomatis berdasarkan tarif pelanggan</p>
              </div>
              <button
                type="button"
                onClick={() => { setShowAutoGenerate(false); setAutoResult(null); setPreview(null); }}
                className="p-1.5 rounded-lg text-[var(--em-muted)] hover:text-[var(--em-ink)] hover:bg-[var(--em-card-2)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form id="auto-generate-modal-form" onSubmit={handleAutoGenerate} className="flex flex-col flex-1 overflow-hidden min-h-0">
              <div className="p-6 space-y-4 flex-1 overflow-y-auto min-h-0">
              <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/50 rounded-xl p-3.5 text-xs text-sky-900 dark:text-sky-200">
                <p className="font-bold mb-1">ℹ️ Cara Kerja Auto-Generate</p>
                <p className="text-sky-800 dark:text-sky-300 leading-relaxed">Nominal dihitung otomatis (tarif kustom → paket → Level). Klik <b>Muat Preview</b> untuk melihat & mengubah nominal per pelanggan sebelum generate.</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Periode Tagihan</label>
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={formAuto.bulan}
                    onChange={(e) => { setFormAuto({ ...formAuto, bulan: e.target.value }); setPreview(null); setAutoResult(null); }}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-sm font-medium text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    required
                  >
                    {bulanList.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                  </select>
                  <select
                    value={formAuto.tahun}
                    onChange={(e) => { setFormAuto({ ...formAuto, tahun: e.target.value }); setPreview(null); setAutoResult(null); }}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-sm font-medium text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    required
                  >
                    {[2024, 2025, 2026, 2027, 2028].map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              {preview === null && (
                <button
                  type="button"
                  onClick={handleAutoPreview}
                  disabled={previewLoading}
                  className="w-full bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 py-2.5 rounded-lg font-semibold text-sm transition-all disabled:opacity-50"
                >
                  {previewLoading ? "Memuat preview data..." : "Muat Preview Data"}
                </button>
              )}

              {preview && preview.length > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-zinc-800 overflow-hidden flex flex-col gap-0">
                  <div className="p-3 bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800">
                    <input
                      type="text"
                      placeholder="Cari pelanggan (nama/kode)..."
                      value={previewSearchQuery}
                      onChange={(e) => setPreviewSearchQuery(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                  <div className="max-h-64 overflow-auto bg-white dark:bg-zinc-900">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 z-10">
                        <tr className="text-xs font-semibold text-slate-600 dark:text-zinc-400 uppercase tracking-wider">
                          <th className="px-4 py-2.5 text-center w-12">
                            <input
                              type="checkbox"
                              checked={filteredAndSortedPreview.length > 0 && filteredAndSortedPreview.every(p => selectedPreviewIds.has(p.pelangganId))}
                              onChange={handleSelectAllPreview}
                              className="rounded border-slate-300 dark:border-zinc-700 text-emerald-700 focus:ring-emerald-500 cursor-pointer"
                            />
                          </th>
                          <th className="px-4 py-2.5 text-left cursor-pointer hover:bg-slate-100 dark:hover:bg-zinc-800" onClick={() => togglePreviewSort("kodePelanggan")}>
                            <div className="flex items-center gap-1">
                              Pelanggan
                              {previewSortConfig?.key === "kodePelanggan" && (
                                <span className="text-emerald-700">{previewSortConfig.direction === "asc" ? "↑" : "↓"}</span>
                              )}
                            </div>
                          </th>
                          <th className="px-4 py-2.5 text-left">Siklus / Jatuh Tempo</th>
                          <th className="px-4 py-2.5 text-left">Level</th>
                          <th className="px-4 py-2.5 text-right cursor-pointer hover:bg-slate-100 dark:hover:bg-zinc-800" onClick={() => togglePreviewSort("jumlah")}>
                            <div className="flex items-center justify-end gap-1">
                              Nominal (Rp)
                              {previewSortConfig?.key === "jumlah" && (
                                <span className="text-emerald-700">{previewSortConfig.direction === "asc" ? "↑" : "↓"}</span>
                              )}
                            </div>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-slate-800 dark:text-zinc-200">
                        {filteredAndSortedPreview.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-slate-500 dark:text-zinc-400 text-sm">
                              Tidak ada data yang cocok dengan pencarian.
                            </td>
                          </tr>
                        ) : (
                          filteredAndSortedPreview.map((p) => (
                            <tr key={p.pelangganId} className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/50 transition-colors">
                              <td className="px-4 py-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={selectedPreviewIds.has(p.pelangganId)}
                                  onChange={() => toggleSelectPreview(p.pelangganId)}
                                  className="rounded border-slate-300 dark:border-zinc-700 text-emerald-700 focus:ring-emerald-500 cursor-pointer"
                                />
                              </td>
                              <td className="px-4 py-2.5">
                                <p className="font-semibold text-xs text-slate-900 dark:text-zinc-100">{p.nama}</p>
                                <p className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono">{p.kodePelanggan}{p.paket ? ` · ${p.paket}` : ""}</p>
                              </td>
                              <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-zinc-400">
                                <div>{p.jatuhTempo ? formatDate(p.jatuhTempo) : "-"}</div>
                                {p.hariSiklus ? (
                                  <span className="text-[10px] text-sky-700 dark:text-sky-400 font-medium">
                                    Siklus tgl {p.hariSiklus}
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-zinc-400 capitalize">
                                {typeof p.kategori === "string" && p.kategori.trim()
                                  ? p.kategori.replace(/_/g, " ")
                                  : "-"}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  value={p.jumlah}
                                  onChange={(e) => updatePreviewJumlah(p.pelangganId, Number(e.target.value))}
                                  className="w-28 px-2 py-1 rounded-md border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-right text-xs font-semibold text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                                />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    <span>Terpilih: {selectedPreviewIds.size} dari {preview.length} tagihan</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                      Total: {formatRupiah(preview.filter(p => selectedPreviewIds.has(p.pelangganId)).reduce((s, p) => s + (p.jumlah || 0), 0))}
                    </span>
                  </div>
                </div>
              )}

              {autoResult && (
                <div className="p-3.5 rounded-xl text-sm bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200">
                  <p className="font-semibold">{autoResult.message}</p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">Dibuat: {autoResult.created} | Sudah ada: {autoResult.skipped}</p>
                </div>
              )}

              </div>

              <div className="flex items-center justify-end gap-2.5 px-6 py-3.5 border-t border-[var(--em-line)] bg-[var(--em-well)] shrink-0">
                <button
                  type="button"
                  onClick={() => { setShowAutoGenerate(false); setAutoResult(null); setPreview(null); }}
                  className="em-btn"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  form="auto-generate-modal-form"
                  disabled={generating || (preview !== null && selectedPreviewIds.size === 0)}
                  className="em-btn em-btn-primary disabled:opacity-50"
                >
                  {generating ? "Memproses..." : preview ? `Generate (${selectedPreviewIds.size})` : "Generate Semua"}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ClientPortal>
      )}

      {/* Modal Generate */}
      {showGenerate && (
        <ClientPortal onClose={() => setShowGenerate(false)}>
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[9999] p-3 sm:p-4 animate-in fade-in duration-150 overflow-y-auto"
            onClick={() => setShowGenerate(false)}
          >
            <div
              className="bg-[var(--em-card)] rounded-2xl border border-[var(--em-line-2)] shadow-2xl overflow-hidden w-full max-w-md max-h-[90vh] flex flex-col text-[var(--em-ink)]"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--em-line)] bg-[var(--em-well)] shrink-0">
              <div>
                <h2 className="font-bold text-[var(--em-ink)] text-base tracking-tight">Generate Tagihan Manual</h2>
                <p className="text-xs text-[var(--em-muted)]">Buat tagihan seragam untuk periode tertentu</p>
              </div>
              <button
                type="button"
                onClick={() => setShowGenerate(false)}
                className="p-1.5 rounded-lg text-[var(--em-muted)] hover:text-[var(--em-ink)] hover:bg-[var(--em-card-2)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form id="manual-generate-form" onSubmit={handleGenerate} className="flex flex-col flex-1 overflow-hidden min-h-0">
              <div className="p-6 space-y-4 flex-1 overflow-y-auto min-h-0">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Periode Tagihan</label>
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={formGenerate.bulan}
                      onChange={(e) => setFormGenerate({ ...formGenerate, bulan: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      required
                    >
                      {bulanList.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                    </select>
                    <select
                      value={formGenerate.tahun}
                      onChange={(e) => setFormGenerate({ ...formGenerate, tahun: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      required
                    >
                      {[2024, 2025, 2026, 2027, 2028].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Jumlah Tagihan (Rp)</label>
                  <input
                    type="number"
                    value={formGenerate.jumlah}
                    onChange={(e) => setFormGenerate({ ...formGenerate, jumlah: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    placeholder="50000"
                    required
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="untukSemua"
                    checked={formGenerate.untukSemua}
                    onChange={(e) => setFormGenerate({ ...formGenerate, untukSemua: e.target.checked })}
                    className="rounded border-slate-300 dark:border-zinc-700 accent-emerald-600 w-4 h-4"
                  />
                  <label htmlFor="untukSemua" className="text-sm text-slate-700 dark:text-zinc-300 font-medium cursor-pointer">
                    Generate untuk semua pelanggan aktif
                  </label>
                </div>

                {!formGenerate.untukSemua && (
                  <div className="space-y-2 p-3 bg-slate-50 dark:bg-zinc-950 rounded-xl border border-slate-200 dark:border-zinc-800">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">Pilih Pelanggan *</label>
                      {formGenerate.pelangganId && (
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          Dipilih: {pelangganList.find(p => p.id.toString() === formGenerate.pelangganId)?.nama || formGenerate.pelangganId}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-zinc-500" />
                      <input
                        type="text"
                        placeholder="Cari nama atau kode pelanggan..."
                        value={searchPelanggan}
                        onChange={(e) => setSearchPelanggan(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                    <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                      {pelangganList
                        .filter((p) =>
                          !searchPelanggan ||
                          p.nama.toLowerCase().includes(searchPelanggan.toLowerCase()) ||
                          p.kodePelanggan.toLowerCase().includes(searchPelanggan.toLowerCase())
                        )
                        .slice(0, 50)
                        .map((p) => {
                          const isSelected = formGenerate.pelangganId === p.id.toString();
                          return (
                            <div
                              key={p.id}
                              onClick={() => setFormGenerate({ ...formGenerate, pelangganId: p.id.toString() })}
                              className={`p-2 flex items-center justify-between text-xs cursor-pointer transition-colors ${
                                isSelected
                                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-bold"
                                  : "hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-200"
                              }`}
                            >
                              <div>
                                <span className="font-semibold">{p.nama}</span>
                                <span className="ml-1.5 font-mono text-[10px] text-slate-500 dark:text-zinc-400">({p.kodePelanggan})</span>
                              </div>
                              {isSelected && <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />}
                            </div>
                          );
                        })}
                      {pelangganList.length === 0 && (
                        <p className="p-3 text-center text-xs text-slate-500 dark:text-zinc-400">Memuat data pelanggan...</p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 px-6 py-3.5 border-t border-slate-100 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/80 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowGenerate(false)}
                  className="em-btn"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  form="manual-generate-form"
                  className="em-btn em-btn-primary"
                >
                  Generate Tagihan
                </button>
              </div>
            </form>
          </div>
        </div>
        </ClientPortal>
      )}

      {/* Modal Edit Nominal Tagihan */}
      {editNominalModal && (
        <ClientPortal onClose={() => setEditNominalModal(null)}>
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[9999] p-4 animate-in fade-in duration-150 overflow-y-auto"
            onClick={() => setEditNominalModal(null)}
          >
            <div
              className="bg-[var(--em-card)] rounded-2xl border border-[var(--em-line-2)] shadow-2xl overflow-hidden w-full max-w-md max-h-[90vh] flex flex-col text-[var(--em-ink)]"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--em-line)] bg-[var(--em-well)] shrink-0">
              <div>
                <h2 className="font-bold text-[var(--em-ink)] text-base tracking-tight">Ubah Nominal Tagihan</h2>
                <p className="text-xs text-[var(--em-muted)]">Sesuaikan angka tagihan bulan berjalan</p>
              </div>
              <button
                type="button"
                onClick={() => setEditNominalModal(null)}
                className="p-1.5 rounded-lg text-[var(--em-muted)] hover:text-[var(--em-ink)] hover:bg-[var(--em-card-2)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateNominal} className="flex flex-col flex-1 overflow-hidden min-h-0">
              <div className="p-6 space-y-4 flex-1 overflow-y-auto min-h-0">
                <div className="bg-slate-50 dark:bg-zinc-950 rounded-lg p-4 border border-slate-200/80 dark:border-zinc-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Pelanggan</span>
                    <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">{editNominalModal.nama}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Kode Pelanggan</span>
                    <span className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300">{editNominalModal.kodePelanggan}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Periode</span>
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {bulanList.find((b) => b.value === editNominalModal.bulan.toString())?.label} {editNominalModal.tahun}
                    </span>
                  </div>
                  {editNominalModal.noInvoice && (
                    <div className="flex items-center justify-between pt-1 border-t border-slate-200/60 dark:border-zinc-800">
                      <span className="text-[11px] text-slate-400 dark:text-zinc-500 font-medium">No. Invoice</span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">{editNominalModal.noInvoice}</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
                    Nominal Tagihan Baru (Rp)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-zinc-500">
                      Rp
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      required
                      value={inputNominal}
                      onChange={(e) => setInputNominal(e.target.value)}
                      placeholder="Contoh: 50000"
                      className="w-full pl-11 pr-4 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-base font-extrabold text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 tabular-nums"
                    />
                  </div>
                  {inputNominal && !isNaN(Number(inputNominal)) && (
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-1.5">
                      Terbaca: {formatRupiah(Number(inputNominal))}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed">
                    Perubahan nominal ini langsung berlaku untuk tagihan periode ini (selama belum dibayar).
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 p-6 border-t border-[var(--em-line)] bg-[var(--em-well)] shrink-0">
                <button
                  type="button"
                  onClick={() => setEditNominalModal(null)}
                  className="em-btn flex-1 justify-center"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingNominal}
                  className="em-btn em-btn-primary flex-1 justify-center disabled:opacity-50"
                >
                  {isSavingNominal ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ClientPortal>
      )}

      {/* Modal Bayar */}
      {showBayar && (
        <ClientPortal onClose={() => setShowBayar(null)}>
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[9999] p-3 sm:p-4 animate-in fade-in duration-150 overflow-y-auto"
            onClick={() => setShowBayar(null)}
          >
            <div
              className="bg-[var(--em-card)] rounded-2xl border border-[var(--em-line-2)] shadow-2xl overflow-hidden w-full max-w-md max-h-[90vh] flex flex-col text-[var(--em-ink)]"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--em-line)] bg-[var(--em-well)] shrink-0">
              <div>
                <h2 className="font-bold text-[var(--em-ink)] text-base tracking-tight">Catat Pembayaran</h2>
                <p className="text-xs text-[var(--em-muted)]">Konfirmasi pelunasan tagihan pelanggan</p>
              </div>
              <button
                type="button"
                onClick={() => setShowBayar(null)}
                className="p-1.5 rounded-lg text-[var(--em-muted)] hover:text-[var(--em-ink)] hover:bg-[var(--em-card-2)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form id="bayar-modal-form" onSubmit={handleBayar} className="flex flex-col flex-1 overflow-hidden min-h-0">
              <div className="p-6 space-y-4 flex-1 overflow-y-auto min-h-0">
                {/* Durasi Pembayaran (Advance Billing) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                    Durasi Pembayaran
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[1, 3, 6, 12].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDurasiBulan(m)}
                        className={`py-2 text-xs font-bold rounded-lg border transition ${
                          durasiBulan === m
                            ? "bg-emerald-700 text-white border-emerald-600 shadow-sm"
                            : "bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-700 hover:bg-slate-100"
                        }`}
                      >
                        {m === 1 ? "1 Bulan" : `${m} Bulan`}
                      </button>
                    ))}
                  </div>
                  {durasiBulan > 1 && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 font-medium">
                      Melunasi bulan berjalan + {durasiBulan - 1} bulan ke depan sekaligus
                    </p>
                  )}
                </div>

                <div className="bg-slate-50 dark:bg-zinc-950 rounded-lg p-4 border border-slate-100 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">
                      Total Pembayaran {durasiBulan > 1 ? `(${durasiBulan} Bulan)` : ""}
                    </p>
                    {durasiBulan > 1 && (
                      <span className="text-[10px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 px-2 py-0.5 rounded-full font-bold">
                        Bayar di Muka
                      </span>
                    )}
                  </div>
                  <p className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tracking-tight mt-0.5 tabular-nums">
                    {formatRupiah(showBayar.jumlah * durasiBulan)}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">Metode Pembayaran</label>
                  <select
                    value={formBayar.metode}
                    onChange={(e) => setFormBayar({ ...formBayar, metode: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    required
                    disabled={isPetugas}
                  >
                    {isPetugas ? (
                      <option value="tunai">Tunai (diterima petugas)</option>
                    ) : (
                      <>
                        <option value="transfer">Transfer Bank</option>
                        <option value="ewallet">E-Wallet</option>
                        <option value="qris">QRIS</option>
                        <option value="virtual_account">Virtual Account</option>
                        <option value="tunai">Tunai</option>
                      </>
                    )}
                  </select>
                  {isPetugas && (
                    <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2 mt-2">
                      Anda mencatat <b>pembayaran tunai</b> — tercatat atas nama Anda dengan status <b>pending</b> menunggu verifikasi admin.
                    </p>
                  )}
                  {formBayar.metode !== "tunai" ? (
                    <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2 mt-2">
                      Pembayaran non-tunai dicatat sebagai <b>pending</b> dan perlu diverifikasi admin di antrean verifikasi di atas.
                    </p>
                  ) : !isPetugas ? (
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2 mt-2">
                      Pembayaran tunai langsung diverifikasi <b>lunas</b> ke pembukuan kas.
                    </p>
                  ) : null}
                  <div className="mt-3">
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                      {formBayar.metode === "tunai"
                        ? "Upload Foto Bukti/Nota Tunai (Opsional)"
                        : "Upload Bukti Transfer"}
                    </label>
                    <input 
                      type="file" 
                      accept="image/*"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          try {
                            const compressed = await kompresGambar(file);
                            setFormBayar((prev) => ({ ...prev, buktiBayar: compressed }));
                          } catch {
                            showToast("Gagal memproses foto bukti", "error");
                            e.target.value = "";
                          }
                        } else {
                          setFormBayar((prev) => ({ ...prev, buktiBayar: "" }));
                        }
                      }}
                      className="w-full text-xs text-slate-500 dark:text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 dark:file:bg-emerald-950 file:text-emerald-700 dark:file:text-emerald-300 hover:file:bg-emerald-100"
                    />
                    {formBayar.buktiBayar && (
                      <div className="mt-2">
                        <img src={formBayar.buktiBayar} alt="Preview" className="h-24 object-cover rounded-lg border border-slate-200 dark:border-zinc-800" />
                      </div>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">Catatan (opsional)</label>
                  <input
                    type="text"
                    value={formBayar.catatan}
                    onChange={(e) => setFormBayar({ ...formBayar, catatan: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg text-xs font-medium text-slate-800 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-emerald-500/20"
                    placeholder="Bayar tunai via petugas"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 px-6 py-3.5 border-t border-[var(--em-line)] bg-[var(--em-well)] shrink-0">
                <button
                  type="button"
                  onClick={() => setShowBayar(null)}
                  className="em-btn"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  form="bayar-modal-form"
                  className="em-btn em-btn-primary"
                >
                  Konfirmasi Bayar
                </button>
              </div>
            </form>
          </div>
        </div>
        </ClientPortal>
      )}

      {/* Modal Blast WA Tagihan per RT */}
      {showBlastModal && (
        <ClientPortal onClose={() => { setShowBlastModal(false); setBlastResult(null); }}>
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[9999] p-3 sm:p-4 animate-in fade-in duration-150 overflow-y-auto"
            onClick={() => { setShowBlastModal(false); setBlastResult(null); }}
          >
            <div
              className="bg-[var(--em-card)] w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--em-line-2)] shadow-2xl overflow-hidden text-[var(--em-ink)]"
              onClick={(e) => e.stopPropagation()}
            >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--em-line)] bg-[var(--em-well)] shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--em-accent-soft)] text-[var(--em-accent-text)] flex items-center justify-center text-lg">
                  📢
                </div>
                <div>
                  <h2 className="font-bold text-[var(--em-ink)] text-base tracking-tight">Blast WhatsApp Tagihan Zona & RT</h2>
                  <p className="text-xs text-[var(--em-muted)]">Kirim pengingat tagihan massal per Zona, Kelurahan, atau RT</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setShowBlastModal(false); setBlastResult(null); }}
                className="p-1.5 rounded-lg text-[var(--em-muted)] hover:text-[var(--em-ink)] hover:bg-[var(--em-card-2)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 flex-1 overflow-y-auto min-h-0">
              {/* Filter / Kriteria Pengiriman */}
              <div className="bg-slate-50/70 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-zinc-800 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">🎯 Kriteria Target Penerima</span>
                  <button
                    type="button"
                    onClick={() => loadBlastPreview()}
                    disabled={blastLoading}
                    className="text-xs font-semibold bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-1.5 shadow-sm transition-all disabled:opacity-50"
                  >
                    {blastLoading ? "Memuat..." : "🔄 Refresh Target"}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1">Kelurahan</label>
                    <select
                      value={blastKelurahanId}
                      onChange={(e) => {
                        const newKel = e.target.value;
                        setBlastKelurahanId(newKel);
                        setBlastZonaId("");
                        loadBlastPreview({ kelurahanId: newKel, zonaId: "" });
                      }}
                      className="w-full rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    >
                      <option value="">Semua Kelurahan</option>
                      {kelurahanList.map((k) => (
                        <option key={k.id} value={k.id.toString()}>
                          🏛️ {k.nama}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1">Zona Operasional</label>
                    <select
                      value={blastZonaId}
                      onChange={(e) => {
                        const newZona = e.target.value;
                        setBlastZonaId(newZona);
                        loadBlastPreview({ zonaId: newZona });
                      }}
                      className="w-full rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    >
                      <option value="">Semua Zona</option>
                      {availableBlastZonas.map((z) => (
                        <option key={z.id} value={z.id.toString()}>
                          🏷️ {z.nama}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1">No. RT</label>
                    <input
                      type="text"
                      placeholder="01, 02..."
                      value={blastRt}
                      onChange={(e) => setBlastRt(e.target.value)}
                      onBlur={() => loadBlastPreview({ rt: blastRt })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          loadBlastPreview({ rt: blastRt });
                        }
                      }}
                      className="w-full rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 placeholder:text-slate-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1">Status Tagihan</label>
                    <select
                      value={blastStatusFilter}
                      onChange={(e) => {
                        setBlastStatusFilter(e.target.value);
                        loadBlastPreview({ statusFilter: e.target.value });
                      }}
                      className="w-full rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    >
                      <option value="semua_belum_lunas">Semua Belum Lunas</option>
                      <option value="belum_bayar">Hanya Belum Bayar</option>
                      <option value="tunggakan">Hanya Tunggakan</option>
                    </select>
                  </div>
                </div>

                {/* Quick Zona buttons */}
                {availableBlastZonas.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-zinc-400">Pilih Cepat Zona:</span>
                    {availableBlastZonas.map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => {
                          const newZ = blastZonaId === z.id.toString() ? "" : z.id.toString();
                          setBlastZonaId(newZ);
                          loadBlastPreview({ zonaId: newZ });
                        }}
                        className={`text-xs font-medium px-2.5 py-1 rounded-lg border transition-all ${
                          blastZonaId === z.id.toString()
                            ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-slate-900 dark:border-zinc-100 shadow-sm"
                            : "bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-800"
                        }`}
                      >
                        🏷️ {z.nama}
                      </button>
                    ))}
                    {blastZonaId && (
                      <button
                        type="button"
                        onClick={() => {
                          setBlastZonaId("");
                          loadBlastPreview({ zonaId: "" });
                        }}
                        className="text-xs font-medium text-rose-600 dark:text-rose-400 underline ml-1 hover:text-rose-700"
                      >
                        Reset Zona
                      </button>
                    )}
                  </div>
                )}

                {/* Quick RT buttons */}
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-zinc-400">Pilih Cepat RT:</span>
                  {["01", "02", "03", "04", "05"].map((rtVal) => (
                    <button
                      key={rtVal}
                      type="button"
                      onClick={() => {
                        setBlastRt(rtVal);
                        loadBlastPreview({ rt: rtVal });
                      }}
                      className={`text-xs font-medium px-2.5 py-1 rounded-lg border transition-all ${
                        blastRt === rtVal
                          ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-slate-900 dark:border-zinc-100 shadow-sm"
                          : "bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-800"
                      }`}
                    >
                      RT {rtVal}
                    </button>
                  ))}
                  {blastRt && (
                    <button
                      type="button"
                      onClick={() => {
                        setBlastRt("");
                        loadBlastPreview({ rt: "" });
                      }}
                      className="text-xs font-medium text-rose-600 dark:text-rose-400 underline ml-1 hover:text-rose-700"
                    >
                      Reset RT
                    </button>
                  )}
                </div>
              </div>

              {/* Status Gateway Banner */}
              {blastPreview && (
                <div
                  className={`p-3.5 rounded-lg border text-xs font-medium flex items-start gap-3 ${
                    blastPreview.isWaConfigured
                      ? "bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200/70 dark:border-emerald-900 text-emerald-950 dark:text-emerald-200"
                      : "bg-amber-50/70 dark:bg-amber-950/40 border-amber-200/70 dark:border-amber-900 text-amber-950 dark:text-amber-200"
                  }`}
                >
                  <span className="text-base leading-none">
                    {blastPreview.isWaConfigured ? "⚡" : "ℹ️"}
                  </span>
                  <div className="flex-1">
                    <p className="font-bold text-xs">
                      {blastPreview.isWaConfigured
                        ? "Gateway WhatsApp Aktif"
                        : "Mode Manual / Direct Link (WA_API_KEY Kosong)"}
                    </p>
                    <p className="text-xs mt-1 leading-relaxed opacity-90">
                      {blastPreview.isWaConfigured
                        ? "Pesan dikirim langsung via API ke nomor HP pelanggan dengan jeda anti-spam aman (1.2 detik/pesan)."
                        : "Sistem akan menyiapkan tautan direct link WhatsApp (wa.me) dengan pesan tagihan yang sudah siap kirim."}
                    </p>
                  </div>
                </div>
              )}

              {/* Ringkasan Target */}
              {blastPreview && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="border border-slate-200/80 dark:border-zinc-800 rounded-lg p-3.5 bg-white dark:bg-zinc-950 shadow-sm">
                    <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Target Warga</p>
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-zinc-100 mt-1 tabular-nums">{blastPreview.totalWarga} <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">Orang</span></p>
                  </div>
                  <div className="border border-slate-200/80 dark:border-zinc-800 rounded-lg p-3.5 bg-white dark:bg-zinc-950 shadow-sm">
                    <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Total Nominal Tagihan</p>
                    <p className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">{formatRupiah(blastPreview.totalNominal)}</p>
                  </div>
                  <div className="border border-slate-200/80 dark:border-zinc-800 rounded-lg p-3.5 bg-white dark:bg-zinc-950 shadow-sm col-span-2 sm:col-span-1">
                    <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Filter Zona & RT</p>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-200 mt-1">
                      {blastPreview.zonaNama ? `🏷️ Zona ${blastPreview.zonaNama}` : (blastZonaId ? `Zona #${blastZonaId}` : "Semua Zona")}
                      {blastRt ? ` · RT ${blastRt}` : ""}
                    </p>
                  </div>
                </div>
              )}

              {/* Anti-Banned Safe Delivery Protection */}
              {blastPreview && (
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-zinc-200">Mode Proteksi Anti-Banned WhatsApp</span>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                        Mengaktifkan antrean bertahap berjarak aman antar pesan agar nomor operasional {getBrandConfig().name} tidak diblokir.
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-semibold text-[10px]">
                    Aktif (Aman)
                  </span>
                </div>
              )}

              {/* Contoh Format Pesan WA */}
              {blastPreview && blastPreview.sampleMessage && (
                <div className="border border-slate-200/80 dark:border-zinc-800 rounded-lg p-3.5 bg-white dark:bg-zinc-950 shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                      <span>💬</span> Contoh Pesan WhatsApp Yang Dikirim
                    </span>
                    <button
                      type="button"
                      onClick={() => copySampleMessage(blastPreview.sampleMessage)}
                      className="text-xs font-semibold bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 rounded-lg px-2.5 py-1 transition-all"
                    >
                      {copiedMessage ? "✅ Tersalin!" : "📋 Salin Pesan"}
                    </button>
                  </div>
                  <pre className="text-xs font-mono bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-3 max-h-32 overflow-y-auto whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-zinc-200">
                    {blastPreview.sampleMessage}
                  </pre>
                </div>
              )}

              {/* Daftar Penerima Preview */}
              {blastPreview && blastPreview.recipients.length > 0 && (
                <div className="border border-slate-200/80 dark:border-zinc-800 rounded-lg overflow-hidden shadow-sm">
                  <div className="bg-slate-50/80 dark:bg-zinc-950/80 px-4 py-2.5 flex items-center justify-between border-b border-slate-200 dark:border-zinc-800">
                    <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                      Daftar Warga Target ({blastPreview.recipients.length} dari {blastPreview.totalWarga})
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                      Diurutkan per Zona & RT
                    </span>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800 text-xs bg-white dark:bg-zinc-900">
                    {blastPreview.recipients.map((r, idx) => (
                      <div key={r.tagihanId} className="p-3 flex items-center justify-between hover:bg-slate-50/60 dark:hover:bg-zinc-800/50 transition-colors gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="tabular-nums text-slate-500 dark:text-zinc-400 font-medium w-5 text-right">{idx + 1}.</span>
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-zinc-100">{r.nama}</p>
                            <div className="text-[11px] text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                              <span className="tabular-nums font-medium text-slate-600 dark:text-zinc-400">{r.noTelepon || "Tanpa No. WA"}</span>
                              {r.kelurahanNama && r.kelurahanNama !== "-" && (
                                <span className="border border-slate-200 dark:border-zinc-800 px-1.5 py-0.5 bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 rounded text-[10px]">
                                  🏛️ {r.kelurahanNama}
                                </span>
                              )}
                              {r.zonaNama && r.zonaNama !== "-" && (
                                <span className="border border-emerald-200/60 dark:border-emerald-900 px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 rounded text-[10px] font-medium">
                                  🏷️ {r.zonaNama}
                                </span>
                              )}
                              {r.rtRw && r.rtRw !== "-" && (
                                <span className="text-slate-600 dark:text-zinc-400 bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded text-[10px]">
                                  📍 {r.rtRw}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right flex items-center gap-3">
                          <div>
                            <p className="font-bold text-slate-900 dark:text-zinc-100">{formatRupiah(r.total)}</p>
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full inline-block mt-0.5 ${
                              r.status === "tunggakan"
                                ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200/60 dark:border-rose-900"
                                : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200/60 dark:border-amber-900"
                            }`}>
                              {r.status === "tunggakan" ? "Tunggakan" : "Belum Bayar"}
                            </span>
                          </div>
                          {!blastPreview.isWaConfigured && r.noTelepon && (
                            <a
                              href={r.waLink || buildDirectWaLinkTagihan({
                                noInvoice: r.noInvoice,
                                bulan: parseInt(blastBulan) || new Date().getMonth() + 1,
                                tahun: parseInt(blastTahun) || new Date().getFullYear(),
                                jumlah: r.total,
                                denda: r.denda,
                                status: r.status,
                                jatuhTempo: new Date(),
                                pelanggan: { nama: r.nama, noTelepon: r.noTelepon },
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-semibold bg-emerald-50 dark:bg-emerald-950 hover:bg-emerald-100 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800 px-3 py-1.5 rounded-lg transition-all inline-flex items-center gap-1 shadow-sm active:scale-95"
                              title="Buka WhatsApp dengan pesan tagihan warga ini"
                            >
                              <span>💬</span>
                              <span>Buka WA ↗</span>
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Hasil Pengiriman (Setelah Submit) */}
              {blastResult && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 p-4 bg-emerald-50/70 dark:bg-emerald-950/40">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xl">✅</span>
                    <h3 className="font-bold text-sm text-emerald-950 dark:text-emerald-200">{blastResult.message}</h3>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-medium mt-2">
                    <span className="bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 px-2.5 py-1 rounded-lg">
                      Terkirim: {blastResult.hasil.terkirim}
                    </span>
                    <span className="bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200 px-2.5 py-1 rounded-lg">
                      Pending: {blastResult.hasil.pending}
                    </span>
                    {blastResult.hasil.gagal > 0 && (
                      <span className="bg-rose-100 dark:bg-rose-900 text-rose-800 dark:text-rose-200 px-2.5 py-1 rounded-lg">
                        Gagal: {blastResult.hasil.gagal}
                      </span>
                    )}
                  </div>

                  {/* Jika mode link manual (wa.me) */}
                  {blastResult.hasil.links && blastResult.hasil.links.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-emerald-200/60 dark:border-emerald-900">
                      <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-300 mb-2">
                        💬 Tautan WhatsApp Siap Kirim ({blastResult.hasil.links.length} Warga):
                      </p>
                      <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                        {blastResult.hasil.links.map((lnk) => (
                          <div key={lnk.pelangganId} className="flex items-center justify-between bg-white dark:bg-zinc-900 border border-emerald-200/60 dark:border-emerald-900 rounded-lg px-3 py-2 text-xs">
                            <div>
                              <span className="font-semibold text-slate-900 dark:text-zinc-100">{lnk.nama}</span>{" "}
                              <span className="text-slate-500 dark:text-zinc-400 text-[11px]">({lnk.noTelepon})</span>
                            </div>
                            <a
                              href={lnk.link}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold bg-emerald-700 hover:bg-emerald-700 text-white rounded-lg px-2.5 py-1 text-xs shadow-sm transition-all"
                            >
                              Buka WA ↗
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer (Pinned / Sticky Bottom) */}
            <div className="flex items-center justify-end gap-2.5 px-6 py-3.5 border-t border-slate-100 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/80 shrink-0">
              <button
                type="button"
                onClick={() => { setShowBlastModal(false); setBlastResult(null); }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-semibold rounded-lg text-xs transition-all"
              >
                {blastResult ? "Tutup" : "Batal"}
              </button>
              <button
                type="button"
                onClick={handleSendBlast}
                disabled={blastSending || blastLoading || !blastPreview || blastPreview.totalWarga === 0}
                className="em-btn em-btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {blastSending ? (
                  <>
                    <span className="animate-spin">⏳</span>
                    <span>Sedang Mengirim Blast...</span>
                  </>
                ) : (
                  <>
                    <span>🚀</span>
                    <span>
                      Kirim Blast WA ({blastPreview ? `${blastPreview.totalWarga} Warga` : "..."})
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
        </ClientPortal>
      )}
      {/* Modal Lightbox Foto Bukti Pembayaran */}
      {previewBuktiModal && (
        <ClientPortal onClose={() => setPreviewBuktiModal(null)}>
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150 overflow-y-auto"
            onClick={() => setPreviewBuktiModal(null)}
          >
            <div
              className="relative bg-[var(--em-card)] rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-[var(--em-line-2)] text-[var(--em-ink)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--em-line)] bg-[var(--em-well)]">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-zinc-100 text-sm tracking-tight">
                    Foto Bukti Pembayaran
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    {previewBuktiModal.nama} {previewBuktiModal.kode ? `(${previewBuktiModal.kode})` : ""} •{" "}
                    {previewBuktiModal.nominal ? formatRupiah(previewBuktiModal.nominal) : ""} •{" "}
                    <span className="capitalize">{labelMetode(previewBuktiModal.metode || "")}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={previewBuktiModal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={`bukti-bayar-${previewBuktiModal.nama.replace(/\s+/g, "_")}.jpg`}
                    className="text-xs font-semibold px-2.5 py-1.5 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-700 transition shadow-sm"
                  >
                    ↗ Buka Ukuran Penuh
                  </a>
                  <button
                    type="button"
                    onClick={() => setPreviewBuktiModal(null)}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-4 flex items-center justify-center bg-slate-900/5 dark:bg-black/40 overflow-auto flex-1 max-h-[70vh]">
                {previewBuktiImgError ? (
                  <div className="text-center py-8 px-4 text-slate-500 dark:text-zinc-400">
                    <AlertCircle className="w-10 h-10 mx-auto text-amber-500 mb-2" />
                    <p className="text-sm font-semibold">Foto bukti tidak dapat dimuat atau telah dihapus.</p>
                    <a
                      href={previewBuktiModal.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block mt-3 text-xs text-indigo-600 dark:text-indigo-400 underline font-medium"
                    >
                      Buka tautan file langsung
                    </a>
                  </div>
                ) : (
                  <img
                    src={previewBuktiModal.url}
                    alt="Bukti Pembayaran"
                    className="max-h-full max-w-full object-contain rounded-lg shadow-sm"
                    onError={() => setPreviewBuktiImgError(true)}
                  />
                )}
              </div>
            </div>
          </div>
        </ClientPortal>
      )}

      {/* Embrix Invoice Paper Drawer / Mobile Bottom Sheet */}
      <EmbrixInvoiceDrawer
        invoice={selectedInvoice}
        bulanLabel={
          selectedInvoice
            ? bulanList.find((b) => b.value === selectedInvoice.bulan.toString())?.label || String(selectedInvoice.bulan)
            : ""
        }
        isPetugas={isPetugas}
        checkingGatewayId={checkingGatewayId}
        onClose={() => setSelectedInvoiceId(null)}
        onBayar={(t) => {
          setSelectedInvoiceId(null);
          openBayarFor(t);
        }}
        onCheckGateway={handleCheckGateway}
        onEditNominal={(t) => {
          setSelectedInvoiceId(null);
          openEditNominalFor(t);
        }}
        onOpenBukti={openBuktiModal}
      />

      {/* Modal Bayar Kolektif Satu Pintu */}
      <ModalBayarKolektif
        isOpen={showKolektifModal}
        onClose={() => setShowKolektifModal(false)}
        onSuccess={() => {
          fetchTagihan();
        }}
        defaultBulan={bulan ? parseInt(bulan, 10) : undefined}
        defaultTahun={tahun ? parseInt(tahun, 10) : undefined}
      />
    </div>
  );
}
