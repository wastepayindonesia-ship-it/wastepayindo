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
