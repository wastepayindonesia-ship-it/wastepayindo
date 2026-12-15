"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { formatDate, formatRupiah } from "@/lib/utils";
import ModalApprovalPelanggan from "@/components/ModalApprovalPelanggan";
import { useToast } from "@/components/Toast";
import { ShieldCheck } from "lucide-react";

const PetaLokasi = dynamic(() => import("@/components/PetaLokasi"), {
  ssr: false,
  loading: () => (
    <div className="h-64 w-full border border-slate-200/80 bg-slate-100 rounded-2xl flex items-center justify-center">
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider animate-pulse">Memuat Peta…</p>
    </div>
  ),
});

type Detail = {
  id: number;
  nama: string;
  kodePelanggan: string;
  noTelepon: string;
  kategori: string;
  alamat: string;
  rtRw: string | null;
  patokanLokasi: string | null;
  fotoRumah: string | null;
  latitude: number | null;
  longitude: number | null;
  koordinatSumber: string | null;
  koordinatAkurasi: number | null;
  penanggungjawab: string | null;
  referal: string | null;
  catatan: string | null;
  status: string;
  createdAt: string;
  wilayah: { id: number; nama: string } | null;
  kelurahan: { id: number; nama: string; kecamatan: string | null } | null;
  paket: { id: number; nama: string; harga: number; deskripsi: string | null } | null;
};

const SUMBER_LABEL: Record<string, string> = {
  exif_foto: "Geotag dari Foto",
  gps_perangkat: "GPS Perangkat",
  manual: "Manual",
};

const STATUS_LABEL: Record<string, string> = {
  aktif: "Aktif",
  calon: "Calon",
  nonaktif: "Nonaktif",
  libur: "Libur",
};

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-slate-500 text-xs font-medium uppercase tracking-wider">{label}</p>
      <p className="text-sm font-semibold text-slate-900 mt-1 break-words">{value || "—"}</p>
    </div>
  );
}

export default function SurveiDetailPage() {
  const params = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fotoError, setFotoError] = useState(false);
  const [showApprovalModal, setShowApprovalModal] = useState(false);

  const fetchDetail = () => {
    fetch(`/api/survei/${params.id}`)
      .then(async (r) => {
        if (!r.ok) {
          const d = await r.json().catch(() => null);
          throw new Error(d?.error || "Gagal memuat detail");
        }
        return r.json();
      })
      .then((d) => setData(d))
      .catch((e) => setError(e.message || "Gagal memuat detail"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchDetail();
  }, [params.id]);

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-10 text-center text-slate-400 font-medium">
        Memuat data survei…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-10 text-center">
        <p className="font-semibold text-xl text-rose-600">{error || "Tidak ditemukan"}</p>
        <Link href="/survei" className="inline-block mt-4 text-sm text-emerald-700 hover:text-emerald-800 font-semibold underline">
          ← Kembali ke Survei
        </Link>
      </div>
    );
  }

  const koordinatSumber = SUMBER_LABEL[data.koordinatSumber || ""] || "Manual";
  const status = STATUS_LABEL[data.status] || data.status;

  return (
    <div className="space-y-5 px-4 sm:px-6 lg:px-8 pt-6 pb-10">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <Link href="/survei" className="text-xs text-emerald-700 hover:text-emerald-700 font-semibold underline">
            ← Kembali ke Survei
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-2 leading-none">{data.nama}</h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            <span className="font-mono text-slate-400">{data.kodePelanggan}</span> · daftar {formatDate(data.createdAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
            data.status === "aktif" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-amber-50 text-amber-700 border border-amber-200"
          }`}>
            {status}
          </span>
          {data.status === "calon" && (
            <button
              onClick={() => setShowApprovalModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-sm active:scale-95"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Approval &amp; Tentukan Zona</span>
            </button>
          )}
        </div>
      </div>

      {/* Banner Approval & Zona */}
      {data.status === "calon" && (
        <div className="p-4 bg-gradient-to-r from-amber-500/10 via-emerald-500/10 to-teal-500/10 border border-amber-500/30 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start sm:items-center gap-3">
            <span className="text-2xl">⏳</span>
            <div>
              <p className="text-sm font-bold text-slate-800">
                Calon Pelanggan — Menunggu Approval &amp; Penentuan Zona Pickup Admin Pusat
              </p>
              <p className="text-xs text-slate-600">
                Data hasil survei lapangan telah tercatat. Tentukan Zona Area Pickup dan Rute Armada untuk mengaktifkan pelanggan ini.
                {data.referal && ` (Surveyor/Reff: ${data.referal})`}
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

      {/* Foto + Peta */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
          <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-3">Foto Rumah</p>
          {data.fotoRumah && !fotoError ? (
            <div className="relative h-64 w-full rounded-xl border border-slate-200/80 bg-slate-100 overflow-hidden">
              <Image
                src={data.fotoRumah}
                alt={`Foto rumah ${data.nama}`}
                fill
                unoptimized
                onError={() => setFotoError(true)}
                className="object-cover"
              />
            </div>
          ) : (
            <div className="h-64 w-full rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-slate-400 font-medium text-sm p-4 text-center">
              <span>{fotoError ? "Foto Gagal Dimuat" : "Belum Ada Foto"}</span>
              {fotoError && <span className="text-xs text-slate-400 mt-1">Berkas gambar rusak atau tidak ditemukan</span>}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
          <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-3">Titik Lokasi (GPS)</p>
          {data.latitude != null && data.longitude != null ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    data.koordinatSumber === "manual" ? "bg-slate-100 text-slate-600 border border-slate-200" : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  }`}>
                    {koordinatSumber}
                  </span>
                  {data.koordinatAkurasi ? (
                    <span className="ml-2 text-xs text-emerald-700 font-medium">± {Math.round(data.koordinatAkurasi)} m</span>
                  ) : null}
                </div>
                <a
                  href={`https://www.google.com/maps?q=${data.latitude},${data.longitude}`}
                  target="_blank"
                  className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:text-emerald-700 font-medium underline"
                >
                  Buka Google Maps ↗
                </a>
              </div>
              <p className="font-mono text-xs text-slate-400">
                {data.latitude.toFixed(6)}, {data.longitude.toFixed(6)}
              </p>
              <div className="h-64 rounded-xl border border-slate-200/80 overflow-hidden">
                <PetaLokasi latitude={data.latitude} longitude={data.longitude} className="h-64 w-full" />
              </div>
            </div>
          ) : (
            <div className="h-64 w-full rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 flex items-center justify-center text-slate-400 font-medium text-sm">
              Belum Ada Titik Lokasi
            </div>
          )}
        </div>
      </div>

      {/* Informasi pendaftar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
        <h2 className="font-bold text-slate-900 text-base mb-4">Informasi Pendaftar</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
          <Info label="No. WhatsApp" value={data.noTelepon} />
          <Info
            label="Kategori"
            value={
              typeof data.kategori === "string" && data.kategori.trim()
                ? data.kategori.replace(/_/g, " ")
                : "—"
            }
          />
          <Info label="Status" value={status} />
          <Info
            label="Kelurahan"
            value={data.kelurahan ? `${data.kelurahan.nama}${data.kelurahan.kecamatan ? ` (${data.kelurahan.kecamatan})` : ""}` : data.wilayah?.nama}
          />
          <Info label="Wilayah (RT)" value={data.wilayah?.nama} />
          <Info label="Paket Layanan" value={data.paket ? `${data.paket.nama} — ${formatRupiah(data.paket.harga)}/bln` : "—"} />
        </div>

        <div className="mt-4 space-y-3">
          <Info label="Alamat Lengkap" value={data.alamat} />
          <Info label="RT / RW" value={data.rtRw} />
          <Info label="Patokan Lokasi" value={data.patokanLokasi} />
          <Info label="Penanggung Jawab" value={data.penanggungjawab} />
          <Info label="Referal" value={data.referal} />
          <Info label="Catatan Survei" value={data.catatan} />
        </div>
      </div>

      {/* Modal Approval & Penentuan Zona Admin Pusat */}
      <ModalApprovalPelanggan
        pelanggan={data}
        isOpen={showApprovalModal}
        onClose={() => setShowApprovalModal(false)}
        onSuccess={() => {
          setShowApprovalModal(false);
          fetchDetail();
        }}
        showToast={showToast}
      />
    </div>
  );
}
