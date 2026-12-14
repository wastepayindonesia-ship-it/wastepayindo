/**
 * Helper untuk mengidentifikasi sumber pendaftaran dan status validasi WhatsApp pelanggan.
 */

export type RegistrationSource = "update_mandiri" | "pendaftar_baru" | "manual";

export type RegistrationSourceInfo = {
  source: RegistrationSource;
  label: string;
  badgeClass: string;
  isVerified: boolean;
  verifikasiText?: string;
  detailText: string;
};

export type WaStatusType = "aktif" | "tidak_terdaftar" | "belum_dicek" | "invalid";

export type WaStatusInfo = {
  status: WaStatusType;
  label: string;
  icon: string;
  badgeClass: string;
  dateText?: string;
  detail: string;
};

/**
 * Mendeteksi apakah pelanggan berasal dari pendaftaran baru (web),
 * update mandiri koordinat GPS & foto rumah (pelanggan lama),
 * atau input manual oleh admin.
 */
export function getRegistrationSourceInfo(pelanggan: {
  catatan?: string | null;
  createdAt?: string | Date | null;
}): RegistrationSourceInfo {
  const cat = pelanggan.catatan || "";

  // 1. Deteksi Update Mandiri Pelanggan Lama (GPS & Foto Rumah)
  if (
    cat.includes("Update mandiri titik GPS & foto rumah") ||
    cat.includes("Update mandiri via website")
  ) {
    const isVerified = cat.includes("[Rute Terverifikasi");
    const verifyMatch = cat.match(/\[Rute Terverifikasi(?::\s*([^\]]+))?\]/);
    const verifikasiText = verifyMatch ? verifyMatch[0].replace(/^\[|\]$/g, "") : undefined;

    return {
      source: "update_mandiri",
      label: "Update Mandiri (Lama)",
      badgeClass: isVerified
        ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800"
        : "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300 dark:border-amber-700",
      isVerified,
      verifikasiText,
      detailText: isVerified
        ? "Rute GPS & foto telah diverifikasi oleh admin"
        : "Titik koordinat diperbarui warga — perlu tinjau rute armada",
    };
  }

  // 2. Deteksi Pendaftar Baru via Portal Web
  if (
    cat.includes("Daftar mandiri via website") ||
    cat.includes("Pilihan: Langganan Baru") ||
    cat.includes("Pendaftar Baru")
  ) {
    return {
      source: "pendaftar_baru",
      label: "Pendaftar Baru (Web)",
      badgeClass:
        "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
      isVerified: true,
      detailText: "Registrasi online mandiri melalui form website",
    };
  }

  // 3. Default: Input Manual / Admin
  return {
    source: "manual",
    label: "Input Manual / Admin",
    badgeClass:
      "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400 border-slate-200 dark:border-zinc-700",
    isVerified: true,
    detailText: "Dimasukkan secara langsung melalui dashboard admin",
  };
}

/**
 * Mendeteksi status validasi nomor WhatsApp pelanggan berdasarkan
 * tag catatan sistem, kondisiAkun, dan alasanKendala.
 */
export function getWaStatusInfo(pelanggan: {
  noTelepon?: string | null;
  kondisiAkun?: string | null;
  alasanKendala?: string | null;
  catatan?: string | null;
}): WaStatusInfo {
  const phone = (pelanggan.noTelepon || "").trim();
  const cat = pelanggan.catatan || "";
  const alasan = pelanggan.alasanKendala || "";
  const kondisi = pelanggan.kondisiAkun || "";

  if (!phone || phone.length < 9) {
    return {
      status: "invalid",
      label: "No WA Tidak Valid",
      icon: "⚪",
      badgeClass:
        "bg-slate-100 text-slate-500 border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700",
      detail: "Nomor kosong atau terlalu pendek",
    };
  }

  // Cek tag eksplisit: [WA: Aktif (29 Nov 2026)]
  const matchAktif = cat.match(/\[WA:\s*Aktif(?:\s*\(([^)]+)\))?\]/i);
  if (matchAktif) {
    const tgl = matchAktif[1];
    return {
      status: "aktif",
      label: "WA Aktif",
      icon: "🟢",
      badgeClass:
        "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
      dateText: tgl,
      detail: tgl ? `Terverifikasi aktif (${tgl})` : "Terverifikasi aktif di WhatsApp",
    };
  }

  // Cek tag eksplisit: [WA: Tidak Terdaftar (29 Nov 2026)] atau alasanKendala = wa_tidak_aktif
  const matchTidakTerdaftar = cat.match(/\[WA:\s*Tidak Terdaftar(?:\s*\(([^)]+)\))?\]/i);
  if (matchTidakTerdaftar || alasan === "wa_tidak_aktif" || alasan === "no_hp_mati") {
    const tgl = matchTidakTerdaftar ? matchTidakTerdaftar[1] : undefined;
    return {
      status: "tidak_terdaftar",
      label: "Tidak Terdaftar",
      icon: "🔴",
      badgeClass:
        "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800",
      dateText: tgl,
      detail: tgl ? `Nomor tidak memiliki akun WA (${tgl})` : "Nomor tidak terdaftar di WhatsApp",
    };
  }

  // Cek indikator lapangan catatan: nomor mati / centang 1
  if (
    kondisi === "bermasalah" &&
    (alasan.includes("mati") ||
      cat.toLowerCase().includes("mati") ||
      cat.toLowerCase().includes("centang 1") ||
      cat.toLowerCase().includes("tidak aktif"))
  ) {
    return {
      status: "tidak_terdaftar",
      label: "WA Mati / Centang 1",
      icon: "🔴",
      badgeClass:
        "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800",
      detail: "Laporan lapangan: Nomor tidak aktif / centang 1",
    };
  }

  return {
    status: "belum_dicek",
    label: "Belum Dicek",
    icon: "⚪",
    badgeClass:
      "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400 border-slate-200 dark:border-zinc-700",
    detail: "Status WhatsApp belum pernah diverifikasi via API",
  };
}

export type GpsStatusType = "presisi" | "perkiraan" | "kosong";

export type GpsStatusInfo = {
  status: GpsStatusType;
  label: string;
  icon: string;
  badgeClass: string;
  detail: string;
};

export type FotoStatusType = "ada" | "belum";

export type FotoStatusInfo = {
  status: FotoStatusType;
  label: string;
  icon: string;
  badgeClass: string;
  detail: string;
};

export type TagihanStatusType = "lancar" | "nunggak_1" | "nunggak_kronis" | "kolektif";

export type TagihanStatusInfo = {
  status: TagihanStatusType;
  label: string;
  icon: string;
  badgeClass: string;
  detail: string;
  bulanNunggak: number;
};

export type ArketipeMasalah =
  | "A_GHOST"
  | "B_TUNGGAKAN_AKTIF"
  | "C_KELENGKAPAN_RUTE"
  | "D_PENINJAUAN_ARMADA"
  | "E_KOMUNIKASI_TERPUTUS"
  | "SEHAT";

export type PelangganHealthMatrix = {
  wa: WaStatusInfo;
  gps: GpsStatusInfo;
  foto: FotoStatusInfo;
  tagihan: TagihanStatusInfo;
  isBermasalah: boolean;
  alasanList: Array<{ tipe: string; text: string; icon: string }>;
  skorKesehatan: number; // 0 - 100
  arketipe: ArketipeMasalah;
  arketipeLabel: string;
  rekomendasiAksi: string;
};

/**
 * Mengevaluasi status GPS: Presisi (<25m), Perkiraan (>25m / manual), atau Kosong.
 */
export function getGpsStatusInfo(pelanggan: {
  latitude?: number | null;
  longitude?: number | null;
  koordinatAkurasi?: number | null;
  koordinatSumber?: string | null;
}): GpsStatusInfo {
  const hasCoords =
    pelanggan.latitude != null &&
    pelanggan.longitude != null &&
    !isNaN(Number(pelanggan.latitude)) &&
    !isNaN(Number(pelanggan.longitude)) &&
    Number(pelanggan.latitude) !== 0 &&
    Number(pelanggan.longitude) !== 0;

  if (!hasCoords) {
    return {
      status: "kosong",
      label: "Belum Ada GPS",
      icon: "🔴",
      badgeClass:
        "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800",
      detail: "Koordinat belum terdata — armada tidak dapat memplot rute",
    };
  }

  const akurasi = pelanggan.koordinatAkurasi;
  const isPerkiraan =
    (akurasi != null && akurasi > 30) ||
    pelanggan.koordinatSumber === "manual" ||
    pelanggan.koordinatSumber === "perkiraan_rw";

  if (isPerkiraan) {
    return {
      status: "perkiraan",
      label: "GPS Perkiraan",
      icon: "🟡",
      badgeClass:
        "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800",
      detail: `Koordinat manual / akurasi rendah (${akurasi ? `${Math.round(akurasi)}m` : "manual"})`,
    };
  }

  return {
    status: "presisi",
    label: "GPS Presisi",
    icon: "🟢",
    badgeClass:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    detail: `Koordinat GPS akurat (${akurasi ? `±${Math.round(akurasi)}m` : "device GPS"})`,
  };
}

/**
 * Mengevaluasi status ketersediaan foto rumah / tempat sampah.
 */
export function getFotoStatusInfo(pelanggan: { fotoRumah?: string | null }): FotoStatusInfo {
  if (pelanggan.fotoRumah && pelanggan.fotoRumah.trim() !== "") {
    return {
      status: "ada",
      label: "Foto Ada",
      icon: "🟢",
      badgeClass:
        "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
      detail: "Foto fasad rumah / bak sampah tersedia",
    };
  }

  return {
    status: "belum",
    label: "Belum Foto",
    icon: "🔴",
    badgeClass:
      "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800",
    detail: "Foto rumah belum diunggah — sulit dikenali saat pergantian armada",
  };
}

/**
 * Mengevaluasi status keuangan / tagihan pelanggan.
 */
export function getTagihanStatusInfo(pelanggan: {
  skemaBayar?: string | null;
  kondisiAkun?: string | null;
  alasanKendala?: string | null;
  catatan?: string | null;
  _count?: { tagihan?: number; pembayaran?: number };
}): TagihanStatusInfo {
  if (pelanggan.skemaBayar === "kolektif_anggota") {
    return {
      status: "kolektif",
      label: "Kolektif",
      icon: "👑",
      badgeClass:
        "bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800",
      detail: "Iuran dibayarkan melalui Koordinator / Induk Kolektif",
      bulanNunggak: 0,
    };
  }

  const cat = (pelanggan.catatan || "").toLowerCase();
  const alasan = (pelanggan.alasanKendala || "").toLowerCase();
  const kondisi = pelanggan.kondisiAkun || "";

  let bulanNunggak = 0;
  if (pelanggan._count && typeof pelanggan._count.tagihan === "number") {
    const tagihanCount = pelanggan._count.tagihan || 0;
    const bayarCount = pelanggan._count.pembayaran || 0;
    bulanNunggak = Math.max(0, tagihanCount - bayarCount);
  }

  // Deteksi kata kunci nunggak di catatan jika count belum sinkron
  if (bulanNunggak === 0) {
    if (alasan.includes("nunggak_kronis") || cat.includes("nunggak 3") || cat.includes("nunggak 4") || cat.includes("nunggak >")) {
      bulanNunggak = 3;
    } else if (alasan.includes("nunggak") || cat.includes("nunggak 2")) {
      bulanNunggak = 2;
    } else if (cat.includes("nunggak 1") || cat.includes("belum bayar")) {
      bulanNunggak = 1;
    } else if (kondisi === "bermasalah" && (alasan.includes("tunggakan") || cat.includes("nunggak"))) {
      bulanNunggak = 2;
    }
  }

  if (bulanNunggak >= 2) {
    return {
      status: "nunggak_kronis",
      label: `Nunggak ${bulanNunggak} Bln`,
      icon: "🔴",
      badgeClass:
        "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800",
      detail: `Tunggakan ${bulanNunggak} bulan — perlu penagihan intensif / door-to-door`,
      bulanNunggak,
    };
  }

  if (bulanNunggak === 1) {
    return {
      status: "nunggak_1",
      label: "Nunggak 1 Bln",
      icon: "🟡",
      badgeClass:
        "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800",
      detail: "Belum lunas tagihan bulan berjalan",
      bulanNunggak: 1,
    };
  }

  return {
    status: "lancar",
    label: "Lancar",
    icon: "🟢",
    badgeClass:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    detail: "Pembayaran tertib, tidak ada tunggakan",
    bulanNunggak: 0,
  };
}

/**
 * Kalkulasi Terpadu Matriks Kesehatan 4 Pilar + Klasifikasi Arketipe Pelanggan.
 */
export function getPelangganHealthMatrix(pelanggan: {
  id?: number;
  status?: string | null;
  noTelepon?: string | null;
  kondisiAkun?: string | null;
  alasanKendala?: string | null;
  catatan?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  koordinatAkurasi?: number | null;
  koordinatSumber?: string | null;
  fotoRumah?: string | null;
  skemaBayar?: string | null;
  _count?: { tagihan?: number; pembayaran?: number; anggotaKolektif?: number };
}): PelangganHealthMatrix {
  const wa = getWaStatusInfo(pelanggan);
  const gps = getGpsStatusInfo(pelanggan);
  const foto = getFotoStatusInfo(pelanggan);
  const tagihan = getTagihanStatusInfo(pelanggan);
  const src = getRegistrationSourceInfo(pelanggan);

  const alasanList: Array<{ tipe: string; text: string; icon: string }> = [];

  // Hitung Skor Kesehatan (0-100)
  let skor = 100;

  // 1. WhatsApp (Bobot: 35)
  if (wa.status === "tidak_terdaftar" || wa.status === "invalid") {
    skor -= 35;
    alasanList.push({ tipe: "no_hp", text: wa.label, icon: wa.icon });
  } else if (wa.status === "belum_dicek") {
    skor -= 10;
  }

  // 2. Tagihan (Bobot: 35)
  if (tagihan.status === "nunggak_kronis") {
    skor -= 35;
    alasanList.push({ tipe: "tunggakan", text: tagihan.label, icon: tagihan.icon });
  } else if (tagihan.status === "nunggak_1") {
    skor -= 15;
    alasanList.push({ tipe: "tunggakan", text: tagihan.label, icon: tagihan.icon });
  }

  // 3. GPS (Bobot: 15)
  if (gps.status === "kosong") {
    skor -= 15;
    alasanList.push({ tipe: "gps_foto", text: "Belum Ada GPS", icon: "📍" });
  } else if (gps.status === "perkiraan") {
    skor -= 5;
  }

  // 4. Foto Rumah (Bobot: 15)
  if (foto.status === "belum") {
    skor -= 15;
    alasanList.push({ tipe: "gps_foto", text: "Belum Ada Foto", icon: "📷" });
  }

  // 5. Cek Verifikasi Rute Mandiri
  if (src.source === "update_mandiri" && !src.isVerified) {
    alasanList.push({ tipe: "survei", text: "Perlu Tinjau Rute", icon: "🚚" });
  }

  // 6. Cek Catatan Manual Lapangan
  const cat = (pelanggan.catatan || "").toLowerCase();
  if (cat.includes("survei") || cat.includes("cek fisik") || pelanggan.kondisiAkun === "butuh_survei") {
    if (!alasanList.some((a) => a.tipe === "survei")) {
      alasanList.push({ tipe: "survei", text: "Perlu Survei Lapangan", icon: "🚨" });
    }
  }

  const isBermasalah =
    skor < 70 ||
    wa.status === "tidak_terdaftar" ||
    tagihan.status === "nunggak_kronis" ||
    pelanggan.kondisiAkun === "bermasalah" ||
    pelanggan.kondisiAkun === "butuh_survei" ||
    (gps.status === "kosong" && foto.status === "belum");

  // Klasifikasi Arketipe
  let arketipe: ArketipeMasalah = "SEHAT";
  let arketipeLabel = "Lancar & Lengkap";
  let rekomendasiAksi = "Operasional normal, tidak perlu tindakan.";

  const isWaMati = wa.status === "tidak_terdaftar" || wa.status === "invalid";
  const isNunggak = tagihan.status === "nunggak_kronis" || tagihan.status === "nunggak_1";

  if (isWaMati && isNunggak) {
    arketipe = "A_GHOST";
    arketipeLabel = "Arketipe A (Ghost / Nunggak + WA Mati)";
    rekomendasiAksi = "Jadwalkan kunjungan fisik door-to-door via followup.html atau jeda layanan";
  } else if (!isWaMati && tagihan.status === "nunggak_kronis") {
    arketipe = "B_TUNGGAKAN_AKTIF";
    arketipeLabel = "Arketipe B (Nunggak Kronis / WA Aktif)";
    rekomendasiAksi = "Kirim invoice WhatsApp tagihan QRIS & pantau komitmen janji bayar";
  } else if (isWaMati && !isNunggak) {
    arketipe = "E_KOMUNIKASI_TERPUTUS";
    arketipeLabel = "Arketipe E (Komunikasi Terputus / Bayar Lancar)";
    rekomendasiAksi = "Minta nomor WA baru secara langsung melalui driver saat pengangkutan";
  } else if (!isWaMati && (gps.status === "kosong" || foto.status === "belum")) {
    arketipe = "C_KELENGKAPAN_RUTE";
    arketipeLabel = "Arketipe C (Kelengkapan Rute Kurang)";
    rekomendasiAksi = "Kirim WhatsApp link update mandiri titik GPS & foto rumah";
  } else if (src.source === "update_mandiri" && !src.isVerified) {
    arketipe = "D_PENINJAUAN_ARMADA";
    arketipeLabel = "Arketipe D (Peninjauan Armada)";
    rekomendasiAksi = "Driver verifikasi akses jalan saat rute pickup berikutnya";
  }

  return {
    wa,
    gps,
    foto,
    tagihan,
    isBermasalah,
    alasanList,
    skorKesehatan: Math.max(0, skor),
    arketipe,
    arketipeLabel,
    rekomendasiAksi,
  };
}
