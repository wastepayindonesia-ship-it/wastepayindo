"use client";

import { useEffect, useState, use, useCallback } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { getBrandConfig } from "@/lib/brand";
import {
  Truck,
  CheckCircle2,
  Clock,
  MapPin,
  Calendar,
  AlertCircle,
  Phone,
  Copy,
  ExternalLink,
  ChevronLeft,
  Share2,
  User,
  ShieldCheck,
  PackageCheck,
  QrCode,
  Upload,
  Zap,
  Loader2,
  RefreshCw,
} from "lucide-react";

const STATUS_STEPS = [
  { key: "menunggu_konfirmasi", label: "Menunggu Konfirmasi", desc: "Pesanan diterima sistem" },
  { key: "dikonfirmasi", label: "Dikonfirmasi", desc: "Jadwal & rute disetujui tim armada" },
  { key: "ditugaskan", label: "Armada Ditugaskan", desc: "Supir & mobil pickup disiapkan" },
  { key: "otw", label: "Menuju Lokasi", desc: "Armada bergerak ke rumah Anda" },
  { key: "selesai", label: "Selesai Terangkut", desc: "Sampah telah diangkut & bersih" },
];

export default function PickupOrderDetailPage({
  params,
}: {
  params: Promise<{ noOrder: string }>;
}) {
  const resolvedParams = use(params);
  const noOrder = decodeURIComponent(resolvedParams.noOrder);

  const [order, setOrder] = useState<any>(null);
  const [paymentInfo, setPaymentInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  // Payment upload & Duitku instant QRIS states
  const [payMethod, setPayMethod] = useState<"qris" | "transfer">("qris");
  const [proofPreview, setProofPreview] = useState<string>("");
  const [uploadingProof, setUploadingProof] = useState(false);
  const [proofMsg, setProofMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [qrisImgBroken, setQrisImgBroken] = useState(false);
  const [duitkuLoading, setDuitkuLoading] = useState(false);
  const [duitkuChecking, setDuitkuChecking] = useState(false);
  const [duitkuError, setDuitkuError] = useState("");
  const [duitkuData, setDuitkuData] = useState<{
    orderId: string;
    paymentUrl?: string;
    qrDataUrl?: string;
    tagihanPokok: number;
    biayaAdmin: number;
    totalBayar: number;
  } | null>(null);

  const fetchOrder = useCallback(async (overrideDuitkuOrderId?: string) => {
    try {
      const qs =
        overrideDuitkuOrderId ||
        (typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("duitkuOrderId")
          : null);
      const url = `/api/pickup/order/${encodeURIComponent(noOrder)}${
        qs ? `?duitkuOrderId=${encodeURIComponent(qs)}` : ""
      }`;
      const res = await fetch(url);
      const json = await res.json();
      if (json.ok && json.data) {
        setOrder(json.data);
        if (json.paymentInfo) setPaymentInfo(json.paymentInfo);
        if (json.data.metodeBayar === "transfer") setPayMethod("transfer");
      } else {
        setError(json.error || "Pesanan tidak ditemukan");
      }
    } catch (err) {
      console.error("Fetch order error:", err);
      setError("Gagal memuat status pesanan");
    } finally {
      setLoading(false);
    }
  }, [noOrder]);

  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);

  const handleCreateInstantQris = async () => {
    setDuitkuLoading(true);
    setDuitkuError("");
    try {
      const res = await fetch(`/api/pickup/order/${encodeURIComponent(noOrder)}/duitku`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod: "SQ" }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setDuitkuError(json.error || "Gagal membuat QRIS otomatis.");
        return;
      }
      let qrDataUrl: string | undefined;
      if (json.qrString) {
        try {
          qrDataUrl = await QRCode.toDataURL(String(json.qrString), { width: 260, margin: 2 });
        } catch {}
      }
      setDuitkuData({
        orderId: json.orderId,
        paymentUrl: json.paymentUrl,
        qrDataUrl,
        tagihanPokok: json.tagihanPokok,
        biayaAdmin: json.biayaAdmin,
        totalBayar: json.totalBayar,
      });
    } catch {
      setDuitkuError("Koneksi gagal saat menghubungi gateway pembayaran.");
    } finally {
      setDuitkuLoading(false);
    }
  };

  const handleCheckDuitkuStatus = async () => {
    if (!duitkuData?.orderId) return;
    setDuitkuChecking(true);
    setDuitkuError("");
    try {
      await fetchOrder(duitkuData.orderId);
    } finally {
      setDuitkuChecking(false);
    }
  };

  const handleSelectProofFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setProofMsg({ type: "err", text: "Ukuran file bukti bayar maksimal 5MB." });
      return;
    }
    setProofMsg(null);
    const reader = new FileReader();
    reader.onload = () => setProofPreview(String(reader.result || ""));
    reader.onerror = () => setProofMsg({ type: "err", text: "Gagal membaca file gambar." });
    reader.readAsDataURL(file);
  };

  const handleSubmitProof = async () => {
    if (!order || !proofPreview) return;
    setUploadingProof(true);
    setProofMsg(null);
    try {
      const res = await fetch(`/api/pickup/order/${encodeURIComponent(order.noOrder)}/bayar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          metodeBayar: payMethod,
          buktiBayar: proofPreview,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok && json.data) {
        setOrder(json.data);
        setProofPreview("");
        setProofMsg({
          type: "ok",
          text: json.message || "Bukti pembayaran berhasil dikirim.",
        });
      } else {
        setProofMsg({ type: "err", text: json.error || "Gagal mengirim bukti pembayaran." });
      }
    } catch {
      setProofMsg({ type: "err", text: "Gagal terhubung ke server." });
    } finally {
      setUploadingProof(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <div className="py-20 text-center space-y-3">
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm text-slate-500 dark:text-zinc-400">Memuat status penjemputan...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="max-w-md mx-auto py-16 text-center">
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 shadow-sm">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-zinc-100 mb-1">
            Pesanan Tidak Ditemukan
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mb-6">
            Nomor order <strong>{noOrder}</strong> tidak terdaftar dalam sistem.
          </p>
          <Link
            href="/pickup"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-700 w-full"
          >
            <ChevronLeft className="w-4 h-4" />
            Kembali ke Form Pemesanan
          </Link>
        </div>
      </div>
    );
  }

  // Cari index status saat ini
  const currentStatusIndex = STATUS_STEPS.findIndex((s) => s.key === order.status);
  const isCanceled = order.status === "dibatalkan";

  return (
    <div className="max-w-3xl mx-auto w-full space-y-6">
      {/* Header Breadcrumb & Actions */}
        <div className="flex items-center justify-between gap-3 mb-6">
          <Link
            href="/pickup"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-emerald-600"
          >
            <ChevronLeft className="w-4 h-4" />
            Pesan Penjemputan Baru
          </Link>

          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-xs font-medium bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100"
          >
            <Copy className="w-3.5 h-3.5 text-slate-500" />
            {copied ? "Link Tersalin!" : "Salin Link Status"}
          </button>
        </div>

        {/* Card Utama Status */}
        <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 rounded-2xl p-5 sm:p-7 shadow-sm mb-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-5 border-b border-slate-100 dark:border-zinc-800">
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Nomor Pesanan Penjemputan
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-zinc-100">
                {order.noOrder}
              </h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Diajukan pada {new Date(order.createdAt).toLocaleDateString("id-ID", { dateStyle: "long" })}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  order.status === "selesai"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                    : isCanceled
                    ? "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"
                    : order.status === "otw"
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 animate-pulse"
                    : "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300"
                }`}
              >
                {STATUS_STEPS.find((s) => s.key === order.status)?.label || order.status}
              </span>
            </div>
          </div>

          {/* Stepper Progress */}
          {!isCanceled ? (
            <div className="py-6">
              <div className="relative">
                <div className="hidden sm:block absolute top-1/2 left-0 right-0 h-0.5 bg-slate-200 dark:bg-zinc-800 -translate-y-1/2 z-0" />
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 relative z-10">
                  {STATUS_STEPS.map((step, idx) => {
                    const isDone = currentStatusIndex >= idx;
                    const isCurrent = currentStatusIndex === idx;

                    return (
                      <div
                        key={step.key}
                        className="flex sm:flex-col items-center sm:text-center gap-3 sm:gap-2"
                      >
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-colors flex-shrink-0 ${
                            isDone
                              ? "bg-emerald-700 text-white ring-4 ring-emerald-100 dark:ring-emerald-950/60"
                              : "bg-slate-100 dark:bg-zinc-800 text-slate-400 border border-slate-300 dark:border-zinc-700"
                          }`}
                        >
                          {isDone ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                        </div>
                        <div>
                          <div
                            className={`text-xs font-bold ${
                              isCurrent
                                ? "text-emerald-700 dark:text-emerald-400"
                                : isDone
                                ? "text-slate-800 dark:text-zinc-200"
                                : "text-slate-400"
                            }`}
                          >
                            {step.label}
                          </div>
                          <div className="text-[10px] text-slate-400 hidden sm:block">
                            {step.desc}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center text-rose-500 font-semibold text-sm">
              Pesanan ini telah dibatalkan.
            </div>
          )}

          {/* Info Petugas & Armada (Jika sudah ditugaskan) */}
          {order.petugas && (
            <div className="mt-4 p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-sm">
                  {order.petugas.nama.charAt(0)}
                </div>
                <div>
                  <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    Petugas / Supir yang Bertugas:
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                    {order.petugas.nama}
                  </div>
                  {order.kendaraan && (
                    <div className="text-xs text-slate-500 dark:text-zinc-400">
                      Armada: <strong>{order.kendaraan.nama}</strong> ({order.kendaraan.platNomor || "Plat Dinas"})
                    </div>
                  )}
                </div>
              </div>

              {order.petugas.noTelepon && (
                <a
                  href={`https://wa.me/${order.petugas.noTelepon.replace(/^0/, "62")}?text=Halo%20pak%20${encodeURIComponent(order.petugas.nama)},%20saya%20pemesan%20pickup%20nomor%20${encodeURIComponent(order.noOrder)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-emerald-700"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Hubungi Supir
                </a>
              )}
            </div>
          )}
        </div>

        {/* Rincian Pesanan & Sampah */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {/* Detail Muatan */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="font-bold text-sm text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <Truck className="w-4 h-4 text-emerald-700" />
              Rincian Muatan Sampah
            </h3>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                <span className="text-slate-500 dark:text-zinc-400">Kategori:</span>
                <span className="font-semibold text-slate-800 dark:text-zinc-200">
                  {order.kategoriPickup?.nama || "-"}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                <span className="text-slate-500 dark:text-zinc-400">Estimasi Muatan:</span>
                <span className="font-semibold text-slate-800 dark:text-zinc-200">
                  {order.estimasiMuatan}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                <span className="text-slate-500 dark:text-zinc-400">Jadwal Jemput:</span>
                <span className="font-semibold text-slate-800 dark:text-zinc-200">
                  {new Date(order.tanggalJemput).toLocaleDateString("id-ID", { dateStyle: "full" })} (Shift {order.waktuJemput})
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                <span className="text-slate-500 dark:text-zinc-400">Metode Bayar:</span>
                <span className="font-semibold uppercase text-slate-800 dark:text-zinc-200">
                  {order.metodeBayar === "cod" ? "Bayar di Tempat (COD)" : "Transfer / Online"}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                <span className="text-slate-500 dark:text-zinc-400">Total Biaya:</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400 text-sm">
                  Rp {(order.biayaFinal ?? order.estimasiBiaya).toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500 dark:text-zinc-400">Status Pembayaran:</span>
                <span
                  className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                    order.statusBayar === "lunas"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : order.buktiBayar
                      ? "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  }`}
                >
                  {order.statusBayar === "lunas"
                    ? "LUNAS"
                    : order.buktiBayar
                    ? "Menunggu Verifikasi Kasir"
                    : "Belum Bayar"}
                </span>
              </div>
            </div>

            {order.fotoSampah && (
              <div className="pt-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-zinc-400 block mb-1">
                  Foto Sampah Sebelum Diangkut:
                </span>
                <img
                  src={order.fotoSampah}
                  alt="Foto Sampah"
                  className="w-full h-36 object-cover rounded-xl border border-slate-200 dark:border-zinc-700"
                />
              </div>
            )}

            {order.fotoSelesai && (
              <div className="pt-2">
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 block mb-1">
                  Foto Bukti Muatan Selesai Diangkut:
                </span>
                <img
                  src={order.fotoSelesai}
                  alt="Foto Selesai"
                  className="w-full h-36 object-cover rounded-xl border border-emerald-300 dark:border-emerald-700"
                />
              </div>
            )}
          </div>

          {/* Detail Lokasi & Pemesan */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="font-bold text-sm text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-700" />
              Lokasi & Kontak Pemesan
            </h3>

            <div className="space-y-2 text-xs">
              <div>
                <span className="text-slate-500 dark:text-zinc-400 block mb-0.5">Pemesan:</span>
                <span className="font-semibold text-slate-900 dark:text-zinc-100">
                  {order.namaPemesan} ({order.noTelepon})
                </span>
              </div>

              <div>
                <span className="text-slate-500 dark:text-zinc-400 block mb-0.5">Alamat Jemput:</span>
                <p className="font-medium text-slate-800 dark:text-zinc-200 leading-relaxed">
                  {order.alamat}
                </p>
                {order.kelurahan && (
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                    Kel. {order.kelurahan}{order.kecamatan ? `, Kec. ${order.kecamatan}` : ""}
                  </p>
                )}
                {order.patokan && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                    Patokan: {order.patokan}
                  </p>
                )}
              </div>

              {order.latitude && order.longitude && (
                <div className="pt-2">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${order.latitude},${order.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 text-slate-700 dark:text-zinc-300 font-semibold text-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka Rute di Google Maps
                  </a>
                </div>
              )}
            </div>

            {/* Bantuan CS */}
            <div className="mt-4 p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700/80">
              <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200 mb-1">
                Perlu Bantuan atau Penjadwalan Ulang?
              </p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mb-2">
                Tim operasional kami siap membantu koordinasi armada Anda melalui WhatsApp resmi.
              </p>
              <a
                href={`https://wa.me/${(paymentInfo?.whatsappKontak || getBrandConfig().whatsapp).replace(/[^\d]/g, "").replace(/^0/, "62")}?text=Halo%20Admin,%20saya%20ingin%20menanyakan%20status%20order%20pickup%20nomor%20${encodeURIComponent(order.noOrder)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
              >
                <Phone className="w-3.5 h-3.5" />
                Hubungi Admin {paymentInfo?.namaMitra || getBrandConfig().name}
              </a>
            </div>
          </div>
        </div>

        {/* Pembayaran Online (QRIS / Transfer Bank & Upload Bukti Bayar) */}
        {!isCanceled && order.statusBayar !== "lunas" && (
          <div className="bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-zinc-100">
                    Pembayaran QRIS / Transfer Bank
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Bayar di awal atau konfirmasi bukti transfer untuk mempercepat verifikasi kasir.
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] text-slate-400 block">Tagihan</span>
                <span className="font-black text-emerald-700 dark:text-emerald-400 text-sm">
                  Rp {(order.biayaFinal ?? order.estimasiBiaya).toLocaleString("id-ID")}
                </span>
              </div>
            </div>

            {paymentInfo?.duitkuAktif && (
              <div className="p-4 rounded-xl bg-gradient-to-br from-slate-950 via-zinc-900 to-slate-900 text-white border border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-[#ff5b1f]/20 text-[#ff5b1f]">
                      <Zap className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-white">
                        Bayar Instan QRIS Otomatis
                      </p>
                      <p className="text-[11px] text-zinc-300">
                        Terverifikasi detik itu juga tanpa perlu kirim bukti transfer.
                        {Number(paymentInfo?.qrisAdminFee || 0) > 0
                          ? ` Biaya QRIS: Rp ${Number(paymentInfo.qrisAdminFee).toLocaleString("id-ID")}.`
                          : " Bebas biaya admin QRIS."}
                      </p>
                    </div>
                  </div>

                  {!duitkuData && (
                    <button
                      type="button"
                      disabled={duitkuLoading}
                      onClick={handleCreateInstantQris}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#ff5b1f] hover:bg-[#e54e17] text-white font-bold text-xs shadow-sm disabled:opacity-60 transition-all"
                    >
                      {duitkuLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <QrCode className="w-3.5 h-3.5" />
                      )}
                      {duitkuLoading ? "Membuat QRIS..." : "Buat Kode QRIS Instan"}
                    </button>
                  )}
                </div>

                {duitkuError && (
                  <p className="text-[11px] text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-lg px-3 py-2">
                    {duitkuError}
                  </p>
                )}

                {duitkuData && (
                  <div className="pt-2 border-t border-zinc-800 flex flex-col sm:flex-row items-center gap-4">
                    {duitkuData.qrDataUrl && (
                      <img
                        src={duitkuData.qrDataUrl}
                        alt="QRIS Instan Duitku"
                        className="w-40 h-40 rounded-xl bg-white p-2 object-contain shrink-0"
                      />
                    )}
                    <div className="flex-1 space-y-2 text-xs text-zinc-200 w-full">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Nominal Pickup</span>
                        <span>Rp {duitkuData.tagihanPokok.toLocaleString("id-ID")}</span>
                      </div>
                      {duitkuData.biayaAdmin > 0 && (
                        <div className="flex justify-between">
                          <span className="text-zinc-400">Biaya Layanan QRIS</span>
                          <span>Rp {duitkuData.biayaAdmin.toLocaleString("id-ID")}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-bold text-sm text-white pt-1 border-t border-zinc-800">
                        <span>Total Bayar</span>
                        <span>Rp {duitkuData.totalBayar.toLocaleString("id-ID")}</span>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2">
                        {duitkuData.paymentUrl && (
                          <a
                            href={duitkuData.paymentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#ff5b1f] hover:bg-[#e54e17] text-white font-bold text-xs"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Buka Halaman Pembayaran
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={duitkuChecking}
                          onClick={handleCheckDuitkuStatus}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-xs border border-zinc-700"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${duitkuChecking ? "animate-spin" : ""}`} />
                          {duitkuChecking ? "Mengecek..." : "Cek Status Lunas"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {order.buktiBayar && (
              <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 space-y-2">
                <p className="text-xs font-bold text-sky-900 dark:text-sky-200">
                  Bukti Pembayaran Telah Diterima Sistem — Menunggu Verifikasi Kasir
                </p>
                <img
                  src={order.buktiBayar}
                  alt="Bukti Pembayaran"
                  className="max-h-44 rounded-lg border border-sky-200 dark:border-sky-800 object-contain bg-white"
                />
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              {/* Info QRIS / Rekening */}
              <div className="bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-800 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPayMethod("qris")}
                    className={`flex-1 py-2 rounded-lg font-bold border transition-all ${
                      payMethod === "qris"
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700"
                    }`}
                  >
                    QRIS
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayMethod("transfer")}
                    className={`flex-1 py-2 rounded-lg font-bold border transition-all ${
                      payMethod === "transfer"
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700"
                    }`}
                  >
                    Transfer Bank
                  </button>
                </div>

                {payMethod === "qris" && !qrisImgBroken ? (
                  <div className="text-center space-y-2">
                    <img
                      src={paymentInfo?.qrisImageUrl || "/qris.png"}
                      alt="QRIS Pembayaran"
                      onError={() => setQrisImgBroken(true)}
                      className="w-44 h-44 mx-auto object-contain rounded-xl border border-slate-200 bg-white p-2"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      Scan QRIS menggunakan m-Banking atau e-Wallet (BCA, Mandiri, BRI, DANA, GoPay, OVO), lalu unggah bukti bayar di samping.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5 text-slate-700 dark:text-zinc-300">
                    <p className="font-bold">Informasi Rekening Resmi {paymentInfo?.namaMitra || getBrandConfig().name}:</p>
                    {paymentInfo?.bankAccount ? (
                      <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 font-mono text-xs">
                        <div>{paymentInfo.bankName || "Bank"}</div>
                        <div className="font-black text-sm">{paymentInfo.bankAccount}</div>
                        {paymentInfo.bankHolder && <div>a.n. {paymentInfo.bankHolder}</div>}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        Silakan hubungi admin melalui tombol WhatsApp di atas untuk nomor rekening tujuan, atau bayar COD langsung ke driver saat penjemputan.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Upload Bukti Bayar */}
              <div className="space-y-3 text-xs">
                <label className="block font-bold text-slate-700 dark:text-zinc-300">
                  Unggah Foto / Screenshot Bukti Pembayaran
                </label>

                <label className="flex flex-col items-center justify-center border-2 border-dashed border-emerald-300 dark:border-emerald-800 rounded-xl p-4 cursor-pointer hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition-colors bg-slate-50/50 dark:bg-zinc-800/30 text-center">
                  {proofPreview ? (
                    <img
                      src={proofPreview}
                      alt="Preview Bukti Bayar"
                      className="max-h-36 rounded-lg object-contain mb-2"
                    />
                  ) : (
                    <Upload className="w-7 h-7 text-emerald-700 dark:text-emerald-400 mb-1.5" />
                  )}
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    {proofPreview ? "Ganti Gambar Bukti" : "Pilih Foto / Screenshot Struk"}
                  </span>
                  <span className="text-[10px] text-slate-400 mt-0.5">JPG / PNG / WebP, maks 5MB</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSelectProofFile}
                    className="hidden"
                  />
                </label>

                {proofMsg && (
                  <div
                    className={`p-2.5 rounded-lg text-[11px] font-semibold ${
                      proofMsg.type === "ok"
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : "bg-rose-50 text-rose-700 border border-rose-200"
                    }`}
                  >
                    {proofMsg.text}
                  </div>
                )}

                <button
                  type="button"
                  disabled={!proofPreview || uploadingProof}
                  onClick={handleSubmitProof}
                  className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs disabled:opacity-50 active:scale-95 transition-all"
                >
                  {uploadingProof ? "Mengirim Bukti..." : "Kirim Bukti Pembayaran"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
