"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { kompresGambar } from "@/lib/foto";
import { toast } from "@/components/Toast";
import { getBrandConfig } from "@/lib/brand";
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ImagePlus,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Truck,
  XCircle,
} from "lucide-react";

const JENIS: { value: string; label: string; hint: string }[] = [
  {
    value: "tidak_diangkut",
    label: "Belum Diangkut",
    hint: "Melewati jadwal angkut rutin",
  },
  {
    value: "sampah_menumpuk",
    label: "Sampah Menumpuk",
    hint: "Volume berlebih / butuh susulan",
  },
  {
    value: "lainnya",
    label: "Kendala Lainnya",
    hint: "Masukan atau keluhan layanan",
  },
];

const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024;
const MIN_DESC_LENGTH = 10;
const MAX_DESC_LENGTH = 1000;

type TiketItem = {
  id: number;
  jenis: string;
  deskripsi: string;
  status: string;
  tanggapan?: string | null;
  createdAt: string;
};

type SuccessTicketState = {
  id: number;
  nama: string;
  petugas?: string | null;
  notifPetugas?: boolean;
  notifWarga?: boolean;
};

export default function PengaduanForm({
  brandName,
}: {
  brandName?: string;
}) {
  brandName = brandName ?? getBrandConfig().name;
  const [tab, setTab] = useState<"lapor" | "status">("lapor");
  const [kodePelanggan, setKodePelanggan] = useState("");
  const [jenis, setJenis] = useState("tidak_diangkut");
  const [deskripsi, setDeskripsi] = useState("");
  const [noWa, setNoWa] = useState("");
  const [foto, setFoto] = useState("");
  const [status, setStatus] = useState<"idle" | "kirim" | "ok" | "gagal">("idle");
  const [pesan, setPesan] = useState("");
  const [duplicateTicket, setDuplicateTicket] = useState<{ id: number; status: string } | null>(null);
  const [successTicket, setSuccessTicket] = useState<SuccessTicketState | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // State Cek Status
  const [searchQuery, setSearchQuery] = useState("");
  const [searchingStatus, setSearchingStatus] = useState(false);
  const [daftarTiket, setDaftarTiket] = useState<TiketItem[] | null>(null);
  const [pelangganInfo, setPelangganInfo] = useState<{ nama: string; kode: string } | null>(null);

  const kameraInputRef = useRef<HTMLInputElement>(null);
  const galeriInputRef = useRef<HTMLInputElement>(null);

  const fetchTicketStatus = useCallback(async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;
    setSearchingStatus(true);
    setDaftarTiket(null);
    setPelangganInfo(null);

    try {
      const res = await fetch(`/api/publik/pengaduan?telp=${encodeURIComponent(trimmed)}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.komplain) {
        setDaftarTiket(data.komplain);
        setPelangganInfo({ nama: data.nama, kode: data.kodePelanggan });
      } else {
        toast(data.error || "Data pengaduan tidak ditemukan", "error");
      }
    } catch {
      toast("Gagal memuat status pengaduan", "error");
    } finally {
      setSearchingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const k = sp.get("kode") || sp.get("noWa") || sp.get("telp");
      const tiket = sp.get("tiket");
      if (k) {
        setKodePelanggan(k);
        setSearchQuery(k);
      }
      if (tiket) {
        setTab("status");
        setSearchQuery(tiket);
        void fetchTicketStatus(tiket);
      }
    }
  }, [fetchTicketStatus]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_RAW_FILE_BYTES) {
      toast("Ukuran foto maksimal 10 MB sebelum dikompresi.", "error");
      if (kameraInputRef.current) kameraInputRef.current.value = "";
      if (galeriInputRef.current) galeriInputRef.current.value = "";
      return;
    }

    setCompressing(true);
    try {
      const base64 = await kompresGambar(file);
      setFoto(base64);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Format gambar tidak didukung";
      toast(`Gagal memproses gambar: ${msg}`, "error");
    } finally {
      setCompressing(false);
      if (kameraInputRef.current) kameraInputRef.current.value = "";
      if (galeriInputRef.current) galeriInputRef.current.value = "";
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (compressing) {
      toast("Mohon tunggu, foto sedang dikompresi...", "warning");
      return;
    }
    const cleanDesc = deskripsi.trim();
    if (cleanDesc.length < MIN_DESC_LENGTH) {
      setStatus("gagal");
      setPesan(`Detail pengaduan minimal ${MIN_DESC_LENGTH} karakter.`);
      return;
    }

    setStatus("kirim");
    setPesan("");
    setDuplicateTicket(null);
    setSuccessTicket(null);

    try {
      const res = await fetch("/api/publik/pengaduan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kodePelanggan,
          jenis,
          deskripsi: cleanDesc,
          noWa: noWa.trim() || undefined,
          foto,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.ok) {
        setStatus("ok");
        setSuccessTicket({
          id: data.id,
          nama: data.namaPelanggan,
          petugas: data.assignedPetugas,
          notifPetugas: Boolean(data.notifPetugas),
          notifWarga: Boolean(data.notifWarga),
        });
        setPesan(
          `Laporan Anda telah diterbitkan dengan ID Tiket #KMP-${data.id}.`
        );
        setDeskripsi("");
        setFoto("");
        setNoWa("");
      } else if (res.status === 409 || data.isDuplicate) {
        setStatus("gagal");
        setPesan(data.error || "Pengaduan aktif telah tercatat dalam sistem.");
        if (data.activeTicket) {
          setDuplicateTicket({ id: data.activeTicket.id, status: data.activeTicket.status });
        }
      } else {
        setStatus("gagal");
        setPesan(data.error ?? "Gagal mengirimkan pengaduan. Silakan periksa kembali data Anda.");
      }
    } catch {
      setStatus("gagal");
      setPesan("Koneksi bermasalah. Mohon coba beberapa saat lagi.");
    }
  }

  async function handleCekStatus(e: React.FormEvent) {
    e.preventDefault();
    await fetchTicketStatus(searchQuery);
  }

  function openAndTrackTicket(ticketIdOrQuery: string) {
    setTab("status");
    setSearchQuery(ticketIdOrQuery);
    void fetchTicketStatus(ticketIdOrQuery);
  }

  async function copyTicketCode(ticketId: number) {
    const code = `#KMP-${ticketId}`;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(ticketId);
      toast(`Nomor tiket ${code} disalin.`, "success");
      setTimeout(() => setCopiedId((prev) => (prev === ticketId ? null : prev)), 2000);
    } catch {
      toast(`Nomor tiket Anda: ${code}`, "info");
    }
  }

  const descTrimLength = deskripsi.trim().length;
  const descValid = descTrimLength >= MIN_DESC_LENGTH;

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-slate-200/80 dark:border-zinc-800 p-4 sm:p-8 shadow-sm space-y-5 sm:space-y-6 min-w-0 overflow-hidden">
      {/* Tab Switcher */}
      <div
        role="tablist"
        aria-label="Mode pengaduan warga"
        className="grid grid-cols-2 gap-1.5 sm:gap-2 p-1 bg-slate-100 dark:bg-zinc-800/80 rounded-2xl border border-slate-200/80 dark:border-zinc-700/70"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "lapor"}
          onClick={() => setTab("lapor")}
          className={`min-w-0 py-2.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 sm:gap-2 text-center leading-tight ${
            tab === "lapor"
              ? "bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-50 shadow-sm border border-slate-200/60 dark:border-zinc-700"
              : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
          }`}
        >
          <Send size={14} className="shrink-0" aria-hidden="true" />
          <span>Buat Laporan Baru</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "status"}
          onClick={() => {
            setTab("status");
            if (kodePelanggan && !searchQuery) setSearchQuery(kodePelanggan);
          }}
          className={`min-w-0 py-2.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 sm:gap-2 text-center leading-tight ${
            tab === "status"
              ? "bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-50 shadow-sm border border-slate-200/60 dark:border-zinc-700"
              : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
          }`}
        >
          <Clock size={14} className="shrink-0" aria-hidden="true" />
          <span>Cek Status Laporan</span>
        </button>
      </div>

      {tab === "lapor" ? (
        <form onSubmit={submit} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-zinc-800 pb-4">
            <div>
              <h2 className="font-extrabold text-base text-slate-900 dark:text-zinc-100">
                Formulir Laporan Kendala
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Auto-disposisi langsung ke WhatsApp driver armada rute Anda
              </p>
            </div>
            <span className="font-bold text-[11px] tracking-wide bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-900 px-2.5 py-1 rounded-full flex items-center gap-1">
              <Sparkles size={12} className="text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <span>RESPON CEPAT • {brandName.toUpperCase()}</span>
            </span>
          </div>

          {/* Alert Sukses */}
          {status === "ok" && successTicket && (
            <div
              role="status"
              aria-live="polite"
              className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-100 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 font-bold text-sm text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 size={18} className="text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Laporan Berhasil Diterbitkan (#KMP-{successTicket.id})</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyTicketCode(successTicket.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-zinc-900/90 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 hover:bg-white transition-colors"
                >
                  {copiedId === successTicket.id ? (
                    <>
                      <Check size={12} aria-hidden="true" /> Disalin
                    </>
                  ) : (
                    <>
                      <Copy size={12} aria-hidden="true" /> Salin Tiket
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs text-emerald-800/90 dark:text-emerald-200/90 leading-relaxed">
                Halo <strong>{successTicket.nama}</strong>, laporan Anda telah diterima.
                {successTicket.petugas ? (
                  <>
                    {" "}Telah didisposisikan ke petugas <strong>{successTicket.petugas}</strong>{" "}
                    {successTicket.notifPetugas
                      ? "(notifikasi WhatsApp & titik GPS sudah dikirim ke petugas)."
                      : "(tercatat di sistem operasional petugas)."}
                  </>
                ) : (
                  <> Tim armada operasional segera menindaklanjuti ke lokasi Anda.</>
                )}
                {successTicket.notifWarga && " Konfirmasi nomor tiket juga dikirim ke WhatsApp Anda."}
              </p>
              <button
                type="button"
                onClick={() => openAndTrackTicket(String(successTicket.id))}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-300 underline hover:opacity-80"
              >
                <span>Pantau Status Tiket #KMP-{successTicket.id}</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Alert Duplicate Warning */}
          {status === "gagal" && duplicateTicket && (
            <div
              role="alert"
              className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-100 space-y-2.5"
            >
              <div className="flex items-center gap-2 font-bold text-sm text-amber-800 dark:text-amber-300">
                <ShieldAlert size={18} className="text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
                <span>Laporan Masih Dalam Penanganan (#KMP-{duplicateTicket.id})</span>
              </div>
              <p className="text-xs text-amber-800/90 dark:text-amber-200/90 leading-relaxed">
                Anda sudah memiliki laporan pengaduan aktif (<strong>#KMP-{duplicateTicket.id}</strong>). Untuk mencegah laporan ganda, silakan pantau status tiket tersebut.
              </p>
              <button
                type="button"
                onClick={() => openAndTrackTicket(String(duplicateTicket.id))}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-300 underline hover:opacity-80"
              >
                <span>Lihat Perkembangan Tiket Ini</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
          )}

          {status === "gagal" && !duplicateTicket && pesan && (
            <div
              role="alert"
              className="p-4 rounded-2xl text-xs font-medium border bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 flex items-start gap-2"
            >
              <AlertCircle size={16} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{pesan}</span>
            </div>
          )}

          {/* Input Kode / WA */}
          <div className="space-y-1.5">
            <label
              className="block text-xs font-bold text-slate-700 dark:text-zinc-300"
              htmlFor="kode-pelanggan"
            >
              Nomor WhatsApp / ID Pelanggan <span className="text-rose-500">*</span>
            </label>
            <input
              id="kode-pelanggan"
              value={kodePelanggan}
              onChange={(e) => setKodePelanggan(e.target.value)}
              placeholder="Contoh: 0812xxxxxxxx atau UP-0012"
              className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl px-4 py-3 text-slate-900 dark:text-zinc-100 text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all placeholder:text-slate-400 dark:placeholder:text-zinc-500"
              required
              autoComplete="tel"
              inputMode="tel"
            />
          </div>

          {/* Kategori Masalah (1-Tap Pill Cards) */}
          <div className="space-y-2">
            <span className="block text-xs font-bold text-slate-700 dark:text-zinc-300">
              Kategori Masalah
            </span>
            <div role="radiogroup" aria-label="Kategori Masalah" className="grid sm:grid-cols-3 gap-2.5">
              {JENIS.map((j) => {
                const active = jenis === j.value;
                return (
                  <button
                    key={j.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setJenis(j.value)}
                    className={`text-left p-3 rounded-2xl border transition-all ${
                      active
                        ? "bg-rose-50 dark:bg-rose-950/50 border-rose-500 dark:border-rose-500 ring-1 ring-rose-500/30"
                        : "bg-slate-50 dark:bg-zinc-950 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
                    }`}
                  >
                    <p
                      className={`text-xs font-bold ${
                        active
                          ? "text-rose-900 dark:text-rose-200"
                          : "text-slate-800 dark:text-zinc-200"
                      }`}
                    >
                      {j.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                      {j.hint}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Detail Pengaduan */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                className="block text-xs font-bold text-slate-700 dark:text-zinc-300"
                htmlFor="deskripsi"
              >
                Detail Pengaduan <span className="text-rose-500">*</span>
              </label>
              <span
                className={`text-[11px] font-medium ${
                  descTrimLength === 0
                    ? "text-slate-400 dark:text-zinc-500"
                    : descValid
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {descTrimLength}/{MAX_DESC_LENGTH}
                {!descValid && descTrimLength > 0 ? ` (min. ${MIN_DESC_LENGTH})` : ""}
              </span>
            </div>
            <textarea
              id="deskripsi"
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              placeholder="Contoh: Sampah di depan rumah belum diangkut sejak jadwal kemarin pagi..."
              className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl px-4 py-3 text-slate-900 dark:text-zinc-100 text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all min-h-[110px] resize-y placeholder:text-slate-400 dark:placeholder:text-zinc-500"
              required
              minLength={MIN_DESC_LENGTH}
              maxLength={MAX_DESC_LENGTH}
            />
          </div>

          {/* Foto Bukti */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="galeri-upload"
                className="block text-xs font-bold text-slate-700 dark:text-zinc-300"
              >
                Foto Bukti Kendala (Opsional)
              </label>
              <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                Kompresi otomatis (JPG/PNG/WebP)
              </span>
            </div>

            {foto ? (
              <div className="relative inline-block rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-700 shadow-sm">
                <img
                  src={foto}
                  alt="Preview Foto Bukti Kendala"
                  className="h-36 sm:h-44 w-auto object-cover"
                />
                <button
                  type="button"
                  onClick={() => setFoto("")}
                  aria-label="Hapus Foto"
                  className="absolute top-2 right-2 bg-slate-900/75 hover:bg-rose-600 text-white rounded-full w-7 h-7 flex items-center justify-center shadow-md transition-colors"
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
                <div className="p-2 bg-slate-50 dark:bg-zinc-800 border-t border-slate-100 dark:border-zinc-700 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <Check size={13} aria-hidden="true" /> Foto siap dikirim
                  </span>
                  <button
                    type="button"
                    onClick={() => setFoto("")}
                    className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => kameraInputRef.current?.click()}
                    disabled={compressing}
                    className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-950 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-xs font-bold rounded-xl flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50 shadow-sm"
                  >
                    <Camera size={15} aria-hidden="true" />
                    <span>Ambil Foto Kamera</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => galeriInputRef.current?.click()}
                    disabled={compressing}
                    className="px-4 py-2.5 bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 text-xs font-bold rounded-xl flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50 shadow-sm"
                  >
                    <ImagePlus size={15} aria-hidden="true" />
                    <span>Pilih dari Galeri</span>
                  </button>
                </div>
                {compressing && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5 animate-pulse">
                    <span>Mengompres &amp; memproses foto...</span>
                  </p>
                )}
              </div>
            )}

            <input
              ref={kameraInputRef}
              id="kamera-upload"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={galeriInputRef}
              id="galeri-upload"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {/* Kontak Alternatif */}
          <div className="space-y-1.5">
            <label
              className="block text-xs font-bold text-slate-700 dark:text-zinc-300"
              htmlFor="no-wa"
            >
              Nomor WhatsApp Alternatif (Opsional)
            </label>
            <input
              id="no-wa"
              value={noWa}
              onChange={(e) => setNoWa(e.target.value)}
              placeholder="Kosongkan jika sama dengan nomor terdaftar"
              className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl px-4 py-3 text-slate-900 dark:text-zinc-100 text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all placeholder:text-slate-400 dark:placeholder:text-zinc-500"
              inputMode="tel"
              autoComplete="tel-national"
            />
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Jika diisi nomor berbeda, konfirmasi tiket WA dan info ke petugas ikut dikirim ke nomor ini.
            </p>
          </div>

          <button
            type="submit"
            disabled={status === "kirim" || compressing}
            className="w-full py-3.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-2xl text-xs sm:text-sm shadow-md active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {status === "kirim" ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Mengecek &amp; Mengirimkan Laporan...</span>
              </>
            ) : compressing ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Mengompres Foto...</span>
              </>
            ) : (
              <>
                <Send size={15} aria-hidden="true" />
                <span>Kirim Laporan Pengaduan</span>
              </>
            )}
          </button>
        </form>
      ) : (
        /* Tab Cek Status */
        <div className="space-y-5">
          <div className="border-b border-slate-100 dark:border-zinc-800 pb-4">
            <h2 className="font-extrabold text-base text-slate-900 dark:text-zinc-100">
              Lacak Status Pengaduan
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Masukkan No. WhatsApp terdaftar, ID Pelanggan, atau nomor tiket (contoh: #KMP-12)
            </p>
          </div>

          <form onSubmit={handleCekStatus} className="flex flex-col sm:flex-row gap-2.5 sm:gap-2">
            <input
              type="text"
              aria-label="Nomor WhatsApp, ID Pelanggan, atau Nomor Tiket Pengaduan"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="No. WA, ID Pelanggan, atau #KMP-12..."
              className="w-full min-w-0 sm:flex-1 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl px-4 py-3 text-slate-900 dark:text-zinc-100 text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all placeholder:text-slate-400 dark:placeholder:text-zinc-500"
              required
              autoComplete="tel"
            />
            <button
              type="submit"
              disabled={searchingStatus}
              className="w-full sm:w-auto px-4 sm:px-5 py-3 bg-zinc-900 dark:bg-emerald-600 hover:bg-zinc-800 dark:hover:bg-emerald-500 text-white font-bold rounded-xl text-xs sm:text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 shrink-0"
            >
              {searchingStatus ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Search size={16} aria-hidden="true" />
              )}
              <span>Lacak</span>
            </button>
          </form>

          {pelangganInfo && (
            <div className="p-3 bg-slate-50 dark:bg-zinc-800/70 rounded-xl border border-slate-200/80 dark:border-zinc-700 text-xs text-slate-700 dark:text-zinc-300 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
              <span className="min-w-0 break-words">
                Warga: <strong className="text-slate-900 dark:text-zinc-100">{pelangganInfo.nama}</strong> ({pelangganInfo.kode})
              </span>
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 shrink-0">
                {daftarTiket?.length || 0} riwayat tiket
              </span>
            </div>
          )}

          {daftarTiket && (
            <div className="space-y-3" aria-live="polite">
              {daftarTiket.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 dark:bg-zinc-800/50 rounded-2xl border border-slate-200/80 dark:border-zinc-800 space-y-2">
                  <CheckCircle2 size={28} className="mx-auto text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <p className="text-sm font-bold text-slate-800 dark:text-zinc-100">
                    Tidak Ada Laporan Aktif
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Semua layanan pengangkutan untuk rumah Anda berjalan lancar.
                  </p>
                </div>
              ) : (
                daftarTiket.map((t) => {
                  const isDone = t.status === "selesai";
                  const isProcess = t.status === "proses" || t.status === "diproses";
                  const isDitolak = t.status === "ditolak" || t.status === "batal";
                  return (
                    <div
                      key={t.id}
                      className="min-w-0 p-4 rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 hover:border-slate-300 dark:hover:border-zinc-700 transition-all space-y-2 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-zinc-100">
                          #KMP-{t.id}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full inline-flex items-center gap-1 shrink-0 whitespace-nowrap ${
                            isDone
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900"
                              : isProcess
                              ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900"
                              : isDitolak
                              ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900"
                              : "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-900"
                          }`}
                        >
                          {isDone ? (
                            <>
                              <CheckCircle2 size={11} aria-hidden="true" /> Selesai
                            </>
                          ) : isProcess ? (
                            <>
                              <Truck size={11} aria-hidden="true" /> Sedang Ditangani
                            </>
                          ) : isDitolak ? (
                            <>
                              <XCircle size={11} aria-hidden="true" /> Laporan Ditolak
                            </>
                          ) : (
                            <>
                              <Clock size={11} aria-hidden="true" /> Menunggu Armada
                            </>
                          )}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-zinc-300 font-medium break-words">
                        &ldquo;{t.deskripsi}&rdquo;
                      </p>
                      {t.tanggapan && (
                        <div className="p-2.5 bg-slate-50 dark:bg-zinc-900 rounded-xl border border-slate-100 dark:border-zinc-800 text-[11px] text-slate-600 dark:text-zinc-400 break-words">
                          <strong className="text-slate-700 dark:text-zinc-300">Catatan Petugas:</strong> {t.tanggapan}
                        </div>
                      )}
                      <p className="text-[10px] text-slate-400 dark:text-zinc-500">
                        Dilaporkan pada{" "}
                        {new Date(t.createdAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        WIB
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
