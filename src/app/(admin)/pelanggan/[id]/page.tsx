"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { formatRupiah, formatDate } from "@/lib/utils";
import ModalApprovalPelanggan from "@/components/ModalApprovalPelanggan";
import ModalStatusPelanggan from "@/components/ModalStatusPelanggan";
import { useToast } from "@/components/Toast";
import { ShieldCheck, Play, Pause, X, AlertTriangle, MessageCircle, RefreshCw, CheckCircle2, Check } from "lucide-react";
import { formatMediaUrl } from "@/lib/foto";
import { getRegistrationSourceInfo, getWaStatusInfo } from "@/lib/pelanggan-status";

const PetaLokasi = dynamic(() => import("@/components/PetaLokasi"), {
  ssr: false,
  loading: () => (
    <div className="h-52 w-full border border-slate-200/80 bg-slate-100 rounded-2xl flex items-center justify-center">
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider animate-pulse">Memuat Peta…</p>
    </div>
  ),
});

type Kelurahan = { id: number; nama: string; kecamatan?: string | null };
type Paket = { id: number; nama: string; harga: number | null; deskripsi?: string };
type PelangganDetail = {
  id: number;
  kodePelanggan?: string;
  nama: string;
  noTelepon: string;
  kategori: string;
  alamat: string;
  rtRw?: string;
  fotoRumah?: string;
  patokanLokasi?: string;
  latitude?: number | null;
  longitude?: number | null;
  koordinatSumber?: string;
  koordinatAkurasi?: number | null;
  penanggungjawab?: string;
  referal?: string;
  customTarif?: number | null;
  status: string;
  catatan?: string;
  kelurahan?: Kelurahan | null;
  wilayah?: {
    id: number;
    nama: string;
    zonaId?: number | null;
    zona?: { id: number; nama: string; warna?: string | null; keterangan?: string | null } | null;
  } | null;
  paket?: Paket | null;
  createdAt: string;
  jadwal: {
    id: number;
    hari: string;
    jam?: string;
    aktif: boolean;
    rute: { id: number; nama: string; jam?: string; kendaraanId?: number | null; kendaraan?: { id: number; nama: string; platNomor: string | null; jenis: string } | null; petugasId?: number | null };
  }[];
  tagihan: {
    id: number;
    bulan: number;
    tahun: number;
    jumlah: number;
    status: string;
    jatuhTempo: string;
    tanggalLunas?: string;
  }[];
  pembayaran: {
    id: number;
    jumlah: number;
    metode: string;
    status: string;
    createdAt: string;
    buktiBayar?: string | null;
  }[];
  pengangkutan: {
    id: number;
    tanggal: string;
    status: string;
    catatan?: string;
    petugas?: { nama: string } | null;
  }[];
  komplain: {
    id: number;
    jenis: string;
    deskripsi: string;
    status: string;
    createdAt: string;
  }[];
};

export default function DetailPelangganPage() {
  const params = useParams();
  const router = useRouter();
  const { showToast } = useToast();
  const [data, setData] = useState<PelangganDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [fotoError, setFotoError] = useState(false);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [editTagihanModal, setEditTagihanModal] = useState<{
    id: number;
    bulan: number;
    tahun: number;
    jumlah: number;
    status: string;
  } | null>(null);
  const [statusBaru, setStatusBaru] = useState<string>("");
  const [isUpdatingTagihan, setIsUpdatingTagihan] = useState(false);
  const [previewBuktiModal, setPreviewBuktiModal] = useState<{
    url: string;
    nama: string;
    kode?: string;
    metode?: string;
    nominal?: number;
  } | null>(null);
  const [previewBuktiImgError, setPreviewBuktiImgError] = useState(false);
  const [cekWaLoading, setCekWaLoading] = useState(false);
  const [verifikasiLoading, setVerifikasiLoading] = useState(false);

  async function handleCekWa() {
    if (!data?.id || !data.noTelepon) return;
    setCekWaLoading(true);
    try {
      const res = await fetch("/api/pelanggan/cek-wa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: data.id }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || "Gagal memverifikasi WhatsApp");

      const tgl = new Date().toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
      const isAktif = resData.result?.waAktif;
      const cleanCat = (data.catatan || "").replace(/\[WA:[^\]]+\]/g, "").trim();
      const tag = `[WA: ${isAktif ? "Aktif" : "Tidak Terdaftar"} (${tgl})]`;
      const updatedCatatan = cleanCat ? `${cleanCat} | ${tag}` : tag;

      setData((prev) =>
        prev
          ? {
              ...prev,
              catatan: updatedCatatan,
            }
          : null
      );

      if (isAktif) {
        showToast(`🟢 WhatsApp ${data.nama} (${data.noTelepon}) TERVERIFIKASI AKTIF`, "success");
      } else {
        showToast(`🔴 Nomor ${data.noTelepon} TIDAK TERDAFTAR di WhatsApp`, "error");
      }
    } catch (err: any) {
      showToast(err.message || "Gagal mengecek WhatsApp", "error");
    } finally {
      setCekWaLoading(false);
    }
  }

  async function handleVerifikasiRute() {
    if (!data?.id) return;
    setVerifikasiLoading(true);
    const tgl = new Date().toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const clean = (data.catatan || "").replace(/\[Rute Terverifikasi[^\]]*\]/g, "").trim();
    const updatedCatatan = clean ? `${clean} | [Rute Terverifikasi (${tgl})]` : `[Rute Terverifikasi (${tgl})]`;

    try {
      const res = await fetch(`/api/pelanggan/${data.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catatan: updatedCatatan }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal memperbarui verifikasi rute");
      }

      setData((prev) => (prev ? { ...prev, catatan: updatedCatatan } : null));
      showToast("✓ Rute jemput armada & koordinat baru berhasil diverifikasi", "success");
    } catch (err: any) {
      showToast(err.message || "Gagal memverifikasi rute", "error");
    } finally {
      setVerifikasiLoading(false);
    }
  }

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

  async function handleUpdateStatusTagihan() {
    if (!editTagihanModal || !statusBaru) return;
    setIsUpdatingTagihan(true);
    try {
      const res = await fetch(`/api/tagihan/${editTagihanModal.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: statusBaru }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal mengubah status tagihan");
      }
      showToast(
        `Status tagihan ${bulanList[editTagihanModal.bulan - 1]} ${editTagihanModal.tahun} berhasil diubah ke ${
          statusBaru === "belum_bayar" ? "Belum Bayar" : statusBaru === "lunas" ? "Lunas" : "Tunggakan"
        }`,
        "success"
      );
      // Refresh data pelanggan agar status tagihan & riwayat pembayaran langsung sinkron
      const freshRes = await fetch(`/api/pelanggan/${params.id}`);
      if (freshRes.ok) {
        setData(await freshRes.json());
      }
      setEditTagihanModal(null);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Terjadi kesalahan", "error");
    } finally {
      setIsUpdatingTagihan(false);
    }
  }

  useEffect(() => {
    async function fetchData() {
      try {
        const res = await fetch(`/api/pelanggan/${params.id}`);
        if (!res.ok) {
          router.push("/pelanggan");
          return;
        }
        setData(await res.json());
      } catch {
        router.push("/pelanggan");
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [params.id, router]);

  if (loading) {
    return (
      <div className="p-6 animate-pulse space-y-4">
        <div className="h-8 bg-slate-100 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 rounded-xl w-64" />
        <div className="h-48 bg-slate-100 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 rounded-2xl" />
        <div className="h-32 bg-slate-100 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 rounded-2xl" />
      </div>
    );
  }

  if (!data) return null;

  const bulanList = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];

  const srcInfo = getRegistrationSourceInfo(data);
  const waInfo = getWaStatusInfo(data);

  const tagihanAktif = data.tagihan.filter((t) => t.status !== "lunas");
  const totalTagihan = data.tagihan.reduce((sum, t) => sum + t.jumlah, 0);
  const totalBayar = data.pembayaran.reduce((sum, p) => sum + p.jumlah, 0);

  const tagihanLunas = data.tagihan.filter((t) => t.status === "lunas").sort((a, b) => {
    if (a.tahun !== b.tahun) return b.tahun - a.tahun;
    return b.bulan - a.bulan;
  });
  const lunasSampai = tagihanLunas.length > 0 ? `${bulanList[tagihanLunas[0].bulan - 1]} ${tagihanLunas[0].tahun}` : "Belum ada";

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={() => router.push("/pelanggan")}
          className="p-2 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-400 rounded-xl transition"
        >
          <svg className="w-5 h-5 text-slate-600 dark:text-zinc-400 font-bold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 12H5m7 7l-7-7 7-7" />
          </svg>
        </button>
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-zinc-100 leading-none mb-1">{data.nama}</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400 font-medium">Detail pelanggan</p>
        </div>
        <div className="ml-auto flex items-center gap-2 flex-wrap justify-end">
          {srcInfo.source === "update_mandiri" ? (
            <span
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold border ${srcInfo.badgeClass}`}
            >
              <span>🔵 Update Mandiri</span>
              {srcInfo.isVerified ? (
                <span className="text-emerald-700 dark:text-emerald-400">✓ Rute OK</span>
              ) : (
                <span className="text-amber-800 dark:text-amber-300 animate-pulse">⚠️ Tinjau Rute</span>
              )}
            </span>
          ) : srcInfo.source === "pendaftar_baru" ? (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
              🟢 Pendaftar Baru (Web)
            </span>
          ) : null}

          <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold uppercase ${
            data.status === "aktif" ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800" :
            data.status === "calon" ? "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800" :
            data.status === "libur" ? "bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800" :
            "bg-slate-200 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-300"
          }`}>
            {data.status === "calon" ? "Calon" : data.status}
          </span>
        </div>
        {data.status === "calon" && (
          <button
            onClick={() => setShowApprovalModal(true)}
            className="ml-2 inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-sm active:scale-95"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Approval &amp; Tentukan Zona Pickup</span>
          </button>
        )}
        {data.status === "aktif" && (
          <button
            onClick={() => setShowStatusModal(true)}
            className="ml-2 inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 rounded-xl text-xs font-bold transition shadow-sm active:scale-95"
            title="Ubah Status / Nonaktifkan Layanan"
          >
            <Pause className="w-3.5 h-3.5 fill-current" />
            <span>Kelola Status</span>
          </button>
        )}
        {(data.status === "nonaktif" || data.status === "libur") && (
          <button
            onClick={() => setShowStatusModal(true)}
            className="ml-2 inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-sm active:scale-95"
            title="Aktifkan Kembali Layanan"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Aktifkan Kembali</span>
          </button>
        )}
      </div>

      {/* Banner Menunggu Approval & Penentuan Zona */}
      {data.status === "calon" && (
        <div className="mb-6 p-4 bg-gradient-to-r from-amber-500/10 via-emerald-500/10 to-teal-500/10 border border-amber-500/30 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start sm:items-center gap-3">
            <span className="text-2xl">⏳</span>
            <div>
              <p className="text-sm font-bold text-slate-800 dark:text-zinc-100">
                Calon Pelanggan Baru — Menunggu Approval &amp; Penentuan Zona Admin Pusat
              </p>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                {data.fotoRumah || (data.latitude && data.longitude)
                  ? "Survei lapangan telah dilakukan. Tentukan zona area pickup dan rute armada untuk mengaktifkan pelanggan."
                  : "Menunggu kelengkapan survei lapangan atau lengkapi zona langsung untuk mengaktifkan."}
                {data.referal && ` • Surveyor/Reff: ${data.referal}`}
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowApprovalModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-sm whitespace-nowrap active:scale-95"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Approval &amp; Tentukan Zona</span>
          </button>
        </div>
      )}

      {/* Banner Pelanggan Nonaktif */}
      {data.status === "nonaktif" && (
        <div className="mb-6 p-4 bg-slate-100 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-800 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 flex items-center justify-center text-lg font-black shrink-0 shadow-sm">
              ⏸️
            </div>
            <div>
              <p className="text-sm font-extrabold text-slate-900 dark:text-zinc-100">
                Layanan Pelanggan Sedang Nonaktif
              </p>
              <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
                Pengangkutan sampah rutin dan tagihan bulanan otomatis dihentikan. Seluruh riwayat transaksi pembayaran terdahulu tetap tersimpan aman di pembukuan.
                {data.catatan && <span className="block mt-0.5 font-medium text-slate-700 dark:text-zinc-300">Catatan: {data.catatan}</span>}
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowStatusModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-sm whitespace-nowrap active:scale-95"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Aktifkan Kembali</span>
          </button>
        </div>
      )}

      {/* Banner Pelanggan Libur */}
      {data.status === "libur" && (
        <div className="mb-6 p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 flex items-center justify-center text-lg font-black shrink-0 shadow-sm">
              🏖️
            </div>
            <div>
              <p className="text-sm font-extrabold text-amber-950 dark:text-amber-200">
                Pelanggan Sedang Libur / Cuti Pengangkutan
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                Penjemputan sampah harian dijeda sementara waktu. Data langganan tetap terdaftar aktif.
                {data.catatan && <span className="block mt-0.5 font-medium text-amber-900 dark:text-amber-200">Catatan: {data.catatan}</span>}
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowStatusModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-sm whitespace-nowrap active:scale-95"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Selesai Libur (Aktifkan)</span>
          </button>
        </div>
      )}

      {/* Banner Update Mandiri (Jika Ada Update Titik Koordinat GPS & Foto Baru) */}
      {srcInfo.source === "update_mandiri" && (
        <div className={`mb-6 p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm ${
          srcInfo.isVerified
            ? "bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800"
            : "bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800"
        }`}>
          <div className="flex items-start sm:items-center gap-3">
            <span className="text-2xl">{srcInfo.isVerified ? "🗺️" : "📍"}</span>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                {srcInfo.isVerified
                  ? "Update Titik GPS & Foto Rumah — Rute Armada Terverifikasi"
                  : "Update Mandiri Titik GPS & Foto Rumah — Perlu Tinjau Rute Armada"}
              </p>
              <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
                {srcInfo.detailText}. Koordinat dan foto tampak depan rumah telah otomatis diperbarui sehingga tim armada penjemputan dapat langsung menuju titik akurat.
                {srcInfo.verifikasiText && <span className="block mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">{srcInfo.verifikasiText}</span>}
              </p>
            </div>
          </div>
          {!srcInfo.isVerified && (
            <button
              onClick={handleVerifikasiRute}
              disabled={verifikasiLoading}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm whitespace-nowrap active:scale-95 disabled:opacity-50"
            >
              {verifikasiLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>Verifikasi Rute Armada</span>
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Informasi Pelanggan */}
        <div className="lg:col-span-1 space-y-6">
          {/* Kode Pelanggan & Barcode */}
          {data.kodePelanggan && (
            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-sm p-5 text-center">
              <p className="text-xs text-slate-400 dark:text-zinc-500 font-semibold uppercase tracking-wide mb-2">Kode Pelanggan</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight tracking-widest mb-3 font-mono">{data.kodePelanggan}</p>
              {/* Barcode visual */}
              <div className="bg-white p-2 rounded-lg inline-block border border-slate-200 dark:border-zinc-700">
                <svg className="mx-auto" width="220" height="50" viewBox="0 0 220 50">
                  <rect x="0" y="0" width="4" height="44" fill="#000" />
                  {data.kodePelanggan.split("").map((char, i) => (
                    <rect
                      key={i}
                      x={6 + i * 14}
                      y="4"
                      width={char === "-" ? 3 : 5}
                      height="36"
                      fill={char === "-" ? "#fff" : "#000"}
                    />
                  ))}
                  <rect x="216" y="0" width="4" height="44" fill="#000" />
                </svg>
              </div>
              <p className="text-xs text-slate-400 dark:text-zinc-500 font-bold mt-2 font-mono">{data.kodePelanggan}</p>
            </div>
          )}

          {/* Foto Depan Rumah (Geotag) */}
          {(data.fotoRumah || (data.latitude && data.longitude)) && (
            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-sm p-5">
              <h2 className="font-bold text-slate-900 dark:text-zinc-100 text-base mb-3 flex items-center gap-2">
                <svg className="w-4 h-4 text-emerald-700 dark:text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                Foto Depan Rumah
              </h2>
              {data.fotoRumah && !fotoError ? (
                <Image
                  src={data.fotoRumah}
                  alt={`Foto depan rumah ${data.nama}`}
                  unoptimized
                  width={800}
                  height={400}
                  onError={() => setFotoError(true)}
                  className="w-full h-52 object-cover rounded-2xl border border-slate-200/80 dark:border-zinc-700 shadow-sm"
                />
              ) : fotoError ? (
                <div className="w-full h-52 rounded-2xl border-2 border-dashed border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 flex flex-col items-center justify-center text-amber-700 dark:text-amber-400 p-4 text-center">
                  <AlertTriangle className="w-8 h-8 mb-2 text-amber-500" />
                  <span className="text-sm font-bold">Foto Tidak Dapat Dimuat</span>
                  <span className="text-xs text-amber-700/90 dark:text-amber-400/80 mt-1">Berkas gambar rusak atau belum terunggah</span>
                </div>
              ) : (
                <div className="w-full h-52 rounded-2xl border-2 border-dashed border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-800/30 flex flex-col items-center justify-center text-slate-400 dark:text-zinc-500">
                  <svg className="w-10 h-10 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  <span className="text-sm font-medium">Belum ada foto</span>
                </div>
              )}
              {data.latitude && data.longitude && (
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 font-mono">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      {data.latitude.toFixed(6)}, {data.longitude.toFixed(6)}
                    </span>
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                      data.koordinatSumber === "exif_foto"
                        ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                        : data.koordinatSumber === "gps_perangkat"
                        ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                        : "bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400"
                    }`}>
                      {{
                        exif_foto: "Geotag dari Foto",
                        gps_perangkat: "GPS Perangkat",
                        manual: "Manual",
                      }[data.koordinatSumber || ""] || "Manual"}
                    </span>
                    {data.koordinatAkurasi ? (
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">± {Math.round(data.koordinatAkurasi)} m</span>
                    ) : null}
                  </div>
                  <a
                    href={`https://www.google.com/maps?q=${data.latitude},${data.longitude}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
                  >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                    Buka Google Maps ↗
                  </a>
                  <div className="h-52 rounded-xl border border-slate-200/80 dark:border-zinc-800 overflow-hidden">
                    <PetaLokasi
                      latitude={data.latitude}
                      longitude={data.longitude}
                      className="h-52 w-full"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-sm p-5">
            <h2 className="font-bold text-slate-900 dark:text-zinc-100 text-base mb-4">Informasi</h2>
            <div className="space-y-3 text-sm">
              <div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">No. Telepon &amp; WhatsApp</p>
                <div className="flex items-center justify-between gap-2 mt-0.5 flex-wrap">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm font-mono">{data.noTelepon || "—"}</p>
                    {data.noTelepon && (
                      <a
                        href={`https://wa.me/${data.noTelepon.replace(/^0/, "62")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 hover:underline font-bold"
                        title="Chat via WhatsApp"
                      >
                        <MessageCircle size={13} />
                        <span>Chat</span>
                      </a>
                    )}
                  </div>
                  {data.noTelepon && data.noTelepon.trim().length >= 9 && (
                    <button
                      type="button"
                      onClick={handleCekWa}
                      disabled={cekWaLoading}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-zinc-200 bg-slate-100 hover:bg-emerald-50 dark:bg-zinc-800 dark:hover:bg-emerald-950/40 rounded-lg border border-slate-200 dark:border-zinc-700 transition disabled:opacity-50"
                    >
                      {cekWaLoading ? <RefreshCw size={11} className="animate-spin text-emerald-700" /> : <RefreshCw size={11} />}
                      <span>Cek Status WA</span>
                    </button>
                  )}
                </div>
                <div className="mt-1.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${waInfo.badgeClass}`}
                    title={waInfo.detail}
                  >
                    <span>{waInfo.icon}</span>
                    <span>{waInfo.label}</span>
                    {waInfo.dateText && <span className="opacity-75 font-normal">({waInfo.dateText})</span>}
                  </span>
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Sumber Pendaftaran</p>
                <div className="mt-0.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${srcInfo.badgeClass}`}
                  >
                    <span>{srcInfo.label}</span>
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                    {srcInfo.detailText}
                  </p>
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Kategori</p>
                <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">
                  {{
                    level_1: "🏠 Level 1 — Volume Sangat Kecil",
                    level_2: "🏘️ Level 2 — Volume Kecil–Sedang",
                    level_3: "🏪 Level 3 — Volume Sedang",
                    level_4: "🏢 Level 4 — Volume Sedang–Besar",
                    level_5: "🏨 Level 5 — Volume Besar",
                    level_6: "🏭 Level 6 — Volume Sangat Besar",
                    level_7: "🏗️ Level 7 — Volume Ekstra Besar",
                    level_8: "🏬 Level 8 — Volume Komersial Besar",
                    level_9: "🏥 Level 9 — Volume Maksimal",
                    level_10: "🏙️ Level 10 — Volume Korporat",
                  }[data.kategori] || data.kategori}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Alamat</p>
                <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">{data.alamat}</p>
              </div>
              {data.rtRw && (
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">RT/RW</p>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">{data.rtRw}</p>
                </div>
              )}
              <div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Kelurahan &amp; Kecamatan</p>
                <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">
                  {data.kelurahan?.nama ?? "—"}
                  {data.kelurahan?.kecamatan ? ` (Kec. ${data.kelurahan.kecamatan})` : ""}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Zona Area Pickup</p>
                {data.wilayah?.zona ? (
                  <div className="flex items-center justify-between mt-0.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: data.wilayah.zona.warna || "#10b981" }}
                      />
                      <span className="font-bold text-slate-900 dark:text-zinc-100 text-sm">
                        {data.wilayah.zona.nama}
                      </span>
                    </div>
                    <button
                      onClick={() => setShowApprovalModal(true)}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      Ubah Zona
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">Belum ditentukan</span>
                    <button
                      onClick={() => setShowApprovalModal(true)}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      + Tentukan Zona
                    </button>
                  </div>
                )}
              </div>
              {data.wilayah && (
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Wilayah / RT</p>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">{data.wilayah.nama}</p>
                </div>
              )}
              {data.patokanLokasi && (
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Patokan Lokasi</p>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">{data.patokanLokasi}</p>
                </div>
              )}
              {data.latitude && data.longitude && (
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Koordinat</p>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100 font-mono text-xs">
                    {data.latitude}, {data.longitude}
                  </p>
                  <a
                    href={`https://www.google.com/maps?q=${data.latitude},${data.longitude}`}
                    target="_blank"
                    className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline font-medium inline-flex items-center gap-1 mt-1"
                  >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                    Buka Google Maps
                  </a>
                </div>
              )}
              {data.penanggungjawab && (
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Penanggung Jawab</p>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">{data.penanggungjawab}</p>
                </div>
              )}
              {data.referal && (
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Referal</p>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">{data.referal}</p>
                </div>
              )}
              {data.paket && (
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Paket Langganan</p>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">{data.paket.nama}</p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">{data.paket.harga != null ? `${formatRupiah(data.paket.harga)}/bln` : "Tarif variabel"}</p>
                </div>
              )}
              {data.customTarif && (
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Tarif Kustom</p>
                  <p className="font-semibold text-emerald-700 dark:text-emerald-400 text-sm">{formatRupiah(data.customTarif)}/bln</p>
                </div>
              )}
              <div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Tanggal Daftar</p>
                <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">{formatDate(data.createdAt)}</p>
              </div>
            </div>
          </div>

          {/* Ringkasan Keuangan */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-sm p-5">
            <h2 className="font-bold text-slate-900 dark:text-zinc-100 text-base mb-4">Ringkasan Keuangan</h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-zinc-400 font-medium">Total Tagihan</span>
                <span className="font-semibold text-slate-900 dark:text-zinc-100">{formatRupiah(totalTagihan)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-zinc-400 font-medium">Total Bayar</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">{formatRupiah(totalBayar)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-100 dark:border-zinc-800 pt-3">
                <span className="text-slate-500 dark:text-zinc-400 font-medium">Sisa Tagihan</span>
                <span className={`font-semibold ${totalTagihan - totalBayar > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                  {formatRupiah(Math.max(0, totalTagihan - totalBayar))}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-100 dark:border-zinc-800 pt-3">
                <span className="text-slate-500 dark:text-zinc-400 font-medium">Lunas Sampai</span>
                <span className="font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200/60 dark:border-sky-800/50 px-2 py-0.5 rounded-md text-xs">{lunasSampai}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-zinc-400 font-medium">Tagihan Aktif (Belum Lunas)</span>
                <span className="font-semibold text-amber-700 dark:text-amber-400">{tagihanAktif.length}</span>
              </div>
            </div>
          </div>

          {/* Jadwal */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-sm p-5">
            <h2 className="font-bold text-slate-900 dark:text-zinc-100 text-base mb-4">Jadwal Pengangkutan</h2>
            {data.jadwal.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-zinc-500 font-medium">Belum ada jadwal</p>
            ) : (
              <div className="space-y-2">
                {data.jadwal.map((j) => (
                  <div key={j.id} className="bg-slate-50 dark:bg-zinc-800/50 rounded-xl border border-slate-200/60 dark:border-zinc-800 p-3 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-zinc-100">{j.hari}</span>
                      {j.jam && <span className="text-slate-500 dark:text-zinc-400 font-normal">• {j.jam}</span>}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 font-normal mt-0.5">
                      {j.rute.nama}
                      {j.rute.kendaraan && (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium"> • 🚛 {j.rute.kendaraan.nama}{j.rute.kendaraan.platNomor ? ` (${j.rute.kendaraan.platNomor})` : ""}</span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Tagihan */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-sm p-5">
            <h2 className="font-bold text-slate-900 dark:text-zinc-100 text-base mb-4">Tagihan</h2>
            {data.tagihan.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-zinc-500 font-medium">Belum ada tagihan</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-zinc-950/60 text-slate-600 dark:text-zinc-400 font-semibold border-b border-slate-200 dark:border-zinc-800 text-xs uppercase tracking-wider">
                      <th className="text-left px-3 py-2 font-semibold">Periode</th>
                      <th className="text-right px-3 py-2 font-semibold">Jumlah</th>
                      <th className="text-left px-3 py-2 font-semibold">Jatuh Tempo</th>
                      <th className="text-center px-3 py-2 font-semibold">Status</th>
                      <th className="text-center px-3 py-2 font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.tagihan.map((t) => (
                      <tr key={t.id} className="border-b border-slate-100 dark:border-zinc-800 hover:bg-slate-50/50 dark:hover:bg-zinc-800/40">
                        <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-zinc-100">
                          {bulanList[t.bulan - 1]} {t.tahun}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{formatRupiah(t.jumlah)}</td>
                        <td className="px-3 py-2.5 text-slate-500 dark:text-zinc-400 text-xs">{formatDate(t.jatuhTempo)}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            t.status === "lunas" ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" :
                            t.status === "tunggakan" ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800" :
                            "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                          }`}>
                            {t.status === "belum_bayar" ? "Belum Bayar" : t.status === "lunas" ? "Lunas" : "Tunggakan"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setEditTagihanModal(t);
                              setStatusBaru(t.status);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 transition active:scale-95 shadow-sm"
                            title="Kelola status tagihan periode ini"
                          >
                            <span>⚙️</span>
                            <span>Ubah Status</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pembayaran */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-sm p-5">
            <h2 className="font-bold text-slate-900 dark:text-zinc-100 text-base mb-4">Riwayat Pembayaran</h2>
            {data.pembayaran.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-zinc-500 font-medium">Belum ada pembayaran</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-zinc-950/60 text-slate-600 dark:text-zinc-400 font-semibold border-b border-slate-200 dark:border-zinc-800 text-xs uppercase tracking-wider">
                      <th className="text-left px-3 py-2 font-semibold">Tanggal</th>
                      <th className="text-right px-3 py-2 font-semibold">Jumlah</th>
                      <th className="text-left px-3 py-2 font-semibold">Metode</th>
                      <th className="text-center px-3 py-2 font-semibold">Status</th>
                      <th className="text-center px-3 py-2 font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.pembayaran.map((p) => (
                      <tr key={p.id} className="border-b border-slate-100 dark:border-zinc-800 hover:bg-slate-50/50 dark:hover:bg-zinc-800/40">
                        <td className="px-3 py-2.5 text-slate-500 dark:text-zinc-400 text-xs">{formatDate(p.createdAt)}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">{formatRupiah(p.jumlah)}</td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-zinc-300 capitalize">
                          {p.metode === "duitku" ? "Payment Gateway" : p.metode.charAt(0).toUpperCase() + p.metode.slice(1)}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            p.status === "terverifikasi" ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" :
                            p.status === "pending" ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800" :
                            "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                          }`}>
                            {p.status === "terverifikasi" ? "Terverifikasi" : p.status === "pending" ? "Pending" : "Ditolak"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <div className="flex items-center justify-center gap-2 flex-wrap">
                            {p.status === "terverifikasi" && (
                              <Link
                                href={`/kwitansi/${p.id}`}
                                target="_blank"
                                className="text-xs text-emerald-700 dark:text-emerald-400 underline hover:text-emerald-700 font-semibold"
                              >
                                Kwitansi
                              </Link>
                            )}
                            {p.buktiBayar && (
                              <button
                                type="button"
                                onClick={() =>
                                   openBuktiModal({
                                     url: p.buktiBayar!,
                                     nama: data.nama,
                                     kode: data.kodePelanggan,
                                     metode: p.metode,
                                     nominal: p.jumlah,
                                   })
                                 }
                                className="inline-flex items-center gap-0.5 text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-semibold underline px-1.5 py-0.5 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition"
                                title="Lihat foto bukti transfer / fisik"
                              >
                                📷 Foto
                              </button>
                            )}
                            {!p.buktiBayar && p.status !== "terverifikasi" && (
                              <span className="text-xs text-slate-300 dark:text-zinc-600">—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pengangkutan */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-sm p-5">
            <h2 className="font-bold text-slate-900 dark:text-zinc-100 text-base mb-4">Riwayat Pengangkutan</h2>
            {data.pengangkutan.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-zinc-500 font-medium">Belum ada pengangkutan</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-zinc-950/60 text-slate-600 dark:text-zinc-400 font-semibold border-b border-slate-200 dark:border-zinc-800 text-xs uppercase tracking-wider">
                      <th className="text-left px-3 py-2 font-semibold">Tanggal</th>
                      <th className="text-left px-3 py-2 font-semibold">Petugas</th>
                      <th className="text-center px-3 py-2 font-semibold">Status</th>
                      <th className="text-left px-3 py-2 font-semibold">Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.pengangkutan.map((p) => (
                      <tr key={p.id} className="border-b border-slate-100 dark:border-zinc-800 hover:bg-slate-50/50 dark:hover:bg-zinc-800/40">
                        <td className="px-3 py-2.5 text-slate-500 dark:text-zinc-400 text-xs">{formatDate(p.tanggal)}</td>
                        <td className="px-3 py-2.5 text-slate-900 dark:text-zinc-100 font-medium">{p.petugas?.nama || "—"}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            p.status === "diambil" ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" :
                            p.status === "terjadwal" ? "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800" :
                            "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                          }`}>
                            {p.status === "diambil" ? "Diambil" : p.status === "terjadwal" ? "Terjadwal" : p.status === "kosong" ? "Kosong" : "Tidak Diangkut"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-500 dark:text-zinc-400 text-xs">{p.catatan || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Komplain */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-sm p-5">
            <h2 className="font-bold text-slate-900 dark:text-zinc-100 text-base mb-4">Komplain</h2>
            {data.komplain.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-zinc-500 font-medium">Belum ada komplain</p>
            ) : (
              <div className="space-y-2.5">
                {data.komplain.map((k) => (
                  <div key={k.id} className="bg-slate-50 dark:bg-zinc-800/50 rounded-xl border border-slate-200/60 dark:border-zinc-800 p-3.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs text-slate-400 dark:text-zinc-500 font-medium">{formatDate(k.createdAt)}</span>
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        k.status === "baru" ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800" :
                        k.status === "proses" || k.status === "diproses" ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800" :
                        "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                      }`}>
                        {k.status.charAt(0).toUpperCase() + k.status.slice(1)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-zinc-300 font-normal">{k.deskripsi}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal Approval & Zona Pickup */}
      <ModalApprovalPelanggan
        pelanggan={data}
        isOpen={showApprovalModal}
        onClose={() => setShowApprovalModal(false)}
        onSuccess={() => {
          setShowApprovalModal(false);
          // Refetch data
          fetch(`/api/pelanggan/${data.id}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((updated) => {
              if (updated) setData(updated);
            });
        }}
        showToast={showToast}
      />

      {/* Modal Ubah Status Layanan Pelanggan */}
      <ModalStatusPelanggan
        pelanggan={data}
        isOpen={showStatusModal}
        onClose={() => setShowStatusModal(false)}
        onSuccess={() => {
          setShowStatusModal(false);
          // Refetch data
          fetch(`/api/pelanggan/${data.id}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((updated) => {
              if (updated) setData(updated);
            });
        }}
        showToast={showToast}
      />
      {/* Modal Kelola Status Tagihan (Disimpan Khusus di View Pelanggan) */}
      {editTagihanModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150 overflow-y-auto"
          onClick={() => !isUpdatingTagihan && setEditTagihanModal(null)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50 shrink-0">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-zinc-100 text-base">
                  Kelola Status Tagihan
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Periode {bulanList[editTagihanModal.bulan - 1]} {editTagihanModal.tahun} • {data.nama}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTagihanModal(null)}
                disabled={isUpdatingTagihan}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 flex-1 overflow-y-auto min-h-0">
              <div className="bg-slate-50 dark:bg-zinc-950/60 p-3.5 rounded-xl border border-slate-200/80 dark:border-zinc-800 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-zinc-400">Nominal Tagihan:</span>
                  <span className="font-bold tabular-nums text-slate-800 dark:text-zinc-200">{formatRupiah(editTagihanModal.jumlah)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-zinc-400">Status Saat Ini:</span>
                  <span className={`font-semibold capitalize px-2 py-0.5 rounded-md text-[11px] ${
                    editTagihanModal.status === "lunas" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" :
                    editTagihanModal.status === "tunggakan" ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300" :
                    "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  }`}>
                    {editTagihanModal.status === "belum_bayar" ? "Belum Bayar" : editTagihanModal.status === "lunas" ? "Lunas" : "Tunggakan"}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-2">
                  Pilih Status Baru:
                </label>
                <div className="space-y-2">
                  {[
                    { value: "belum_bayar", label: "Belum Bayar", desc: "Tagihan belum dibayar pelanggan" },
                    { value: "tunggakan", label: "Tunggakan", desc: "Status tagihan tertunggak" },
                    { value: "lunas", label: "Lunas", desc: "Tagihan sudah lunas dibayar" },
                  ].map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                        statusBaru === opt.value
                          ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200"
                          : "border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/40 text-slate-700 dark:text-zinc-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name="statusBaru"
                        value={opt.value}
                        checked={statusBaru === opt.value}
                        onChange={(e) => setStatusBaru(e.target.value)}
                        className="mt-0.5 text-emerald-700 focus:ring-emerald-500"
                      />
                      <div className="text-xs">
                        <p className="font-bold">{opt.label}</p>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">{opt.desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {editTagihanModal.status === "lunas" && statusBaru !== "lunas" && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl text-amber-800 dark:text-amber-200 text-xs">
                  <p className="font-semibold flex items-center gap-1.5 mb-1">
                    <span>⚠️</span> Perhatian:
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Mengubah status dari <strong>Lunas</strong> ke <strong>Belum Bayar / Tunggakan</strong> akan membatalkan pelunasan dan menghapus pencatatan transaksi kas pembayaran tunai terkait agar pembukuan tetap sinkron dan tidak ada selisih.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50 shrink-0">
              <button
                type="button"
                onClick={() => setEditTagihanModal(null)}
                disabled={isUpdatingTagihan}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 transition disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleUpdateStatusTagihan}
                disabled={isUpdatingTagihan || statusBaru === editTagihanModal.status}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-700 hover:bg-emerald-700 text-white transition shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUpdatingTagihan ? "Menyimpan…" : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Lightbox Foto Bukti Pembayaran */}
      {previewBuktiModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150 overflow-y-auto"
          onClick={() => setPreviewBuktiModal(null)}
        >
          <div
            className="relative bg-white dark:bg-zinc-900 rounded-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50 shrink-0">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">
                  Foto Bukti Pembayaran
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  {previewBuktiModal.nama} {previewBuktiModal.kode ? `(${previewBuktiModal.kode})` : ""} •{" "}
                  {previewBuktiModal.nominal ? formatRupiah(previewBuktiModal.nominal) : ""} •{" "}
                  <span className="capitalize">{previewBuktiModal.metode || "Pembayaran"}</span>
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
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 flex items-center justify-center bg-slate-950 overflow-auto flex-1 max-h-[70vh]">
              {previewBuktiImgError ? (
                <div className="text-center py-8 px-4 text-slate-400">
                  <AlertTriangle className="w-8 h-8 mx-auto text-amber-500 mb-2" />
                  <p className="text-xs font-semibold">Foto bukti tidak dapat dimuat atau telah dihapus.</p>
                  <a
                    href={previewBuktiModal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block mt-2 text-xs text-indigo-400 underline font-medium"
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
      )}
    </div>
  );
}
