"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import {
  User,
  Phone,
  Check,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Home,
  Camera,
  ImageIcon,
  Sparkles,
  ChevronDown,
  ArrowRight,
  Copy,
  RefreshCw,
  Trash2,
  ShieldCheck,
  CheckCheck,
  MessageCircle,
  Info,
  Users,
  Search,
  CheckSquare,
  Truck,
  CreditCard,
} from "lucide-react";
import { kompresGambar, ekstrakGpsFoto } from "@/lib/foto";

const PetaLokasi = dynamic(() => import("@/components/PetaLokasi"), {
  ssr: false,
  loading: () => (
    <div className="h-64 sm:h-72 w-full rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 flex flex-col items-center justify-center gap-2">
      <RefreshCw className="w-5 h-5 text-emerald-700 dark:text-emerald-400 animate-spin" />
      <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Memuat peta satelit &amp; rute penjemputan…</p>
    </div>
  ),
});

type WilayahKec = { kecamatan: string; kelurahan: string[] };
type Paket = { id: number; nama: string; harga: number; deskripsi: string | null };
type KategoriTarif = { kategori: string; label: string; tarif: number; deskripsi: string | null };
type Zona = { id: number; nama: string; kelurahan?: { nama: string } };
type Petugas = { id: number; nama: string };
type Rute = { id: number; nama: string };
type Koordinator = {
  id: number;
  nama: string;
  namaGrupKolektif: string;
  kelurahan: string;
  rtRw: string;
};

export default function FormDaftar({
  initialReferal = "",
  isPetugas = false,
  brandName = "UPS HERU",
  city = "Kota Depok",
  whatsappDigits = "6281400782617",
}: {
  initialReferal?: string;
  isPetugas?: boolean;
  brandName?: string;
  city?: string;
  whatsappDigits?: string;
}) {
  // Mode Pendaftaran: "baru" vs "lama"
  const [modePendaftar, setModePendaftar] = useState<"baru" | "lama">("baru");

  // Skema Pembayaran & Koordinator
  const [skemaBayar, setSkemaBayar] = useState<"mandiri" | "kolektif_anggota">("mandiri");
  const [indukKolektifId, setIndukKolektifId] = useState("");

  // Form Fields
  const [nama, setNama] = useState("");
  const [noTelepon, setNoTelepon] = useState("");
  const [kategori, setKategori] = useState("");
  const [kecamatan, setKecamatan] = useState("");
  const [kelurahan, setKelurahan] = useState("");
  const [alamat, setAlamat] = useState("");
  const [rt, setRt] = useState("");
  const [rw, setRw] = useState("");
  const [patokanLokasi, setPatokanLokasi] = useState("");
  const [jenisLayanan, setJenisLayanan] = useState<"kategori" | "paket">("kategori");
  const [paketId, setPaketId] = useState("");
  const [zonaId, setZonaId] = useState("");
  const [petugasId, setPetugasId] = useState("");
  const [ruteId, setRuteId] = useState("");
  const [tanggalPenagihanCustom, setTanggalPenagihanCustom] = useState("");
  const [jadwalHari, setJadwalHari] = useState<string[]>([]);
  const [penanggungjawab] = useState("");
  const [referal, setReferal] = useState(initialReferal);
  const [website, setWebsite] = useState("");
  const [customTarif, setCustomTarif] = useState("");

  // Pelanggan Lama Lookup State
  const [lookupInput, setLookupInput] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [dataPelangganLama, setDataPelangganLama] = useState<{
    id: number;
    nama: string;
    kodePelanggan: string;
    noTelepon: string;
    fotoRumah?: string;
    latitude?: number | null;
    longitude?: number | null;
  } | null>(null);

  // WhatsApp verification state
  const [cekWaLoading, setCekWaLoading] = useState(false);
  const [cekWaPesan, setCekWaPesan] = useState<{
    text: string;
    terdaftar: boolean;
    waAktif?: boolean;
    formatValid?: boolean;
  } | null>(null);

  // GPS & Media state
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsData, setGpsData] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [koordinatSumber, setKoordinatSumber] = useState<"gps_perangkat" | "manual" | "exif_foto" | "">("");
  const [gpsDenied, setGpsDenied] = useState(false);
  const [fotoRumah, setFotoRumah] = useState("");
  const [fotoLoading, setFotoLoading] = useState(false);
  const [exifNotif, setExifNotif] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Reverse Geocoding suggestion
  const [geocodeSuggestion, setGeocodeSuggestion] = useState<string | null>(null);
  const [geocodeLoading, setGeocodeLoading] = useState(false);

  const kameraRef = useRef<HTMLInputElement>(null);
  const galeriRef = useRef<HTMLInputElement>(null);

  // Options fetched from API
  const [opsi, setOpsi] = useState<{
    wilayah: WilayahKec[];
    paket: Paket[];
    kategoriTarif: KategoriTarif[];
    zonas: Zona[];
    petugas: Petugas[];
    rute: Rute[];
    koordinator?: Koordinator[];
  } | null>(null);

  const [status, setStatus] = useState<"idle" | "kirim" | "ok" | "gagal">("idle");
  const [pesan, setPesan] = useState("");
  const [hasil, setHasil] = useState<{ kodePelanggan: string; namaPelanggan: string; isUpdate?: boolean } | null>(null);

  // Sync Referral from URL query param
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const qRef = sp.get("ref") || sp.get("referal");
    if (qRef && qRef.trim()) setReferal(qRef.trim());
    const qKategori = sp.get("kategori");
    if (qKategori) setKategori(qKategori.toUpperCase());
    const qKecamatan = sp.get("kecamatan");
    if (qKecamatan) setKecamatan(qKecamatan);
    const qKelurahan = sp.get("kelurahan");
    if (qKelurahan) setKelurahan(qKelurahan);
    const qLat = parseFloat(sp.get("lat") || "");
    const qLng = parseFloat(sp.get("lng") || "");
    if (Number.isFinite(qLat) && Number.isFinite(qLng)) {
      setGpsData({ lat: qLat, lng: qLng, acc: 10 });
      setKoordinatSumber("manual");
    }
  }, []);

  // Restore draft from sessionStorage on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = sessionStorage.getItem("upsheru_daftar_draft_v2");
      if (saved) {
        const d = JSON.parse(saved);
        // Default selalu 'baru' sesuai standar UX, tidak menimpa mode pendaftar dari sessionStorage
        if (d.nama) setNama(d.nama);
        if (d.noTelepon) setNoTelepon(d.noTelepon);
        if (d.kategori) setKategori(d.kategori);
        if (d.kecamatan) setKecamatan(d.kecamatan);
        if (d.kelurahan) setKelurahan(d.kelurahan);
        if (d.alamat) setAlamat(d.alamat);
        if (d.rt) setRt(d.rt);
        if (d.rw) setRw(d.rw);
        if (d.patokanLokasi) setPatokanLokasi(d.patokanLokasi);
        if (d.paketId) setPaketId(d.paketId);
        if (d.indukKolektifId) setIndukKolektifId(d.indukKolektifId);
        if (d.skemaBayar) setSkemaBayar(d.skemaBayar);
        if (d.gpsData) setGpsData(d.gpsData);
        if (d.koordinatSumber) setKoordinatSumber(d.koordinatSumber);
        if (d.fotoRumah) setFotoRumah(d.fotoRumah);
      }
    } catch {}
  }, []);

  // Save draft to sessionStorage
  useEffect(() => {
    if (typeof window === "undefined" || status === "ok") return;
    try {
      const draft = {
        modePendaftar,
        nama,
        noTelepon,
        kategori,
        kecamatan,
        kelurahan,
        alamat,
        rt,
        rw,
        patokanLokasi,
        paketId,
        indukKolektifId,
        skemaBayar,
        gpsData,
        koordinatSumber,
        fotoRumah: fotoRumah && fotoRumah.length < 500000 ? fotoRumah : "",
      };
      sessionStorage.setItem("upsheru_daftar_draft_v2", JSON.stringify(draft));
    } catch {}
  }, [modePendaftar, nama, noTelepon, kategori, kecamatan, kelurahan, alamat, rt, rw, patokanLokasi, paketId, indukKolektifId, skemaBayar, gpsData, koordinatSumber, fotoRumah, status]);

  // Load options from API
  useEffect(() => {
    fetch("/api/publik/daftar-options")
      .then((r) => r.json())
      .then((d) => {
        setOpsi(d);
        if (d.kategoriTarif && d.kategoriTarif.length > 0) {
          setKategori((prev) => prev || d.kategoriTarif[0].kategori);
        }
        if (d.wilayah && d.wilayah.length > 0) {
          const targetKel = kelurahan || (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("kelurahan") : "");
          if (targetKel) {
            const matchedKec = d.wilayah.find((w: WilayahKec) =>
              w.kelurahan.some((k: string) => k.toLowerCase() === targetKel.toLowerCase())
            );
            if (matchedKec) {
              setKecamatan((prev) => prev || matchedKec.kecamatan);
              setKelurahan(
                matchedKec.kelurahan.find((k: string) => k.toLowerCase() === targetKel.toLowerCase()) || targetKel
              );
            }
          }
        }
      })
      .catch(() => setOpsi({ wilayah: [], paket: [], kategoriTarif: [], zonas: [], petugas: [], rute: [], koordinator: [] }));
  }, [kelurahan]);

  const kelurahanList = opsi?.wilayah.find((w) => w.kecamatan === kecamatan)?.kelurahan ?? [];
  const tarifKategori = opsi?.kategoriTarif.find((k) => k.kategori === kategori);
  const koordinatorFiltered = (opsi?.koordinator ?? []).filter((k) => {
    if (!kelurahan) return true;
    return !k.kelurahan || k.kelurahan.toLowerCase() === kelurahan.toLowerCase();
  });

  // Debounced auto-check WhatsApp for Pelanggan Baru
  useEffect(() => {
    if (modePendaftar !== "baru") return;
    setCekWaPesan(null);
    const clean = noTelepon.replace(/[^\d+]/g, "").replace(/^\+/, "");
    if (clean.length >= 10 && (clean.startsWith("08") || clean.startsWith("628"))) {
      const timer = setTimeout(() => {
        handleCekNomor(noTelepon);
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [noTelepon, modePendaftar]);

  // Reverse Geocoding helper (Auto-fill Kecamatan, Kelurahan & Alamat dari Titik GPS)
  async function handleReverseGeocode(lat: number, lng: number) {
    setGeocodeLoading(true);
    setGeocodeSuggestion(null);
    try {
      const res = await fetch(`/api/publik/reverse-geocode?lat=${lat}&lng=${lng}`);
      const data = await res.json();
      if (res.ok && data.ok) {
        // 1. Coba cocokkan Kelurahan terlebih dahulu (karena kelurahan lebih spesifik & unik)
        let matched = false;
        if (data.kelurahan && opsi?.wilayah && opsi.wilayah.length > 0) {
          const kelNorm = data.kelurahan.toLowerCase().trim();
          for (const w of opsi.wilayah) {
            const kMatch = w.kelurahan.find((k) => {
              const item = k.toLowerCase().trim();
              return item === kelNorm || item.includes(kelNorm) || kelNorm.includes(item);
            });
            if (kMatch) {
              setKecamatan(w.kecamatan);
              setKelurahan(kMatch);
              matched = true;
              break;
            }
          }
        }

        // 2. Jika kelurahan belum cocok, cocokkan berdasarkan nama Kecamatan
        if (!matched && data.kecamatan && opsi?.wilayah && opsi.wilayah.length > 0) {
          const kecNorm = data.kecamatan.toLowerCase().trim();
          const kecMatch = opsi.wilayah.find((w) => {
            const item = w.kecamatan.toLowerCase().trim();
            return item === kecNorm || item.includes(kecNorm) || kecNorm.includes(item);
          });
          if (kecMatch) {
            setKecamatan(kecMatch.kecamatan);
            if (data.kelurahan) {
              const kelNorm = data.kelurahan.toLowerCase().trim();
              const kelMatch = kecMatch.kelurahan.find((k) => {
                const item = k.toLowerCase().trim();
                return item === kelNorm || item.includes(kelNorm) || kelNorm.includes(item);
              });
              if (kelMatch) {
                setKelurahan(kelMatch);
              }
            }
          }
        }

        // 3. Auto-fill alamat jalan jika belum diisi atau perbarui saran
        if (data.alamat) {
          if (!alamat.trim()) {
            setAlamat(data.alamat);
          } else if (alamat.trim() !== data.alamat.trim()) {
            setGeocodeSuggestion(data.alamat);
          }
        }
      }
    } catch {
      // Abaikan error geocode opsional agar alur tetap mulus
    } finally {
      setGeocodeLoading(false);
    }
  }

  // Lookup Pelanggan Lama
  async function handleLookupPelangganLama() {
    if (!lookupInput.trim()) {
      setPesan("Ketik nomor WhatsApp atau ID Pelanggan Anda.");
      return;
    }
    setLookupLoading(true);
    setPesan("");
    try {
      const res = await fetch(`/api/publik/cek-nomor?telp=${encodeURIComponent(lookupInput.trim())}&mode=lama`);
      const data = await res.json();
      if (res.ok && data.terdaftar && data.dataPelanggan) {
        const p = data.dataPelanggan;
        setDataPelangganLama(p);
        setNama(p.nama || "");
        setNoTelepon(p.noTelepon || "");
        setAlamat(p.alamat || "");
        if (p.rtRw) {
          const parts = p.rtRw.split("/");
          if (parts[0]) setRt(parts[0].replace(/\D/g, ""));
          if (parts[1]) setRw(parts[1].replace(/\D/g, ""));
        }
        setPatokanLokasi(p.patokanLokasi || "");
        setKategori(p.kategori || "level_1");
        if (p.paketId) setPaketId(String(p.paketId));
        if (p.indukKolektifId) {
          setIndukKolektifId(String(p.indukKolektifId));
          setSkemaBayar("kolektif_anggota");
        }
        if (p.kecamatan) setKecamatan(p.kecamatan);
        if (p.kelurahan) setKelurahan(p.kelurahan);
        if (p.latitude && p.longitude) {
          setGpsData({ lat: p.latitude, lng: p.longitude, acc: 10 });
          setKoordinatSumber(p.koordinatSumber || "manual");
        }
        if (p.fotoRumah) {
          setFotoRumah(p.fotoRumah);
        }
        setPesan("");
      } else {
        setDataPelangganLama(null);
        setPesan(data.pesan || "Data pelanggan tidak ditemukan. Pastikan nomor benar atau pilih tab 'Pelanggan Baru'.");
      }
    } catch {
      setPesan("Gagal memeriksa data pelanggan. Mohon periksa koneksi internet Anda.");
    } finally {
      setLookupLoading(false);
    }
  }

  // Live WA check
  async function handleCekNomor(overrideTelp?: string) {
    const targetTelp = overrideTelp || noTelepon;
    const clean = targetTelp.replace(/[^\d+]/g, "");
    if (!clean || clean.length < 9) {
      setCekWaPesan({ text: "Masukkan nomor telepon minimal 9 digit.", terdaftar: false });
      return false;
    }
    setCekWaLoading(true);
    try {
      const res = await fetch(`/api/publik/cek-nomor?telp=${encodeURIComponent(targetTelp)}&mode=${modePendaftar}`);
      const data = await res.json();
      if (res.ok) {
        setCekWaPesan({
          text: data.pesan,
          terdaftar: data.terdaftar,
          waAktif: data.waAktif,
          formatValid: data.formatValid,
        });
        return !data.terdaftar && (data.waAktif !== false);
      } else {
        setCekWaPesan({ text: data.error || "Gagal memeriksa nomor.", terdaftar: false });
        return false;
      }
    } catch {
      setCekWaPesan({ text: "Koneksi bermasalah saat mengecek nomor.", terdaftar: false, waAktif: true });
      return true;
    } finally {
      setCekWaLoading(false);
    }
  }

  // GPS handler
  async function getGps() {
    if (!navigator.geolocation) {
      setPesan("Browser Anda tidak mendukung layanan lokasi GPS.");
      return;
    }

    setGpsLoading(true);
    setPesan("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = pos.coords.accuracy;
        setGpsData({ lat, lng, acc });
        setKoordinatSumber("gps_perangkat");
        setGpsLoading(false);
        setGpsDenied(false);
        setPesan("");
        handleReverseGeocode(lat, lng);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsDenied(true);
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setPesan("Sinyal GPS tidak terdeteksi. Pastikan lokasi HP aktif.");
        } else if (err.code === err.TIMEOUT) {
          setPesan("Waktu habis saat mencari sinyal GPS. Anda dapat langsung mengetuk titik pada peta.");
        } else {
          setPesan("Gagal mengambil GPS: " + err.message);
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  }

  // Foto handler
  async function handleFoto(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setPesan("File harus berupa berkas gambar (JPG atau PNG).");
      return;
    }
    setFotoLoading(true);
    setPesan("");
    setExifNotif(null);
    try {
      const base64 = await kompresGambar(file);
      setFotoRumah(base64);

      if (!gpsData) {
        const gps = await ekstrakGpsFoto(file);
        if (gps) {
          setGpsData({ lat: gps.latitude, lng: gps.longitude, acc: 0 });
          setKoordinatSumber("exif_foto");
          setExifNotif("Titik lokasi GPS berhasil dideteksi otomatis dari data kamera foto Anda.");
          handleReverseGeocode(gps.latitude, gps.longitude);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memproses gambar foto.";
      setPesan(msg);
    } finally {
      setFotoLoading(false);
    }
  }

  // Copy helper
  function handleCopy(text: string) {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  // Form submit
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPesan("");

    if (!nama || nama.trim().length < 3) {
      setPesan("Nama lengkap wajib diisi minimal 3 karakter.");
      return;
    }
    const clean = noTelepon.replace(/[^\d+]/g, "").replace(/^\+/, "");
    if (!clean || clean.length < 9) {
      setPesan("Nomor WhatsApp harus valid minimal 9 digit.");
      return;
    }

    if (modePendaftar === "baru") {
      if (cekWaPesan?.terdaftar) {
        setPesan("Nomor WhatsApp ini sudah terdaftar. Silakan pilih tab 'Pelanggan Lama' untuk memperbarui titik rumah.");
        return;
      }
      if (cekWaPesan && cekWaPesan.waAktif === false) {
        setPesan("Nomor WhatsApp ini tidak terdeteksi aktif di WhatsApp. Pastikan nomor benar agar menerima ID & jadwal.");
        return;
      }
    }

    // Validasi Wajib Titik Koordinat GPS Penjemputan
    const hasGps = Boolean(gpsData && gpsData.lat && gpsData.lng && (gpsData.lat !== 0 || gpsData.lng !== 0));
    if (!hasGps && (modePendaftar === "baru" || !dataPelangganLama?.latitude)) {
      setPesan("Titik koordinat GPS penjemputan wajib ditentukan agar armada pickup dapat menjangkau titik sampah rumah Anda.");
      if (typeof document !== "undefined") {
        const el = document.getElementById("section-titik-kordinat");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    if (!kecamatan || !kelurahan) {
      setPesan("Silakan pilih atau pastikan kecamatan dan kelurahan penjemputan sudah terisi.");
      return;
    }
    if (!alamat || alamat.trim().length < 5) {
      setPesan("Alamat penjemputan wajib diisi dengan jelas (minimal nama jalan atau nomor rumah).");
      return;
    }

    // Validasi Wajib Foto Depan Rumah
    if (!fotoRumah || fotoRumah.trim().length === 0) {
      setPesan("Foto depan rumah atau pagar tempat sampah wajib diambil/diunggah agar armada tidak salah lokasi.");
      if (typeof document !== "undefined") {
        const el = document.getElementById("section-foto-rumah");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    if (skemaBayar === "kolektif_anggota" && !indukKolektifId) {
      setPesan("Silakan pilih Koordinator Area yang menaungi Anda.");
      return;
    }

    const finalLat = gpsData?.lat ?? (dataPelangganLama?.latitude ?? -6.424838);
    const finalLng = gpsData?.lng ?? (dataPelangganLama?.longitude ?? 106.832667);
    const finalSumber = gpsData ? (koordinatSumber || "gps_perangkat") : "perkiraan_wilayah";
    const finalAkurasi = gpsData?.acc ?? 10;

    setStatus("kirim");
    setPesan("");
    try {
      const res = await fetch("/api/publik/daftar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPelangganLama: modePendaftar === "lama",
          nama,
          noTelepon,
          kategori,
          kecamatan,
          kelurahan,
          alamat,
          rt,
          rw,
          patokanLokasi,
          paketId,
          indukKolektifId: skemaBayar === "kolektif_anggota" ? indukKolektifId : undefined,
          zonaId,
          petugasId,
          ruteId,
          tanggalPenagihanCustom: tanggalPenagihanCustom || undefined,
          jadwalHari: jadwalHari.length > 0 ? jadwalHari.join(", ") : undefined,
          penanggungjawab,
          referal: referal.trim() || undefined,
          customTarif: customTarif ? customTarif : undefined,
          website,
          fotoRumah: fotoRumah || undefined,
          latitude: finalLat,
          longitude: finalLng,
          isPetugas,
          koordinatAkurasi: finalAkurasi,
          koordinatSumber: finalSumber,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setHasil({
          kodePelanggan: data.kodePelanggan || noTelepon,
          namaPelanggan: data.namaPelanggan || nama,
          isUpdate: Boolean(data.isUpdate),
        });
        setStatus("ok");
        if (typeof window !== "undefined") {
          try { sessionStorage.removeItem("upsheru_daftar_draft_v2"); } catch {}
        }
        window.scrollTo({ top: 100, behavior: "smooth" });
      } else {
        setStatus("gagal");
        setPesan(data.error ?? "Pendaftaran belum berhasil dikirim. Silakan periksa kembali formulir.");
      }
    } catch {
      setStatus("gagal");
      setPesan("Koneksi internet bermasalah. Mohon periksa sinyal Anda dan coba lagi.");
    }
  }

  // ── SUCCESS STATE ──
  if (status === "ok" && hasil) {
    return (
      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-emerald-200/90 dark:border-emerald-800/60 p-6 sm:p-10 text-center shadow-lg dark:shadow-none space-y-6 transition-colors animate-in fade-in zoom-in-95 duration-300">
        <div className="w-20 h-20 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto shadow-inner ring-8 ring-emerald-50 dark:ring-emerald-950/30">
          <CheckCircle2 className="w-10 h-10" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-100/70 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold rounded-full">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{hasil.isUpdate ? "Data Berhasil Diperbarui" : "Pendaftaran Berhasil Dikirim"}</span>
          </span>
          <h3 className="font-extrabold text-2xl sm:text-3xl text-slate-900 dark:text-white">
            {hasil.isUpdate ? "Pembaruan Disimpan!" : `Selamat Datang, ${hasil.namaPelanggan}!`}
          </h3>
          <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
            {hasil.isUpdate
              ? `Titik koordinat GPS dan foto rumah Anda telah berhasil diperbarui di sistem peta navigasi armada ${brandName}.`
              : `Pendaftaran berhasil diproses! Tagihan retribusi perdana akan dikirimkan ke WhatsApp Anda. Sesuai sistem "Bayar Dulu Baru Angkut", jadwal armada pickup langsung diaktifkan setelah pembayaran lunas.`}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-zinc-800/80 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-zinc-700 max-w-md mx-auto space-y-2">
          <span className="text-xs font-extrabold text-slate-500 dark:text-zinc-400 uppercase tracking-wider block">
            ID Pelanggan Resmi Anda
          </span>
          <div className="flex items-center justify-center gap-3">
            <span className="font-mono text-xl sm:text-2xl font-black text-emerald-800 dark:text-emerald-400 tracking-wider">
              {hasil.kodePelanggan}
            </span>
            <button
              type="button"
              onClick={() => handleCopy(hasil.kodePelanggan)}
              className="p-2 rounded-xl bg-white dark:bg-zinc-700 border border-slate-200 dark:border-zinc-600 text-slate-600 dark:text-zinc-200 hover:text-emerald-700 hover:border-emerald-300 transition-all active:scale-95 shadow-sm"
              title="Salin ID Pelanggan"
              aria-label="Salin ID Pelanggan"
            >
              {copied ? <CheckCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-5 h-5" />}
            </button>
          </div>
          {copied && (
            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 animate-in fade-in inline-flex items-center justify-center gap-1">
              <Check className="w-3.5 h-3.5" />
              <span>ID Pelanggan berhasil disalin!</span>
            </p>
          )}
        </div>

        <div className="max-w-md mx-auto pt-2 space-y-3">
          <Link
            href="/bayar"
            className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold py-3.5 px-6 rounded-2xl shadow-lg shadow-emerald-700/20 flex items-center justify-center gap-2 text-sm sm:text-base transition-all active:scale-[0.98]"
          >
            <span>Cek Status Layanan &amp; Tagihan</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(`Halo Admin ${brandName}, saya baru saja ${hasil.isUpdate ? "memperbarui data titik rumah" : "mendaftar"} dengan ID ${hasil.kodePelanggan || noTelepon}. Mohon info jadwal penjemputan.`)}`}
              target="_blank"
              rel="noreferrer"
              className="w-full bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-bold py-2.5 px-4 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-95 min-h-[44px]"
            >
              <MessageCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Hubungi Admin CS</span>
            </a>

            <Link
              href="/"
              className="w-full bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-bold py-2.5 px-4 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-95 min-h-[44px]"
            >
              <span>Kembali ke Beranda</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ── UNIFIED 2-SECTION FORM ──
  return (
    <form
      onSubmit={submit}
      className={`bg-white dark:bg-zinc-900 transition-colors shadow-xl shadow-slate-200/50 dark:shadow-none ${
        isPetugas
          ? "p-3 sm:p-4 space-y-4 rounded-2xl border border-slate-200 dark:border-zinc-800"
          : "rounded-[2rem] border border-slate-200/90 dark:border-zinc-800 p-5 sm:p-8 space-y-7"
      }`}
    >
      {/* ── HEADER: STATUS PENDAFTARAN (PELANGGAN BARU VS LAMA) ── */}
      {!isPetugas && (
        <div className="space-y-4 border-b border-slate-100 dark:border-zinc-800 pb-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-extrabold text-lg sm:text-xl text-slate-900 dark:text-white">
                Formulir Pendaftaran Warga
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
                Layanan pengangkutan sampah rutin wilayah {city}
              </p>
            </div>
            <span className="self-start sm:self-auto font-bold text-xs tracking-wide bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1 rounded-full shadow-sm">
              REG-2026 · Online
            </span>
          </div>

          {/* Segmented Control Pill Switcher */}
          <div className="bg-slate-100 dark:bg-zinc-800/80 p-1 rounded-2xl grid grid-cols-2 gap-1 border border-slate-200/70 dark:border-zinc-700">
            <button
              type="button"
              onClick={() => {
                setModePendaftar("baru");
                setPesan("");
              }}
              className={`py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 min-h-[44px] ${
                modePendaftar === "baru"
                  ? "bg-white dark:bg-zinc-900 text-emerald-800 dark:text-emerald-300 shadow-sm border border-slate-200/60 dark:border-zinc-700"
                  : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              <User className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Pelanggan Baru</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setModePendaftar("lama");
                setPesan("");
              }}
              className={`py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 min-h-[44px] ${
                modePendaftar === "lama"
                  ? "bg-white dark:bg-zinc-900 text-sky-800 dark:text-sky-300 shadow-sm border border-slate-200/60 dark:border-zinc-700"
                  : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              <RefreshCw className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
              <span>Pelanggan Lama (Update)</span>
            </button>
          </div>

          {/* ── INFO KETENTUAN LAYANAN RINGKAS ── */}
          <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 rounded-xl px-3 py-2 sm:px-3.5 sm:py-2.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-300">
            <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-snug font-medium">
              <span className="font-bold">Info Layanan:</span> Pembayaran iuran dilakukan di awal periode setelah verifikasi rute. Armada langsung dijadwalkan begitu tagihan perdana lunas.
            </p>
          </div>
        </div>
      )}

      {/* ── CARD PENCARIAN KHUSUS PELANGGAN LAMA ── */}
      {modePendaftar === "lama" && !isPetugas && (
        <div className="bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 rounded-2xl p-4 sm:p-5 space-y-3.5 animate-in fade-in duration-200">
          <div className="flex items-start gap-2.5">
            <Info className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-xs text-sky-950 dark:text-sky-200">
              <p className="font-extrabold text-sm text-sky-900 dark:text-sky-300">Pembaruan Titik Jemput &amp; Foto Rumah</p>
              <p className="text-slate-600 dark:text-zinc-400 leading-relaxed">
                Ketik nomor WhatsApp atau ID Pelanggan Anda yang sudah terdaftar. Data Anda akan langsung dimuat otomatis untuk dilengkapi foto &amp; titik GPS.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleLookupPelangganLama();
                  }
                }}
                placeholder="Contoh: 08123456789 atau ID Pelanggan"
                className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl pl-10 pr-3 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              />
            </div>
            <button
              type="button"
              onClick={handleLookupPelangganLama}
              disabled={lookupLoading}
              className="bg-sky-700 hover:bg-sky-800 text-white font-bold px-5 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 min-h-[42px]"
            >
              {lookupLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>{lookupLoading ? "Mencari..." : "Cari Data Saya"}</span>
            </button>
          </div>

          {dataPelangganLama && (
            <div className="mt-3 p-3.5 rounded-xl bg-white dark:bg-zinc-800 border border-sky-300 dark:border-sky-700 shadow-sm flex items-center justify-between gap-3 flex-wrap">
              <div className="space-y-0.5">
                <p className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{dataPelangganLama.nama}</span>
                  <span className="font-mono text-xs text-slate-500 font-normal">({dataPelangganLama.kodePelanggan})</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {dataPelangganLama.fotoRumah ? "✓ Foto rumah tersimpan" : "⚠️ Belum ada foto rumah"} ·{" "}
                  {dataPelangganLama.latitude ? "✓ Titik GPS ada" : "⚠️ GPS belum akurat"}
                </p>
              </div>
              <span className="text-xs font-bold text-sky-700 dark:text-sky-300 bg-sky-100/70 dark:bg-sky-950 px-2.5 py-1 rounded-full">
                Data Terhubung
              </span>
            </div>
          )}
        </div>
      )}

      {/* ── REFERRAL ACTIVE BANNER ── */}
      {referal && !isPetugas && (
        <div className="p-3.5 bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/90 dark:border-emerald-800/60 rounded-2xl flex items-center justify-between gap-3 shadow-sm animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <span className="text-[11px] font-extrabold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider block">
                Kode Referral Aktif
              </span>
              <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200 truncate">
                Direferensikan oleh: <span className="font-extrabold underline underline-offset-2">{referal}</span>
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-700 text-white text-[11px] font-black shrink-0 shadow-sm inline-flex items-center gap-1">
            <span>Terhubung</span>
            <Check className="w-3 h-3" />
          </span>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          BAGIAN 1: IDENTITAS & SKEMA RETRIBUSI
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-zinc-800 pb-2.5">
          <span className="rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400 flex items-center justify-center font-black w-6 h-6 text-xs">
            1
          </span>
          <h3 className="font-extrabold text-slate-800 dark:text-zinc-200 text-sm sm:text-base">
            Identitas Pelanggan &amp; Skema Retribusi
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Nomor WhatsApp */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-zinc-300" htmlFor="d-notelp">
                Nomor WhatsApp Warga <span className="text-rose-500">*</span>
              </label>
              {cekWaLoading && (
                <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Validasi server WA…</span>
                </span>
              )}
            </div>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="d-notelp"
                type="tel"
                required
                value={noTelepon}
                onChange={(e) => setNoTelepon(e.target.value)}
                placeholder="Contoh: 081234567890"
                className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl pl-10 pr-4 py-3 text-slate-900 dark:text-zinc-100 text-base sm:text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-400"
              />
            </div>

            {/* WA Validation Indicator */}
            {cekWaPesan && (
              <div
                className={`mt-2 p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                  cekWaPesan.waAktif === false || cekWaPesan.terdaftar
                    ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900"
                    : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                }`}
              >
                {cekWaPesan.waAktif === false ? (
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                ) : cekWaPesan.terdaftar ? (
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                )}
                <span>{cekWaPesan.text}</span>
              </div>
            )}
          </div>

          {/* Nama Lengkap */}
          <div>
            <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-zinc-300 mb-1.5" htmlFor="d-nama">
              Nama Lengkap Pemesan <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="d-nama"
                type="text"
                required
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Contoh: Bpk. H. Ahmad Fauzi"
                className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl pl-10 pr-4 py-3 text-slate-900 dark:text-zinc-100 text-base sm:text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-400"
              />
            </div>
          </div>
        </div>

        {/* ── PILIHAN KOORDINATOR AREA / SKEMA KOLEKTIF ── */}
        <div className="bg-slate-50 dark:bg-zinc-800/50 p-4 rounded-2xl border border-slate-200 dark:border-zinc-700/80 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-1">
            <label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Skema Kepesertaan &amp; Koordinator Area</span>
            </label>
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">
              Pilih jika iuran dikoordinir oleh RT/Komplek
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setSkemaBayar("mandiri");
                setIndukKolektifId("");
              }}
              className={`p-3 rounded-xl border text-left transition-all ${
                skemaBayar === "mandiri"
                  ? "bg-white dark:bg-zinc-800 border-emerald-500 ring-2 ring-emerald-500/20"
                  : "bg-slate-100/60 dark:bg-zinc-800/30 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400"
              }`}
            >
              <div className="flex items-center gap-2">
                <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${skemaBayar === "mandiri" ? "border-emerald-600 bg-emerald-600" : "border-slate-400"}`}>
                  {skemaBayar === "mandiri" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <p className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white">Bayar Mandiri</p>
                  <p className="text-[11px] text-slate-500">Iuran ditagihkan langsung ke saya (QRIS/Transfer)</p>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSkemaBayar("kolektif_anggota")}
              className={`p-3 rounded-xl border text-left transition-all ${
                skemaBayar === "kolektif_anggota"
                  ? "bg-white dark:bg-zinc-800 border-emerald-500 ring-2 ring-emerald-500/20"
                  : "bg-slate-100/60 dark:bg-zinc-800/30 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400"
              }`}
            >
              <div className="flex items-center gap-2">
                <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${skemaBayar === "kolektif_anggota" ? "border-emerald-600 bg-emerald-600" : "border-slate-400"}`}>
                  {skemaBayar === "kolektif_anggota" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <p className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white">Ikut Koordinator Area / RT</p>
                  <p className="text-[11px] text-slate-500">Iuran dikoordinasi paguyuban RT/Komplek</p>
                </div>
              </div>
            </button>
          </div>

          {/* Dropdown Koordinator Area */}
          {skemaBayar === "kolektif_anggota" && (
            <div className="pt-2 animate-in fade-in duration-200 space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-zinc-300" htmlFor="d-koordinator">
                Pilih Koordinator Area Anda <span className="text-rose-500">*</span>
              </label>
              <select
                id="d-koordinator"
                value={indukKolektifId}
                onChange={(e) => setIndukKolektifId(e.target.value)}
                required={skemaBayar === "kolektif_anggota"}
                className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-zinc-100 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 min-h-[44px]"
              >
                <option value="">-- Pilih Nama Koordinator / Grup RT --</option>
                {koordinatorFiltered.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama} {k.namaGrupKolektif ? `(${k.namaGrupKolektif})` : ""} {k.kelurahan ? `- Kel. ${k.kelurahan}` : ""} {k.rtRw ? `(RT/RW: ${k.rtRw})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Pilihan Paket Retribusi */}
        <div>
          <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-zinc-300 mb-1.5" htmlFor="d-kategori">
            Kategori Retribusi &amp; Layanan <span className="text-rose-500">*</span>
          </label>
          <select
            id="d-kategori"
            value={kategori}
            onChange={(e) => setKategori(e.target.value)}
            className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-4 py-3 text-slate-900 dark:text-zinc-100 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 min-h-[46px]"
          >
            {opsi?.kategoriTarif.map((k) => (
              <option key={k.kategori} value={k.kategori}>
                {k.label} - Rp {k.tarif.toLocaleString("id-ID")}/bulan
              </option>
            ))}
          </select>
          {tarifKategori?.deskripsi && (
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 italic">
              {tarifKategori.deskripsi}
            </p>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          BAGIAN 2: LOKASI PENJEMPUTAN ARMADA, PETA GPS, ALAMAT & FOTO RUMAH
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="space-y-5 pt-4 border-t border-slate-100 dark:border-zinc-800">
        <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-zinc-800 pb-2.5">
          <span className="rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400 flex items-center justify-center font-black w-6 h-6 text-xs">
            2
          </span>
          <h3 className="font-extrabold text-slate-800 dark:text-zinc-200 text-sm sm:text-base">
            Lokasi Penjemputan Armada, Peta GPS &amp; Foto Depan Rumah
          </h3>
        </div>

        {/* ── 📍 1. TITIK LOKASI GPS & PETA INTERAKTIF (DI POSISI PERTAMA AGAR OTOMATIS ISI KEC/KEL/ALAMAT) ── */}
        <div
          id="section-titik-kordinat"
          className={`rounded-2xl p-4 sm:p-5 space-y-3.5 transition-all border ${
            !gpsData || !gpsData.lat || !gpsData.lng
              ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/80 ring-2 ring-amber-500/10"
              : "bg-slate-50 dark:bg-zinc-800/40 border-emerald-300 dark:border-emerald-800"
          }`}
        >
          <div className="flex items-center justify-between flex-wrap gap-1">
            <label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>
                Titik Koordinat GPS Penjemputan <span className="text-rose-500 font-black">* (Wajib)</span>
              </span>
            </label>
            <span
              className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                gpsData && gpsData.lat && gpsData.lng
                  ? "text-emerald-800 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-700"
                  : "text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950 border-amber-300 dark:border-amber-700"
              }`}
            >
              {gpsData && gpsData.lat && gpsData.lng ? "✓ Titik Terkunci" : "Wajib Ditentukan"}
            </span>
          </div>

          {/* Penjelasan Keperluan Armada Truk / Motor Pickup */}
          <div className="p-3 sm:p-3.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-950 dark:text-emerald-200 flex items-start gap-2.5">
            <Truck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-extrabold text-emerald-900 dark:text-emerald-300">
                Keperluan Rute Armada Pengangkut
              </p>
              <p className="text-emerald-800/90 dark:text-emerald-300/90 leading-relaxed">
                Titik koordinat GPS wajib ditentukan dengan tepat agar armada motor/truk sampah kami dapat langsung menuju lokasi tempat/tong sampah depan rumah Anda tanpa tersasar atau terlewat.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {/* Tombol Ambil GPS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={getGps}
                disabled={gpsLoading}
                className="w-full border border-emerald-400 dark:border-emerald-600 rounded-xl font-black flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white shadow-md transition-all disabled:opacity-50 min-h-[48px] py-3 text-xs sm:text-sm active:scale-95"
              >
                <MapPin className={`w-4 h-4 shrink-0 ${gpsLoading ? "animate-bounce" : ""}`} />
                <span>{gpsLoading ? "Mengambil Sinyal GPS…" : "🛰️ Ambil Titik GPS Saya (Otomatis Isi Wilayah)"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setGpsData({ lat: -6.424838, lng: 106.832667, acc: 200 });
                  setKoordinatSumber("manual");
                  handleReverseGeocode(-6.424838, 106.832667);
                }}
                className="w-full border border-slate-200 dark:border-zinc-700 rounded-xl font-bold flex items-center justify-center gap-2 bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 shadow-sm transition-all min-h-[48px] py-3 text-xs sm:text-sm active:scale-95"
              >
                <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Tandai Manual di Peta</span>
              </button>
            </div>

            {gpsDenied && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p>
                  Izin GPS browser belum aktif. Anda dapat langsung <strong>mengetuk titik pada peta di bawah</strong> tepat di depan rumah Anda.
                </p>
              </div>
            )}

            {/* Peta Satelit Interaktif */}
            <div className="rounded-2xl border border-slate-200 dark:border-zinc-700 overflow-hidden shadow-sm">
              <PetaLokasi
                latitude={gpsData?.lat ?? null}
                longitude={gpsData?.lng ?? null}
                onChange={(lat, lng) => {
                  setGpsData((prev) => ({ lat, lng, acc: prev?.acc ?? 10 }));
                  setKoordinatSumber("manual");
                  handleReverseGeocode(lat, lng);
                }}
                className="h-64 sm:h-72 w-full"
              />
            </div>

            {/* Status Titik GPS & Deteksi Wilayah */}
            {gpsData && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs flex items-center justify-between gap-2 flex-wrap">
                <div className="space-y-0.5">
                  <p className="font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <span>Titik Lokasi Tersimpan</span>
                  </p>
                  <p className="font-mono text-emerald-700 dark:text-emerald-400">
                    {gpsData.lat.toFixed(6)}, {gpsData.lng.toFixed(6)}
                    {gpsData.acc > 0 && ` (Akurasi: ±${Math.round(gpsData.acc)}m)`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {geocodeLoading && (
                    <span className="text-[11px] font-semibold text-emerald-700 animate-pulse flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      <span>Mendeteksi wilayah...</span>
                    </span>
                  )}
                  <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 bg-white dark:bg-zinc-800 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700">
                    {koordinatSumber === "gps_perangkat" ? "GPS Perangkat" : koordinatSumber === "exif_foto" ? "Kamera Foto" : "Sentuh Peta"}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── 2. KECAMATAN & KELURAHAN (OTOMATIS TERISI DARI GPS DI ATAS) ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-zinc-300" htmlFor="d-kec">
                Kecamatan <span className="text-rose-500">*</span>
              </label>
              {kecamatan && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>Terpilih</span>
                </span>
              )}
            </div>
            <select
              id="d-kec"
              required
              value={kecamatan}
              onChange={(e) => {
                setKecamatan(e.target.value);
                setKelurahan("");
              }}
              className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-4 py-3 text-slate-900 dark:text-zinc-100 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 min-h-[46px]"
            >
              <option value="">-- Pilih Kecamatan --</option>
              {opsi?.wilayah.map((w) => (
                <option key={w.kecamatan} value={w.kecamatan}>
                  Kecamatan {w.kecamatan}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-zinc-300" htmlFor="d-kel">
                Kelurahan <span className="text-rose-500">*</span>
              </label>
              {kelurahan && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Dari GPS</span>
                </span>
              )}
            </div>
            <select
              id="d-kel"
              required
              value={kelurahan}
              onChange={(e) => setKelurahan(e.target.value)}
              disabled={!kecamatan}
              className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-4 py-3 text-slate-900 dark:text-zinc-100 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:opacity-50 min-h-[46px]"
            >
              <option value="">-- Pilih Kelurahan --</option>
              {kelurahanList.map((k) => (
                <option key={k} value={k}>
                  Kelurahan {k}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ── 3. ALAMAT LENGKAP & PATOKAN ── */}
        <div>
          <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
            <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-zinc-300" htmlFor="d-alamat">
              Alamat Lengkap Rumah <span className="text-rose-500">*</span>
            </label>
            {geocodeLoading && (
              <span className="text-[11px] text-sky-600 font-semibold inline-flex items-center gap-1">
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>Mendeteksi nama jalan dari GPS…</span>
              </span>
            )}
          </div>
          <textarea
            id="d-alamat"
            required
            rows={2}
            value={alamat}
            onChange={(e) => setAlamat(e.target.value)}
            placeholder="Contoh: Jl. H. Abdul Gani No. 24, Blok B3, Perumahan Griya Kalibaru"
            className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-zinc-100 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-400"
          />

          {/* Tombol Terapkan Saran Geocode jika berbeda */}
          {geocodeSuggestion && (
            <div className="mt-1.5 p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs flex items-center justify-between gap-2">
              <span className="text-sky-900 dark:text-sky-200 truncate">
                ✨ Terdeteksi dari GPS: <strong>{geocodeSuggestion}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setAlamat(geocodeSuggestion);
                  setGeocodeSuggestion(null);
                }}
                className="px-2.5 py-1 bg-sky-700 text-white font-bold rounded-lg shrink-0 text-xs hover:bg-sky-800"
              >
                Gunakan
              </button>
            </div>
          )}
        </div>

        {/* RT, RW, Patokan */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1" htmlFor="d-rt">
              RT (Opsional)
            </label>
            <input
              id="d-rt"
              value={rt}
              onChange={(e) => setRt(e.target.value)}
              placeholder="Contoh: 03"
              className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1" htmlFor="d-rw">
              RW (Opsional)
            </label>
            <input
              id="d-rw"
              value={rw}
              onChange={(e) => setRw(e.target.value)}
              placeholder="Contoh: 07"
              className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1" htmlFor="d-patokan">
              Patokan Pagar / Landmark
            </label>
            <input
              id="d-patokan"
              value={patokanLokasi}
              onChange={(e) => setPatokanLokasi(e.target.value)}
              placeholder="Pagar hitam seberang masjid"
              className="w-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 min-h-[44px]"
            />
          </div>
        </div>

        {/* ── 📸 4. UPLOAD / KAMERA FOTO DEPAN RUMAH (WAJIB) ── */}
        <div
          id="section-foto-rumah"
          className={`rounded-2xl p-4 sm:p-5 space-y-3 transition-all border ${
            !fotoRumah
              ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/80 ring-2 ring-amber-500/10"
              : "bg-slate-50 dark:bg-zinc-800/40 border-emerald-300 dark:border-emerald-800"
          }`}
        >
          <div className="flex items-center justify-between flex-wrap gap-1">
            <label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>
                Foto Depan Rumah / Pagar Tempat Sampah <span className="text-rose-500 font-black">* (Wajib)</span>
              </span>
            </label>
            <span
              className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                fotoRumah
                  ? "text-emerald-800 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-700"
                  : "text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950 border-amber-300 dark:border-amber-700"
              }`}
            >
              {fotoRumah ? "✓ Foto Terlampir" : "Wajib Dilampirkan"}
            </span>
          </div>

          <input
            ref={kameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleFoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={galeriRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleFoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {fotoRumah ? (
            <div className="border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-3.5 rounded-xl flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
              <Image
                src={fotoRumah}
                alt="Foto depan rumah"
                unoptimized
                width={120}
                height={120}
                className="w-28 h-28 object-cover rounded-xl border border-slate-200 dark:border-zinc-700 shrink-0 shadow-sm"
              />
              <div className="flex-1 space-y-1.5">
                <div className="flex items-center justify-center sm:justify-start gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Foto Rumah Berhasil Disimpan</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Foto terkompresi otomatis dan siap digunakan tim armada untuk mengenali titik sampah.
                </p>
                <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => kameraRef.current?.click()}
                    disabled={fotoLoading}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 font-bold bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs transition-colors flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{fotoLoading ? "Memproses..." : "Ganti Foto"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFotoRumah("");
                      setExifNotif(null);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900 font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 text-xs transition-colors flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => kameraRef.current?.click()}
                  disabled={fotoLoading}
                  className="w-full border border-emerald-300 dark:border-emerald-700 rounded-xl font-bold flex items-center justify-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 shadow-sm transition-all disabled:opacity-50 min-h-[48px] py-2.5 text-xs sm:text-sm active:scale-95"
                >
                  <Camera className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>{fotoLoading ? "Memproses..." : "Buka Kamera HP"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => galeriRef.current?.click()}
                  disabled={fotoLoading}
                  className="w-full border border-slate-200 dark:border-zinc-700 rounded-xl font-bold flex items-center justify-center gap-2 bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 shadow-sm transition-all disabled:opacity-50 min-h-[48px] py-2.5 text-xs sm:text-sm active:scale-95"
                >
                  <ImageIcon className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>{fotoLoading ? "Memproses..." : "Pilih Galeri"}</span>
                </button>
              </div>
              <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300 leading-relaxed flex items-center gap-1.5 pt-0.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                <span>Foto depan rumah atau pagar tempat sampah wajib dilampirkan agar armada kami mengenali titik penjemputan dengan tepat.</span>
              </p>
            </div>
          )}

          {exifNotif && (
            <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-300 text-xs font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0 text-sky-600" />
              <span>{exifNotif}</span>
            </div>
          )}
        </div>
      </div>

      {/* Honeypot Spam Protection */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="d-website">Website</label>
        <input
          id="d-website"
          type="text"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      {/* Inline Feedback Banner */}
      {pesan && (
        <div
          className={`p-4 rounded-2xl text-xs sm:text-sm font-semibold border flex items-center gap-2.5 transition-all animate-in fade-in ${
            status === "ok"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
              : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300"
          }`}
        >
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span className="flex-1">{pesan}</span>
        </div>
      )}

      {/* ── TOMBOL SUBMIT UTAMA ── */}
      <div className="pt-2 space-y-3">
        <button
          type="submit"
          disabled={status === "kirim" || (modePendaftar === "baru" && cekWaPesan?.waAktif === false)}
          className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold px-6 py-4 rounded-2xl shadow-xl shadow-emerald-700/20 transition-all flex items-center justify-center gap-2 text-sm sm:text-base min-h-[52px] active:scale-[0.98] disabled:opacity-50 cursor-pointer"
        >
          {status === "kirim" ? (
            <>
              <RefreshCw className="w-5 h-5 animate-spin" />
              <span>Memproses Data…</span>
            </>
          ) : modePendaftar === "lama" ? (
            <>
              <CheckSquare className="w-5 h-5" />
              <span>Simpan Pembaruan Titik &amp; Foto Rumah</span>
            </>
          ) : (
            <>
              <span>Daftar Layanan (Sistem Bayar Dulu Baru Angkut)</span>
              <ArrowRight className="w-5 h-5" />
            </>
          )}
        </button>

        {!isPetugas && modePendaftar === "baru" && (
          <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-700/60 p-3 text-xs text-slate-600 dark:text-zinc-400 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-zinc-200">
              <CreditCard className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Ketentuan Sistem Bayar Dulu Baru Angkut</span>
            </div>
            <p className="leading-relaxed">
              Bebas biaya formulir pendaftaran. Setelah data dan titik GPS diverifikasi tim armada, Anda menerima rincian invoice resmi via WhatsApp. Jadwal penjemputan sampah rutin aktif terjadwal setelah tagihan perdana lunas (via QRIS / Transfer / Koordinator RT).
            </p>
          </div>
        )}

        {/* Link Bantuan WhatsApp (Pengganti Floating Button di Halaman /daftar) */}
        {!isPetugas && (
          <div className="text-center pt-1">
            <a
              href={`https://wa.me/${whatsappDigits || "6281400782617"}?text=${encodeURIComponent(`Halo ${brandName}, saya butuh panduan untuk mengisi formulir pendaftaran warga.`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-emerald-700 dark:text-zinc-400 dark:hover:text-emerald-400 font-medium transition-colors py-1"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Butuh bantuan pendaftaran? Chat WhatsApp CS {brandName}</span>
            </a>
          </div>
        )}
      </div>
    </form>
  );
}
