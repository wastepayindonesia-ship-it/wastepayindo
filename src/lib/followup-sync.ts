import { normalisasiTelepon } from "@/lib/daftar";
import { getPelangganHealthMatrix, getWaStatusInfo, type PelangganHealthMatrix } from "@/lib/pelanggan-status";

export type FollowupStatusCode =
  | "nomor_baru"
  | "update"
  | "janji"
  | "lunas"
  | "survei"
  | "salah"
  | "tolak"
  | "pending"
  | "";

export interface FollowupUpdatePayload {
  status?: string | null;
  note?: string | null;
  isDone?: boolean;
  edit?: {
    phone?: string | null;
    coords?: string | null;
    accuracy?: number | null;
    fotoRumah?: string | null;
  } | null;
  updatedAt?: string | null;
}

export interface ExistingPelangganSnapshot {
  id: number;
  noTelepon: string;
  kodePelanggan: string;
  status: string;
  kondisiAkun: string | null;
  alasanKendala: string | null;
  catatan: string | null;
  terakhirFollowUp: Date | null;
  latitude: number | null;
  longitude: number | null;
  fotoRumah?: string | null;
  koordinatAkurasi?: number | null;
  koordinatSumber?: string | null;
}

/** Format angka telepon ke varian standar pencarian DB (08..., 628..., +628..., raw). */
export function buildPhoneVariants(rawPhone: string | null | undefined): string[] {
  if (!rawPhone) return [];
  const trimmed = String(rawPhone).trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return trimmed ? [trimmed] : [];

  const withoutPrefix = digits.startsWith("62")
    ? digits.slice(2)
    : digits.startsWith("0")
    ? digits.slice(1)
    : digits;

  const variants = new Set<string>([
    trimmed,
    digits,
    `0${withoutPrefix}`,
    `62${withoutPrefix}`,
    `+62${withoutPrefix}`,
  ]);
  return Array.from(variants).filter(Boolean);
}

/** Normalisasi input nomor HP baru ke format kanonik `628...` (9–15 digit). Mengembalikan "" jika tidak valid. */
export function normalizeFollowupPhone(rawPhone: string): string {
  const digits = normalisasiTelepon(rawPhone).replace(/\D/g, "");
  if (!digits) return "";
  const normalized = digits.startsWith("0")
    ? `62${digits.slice(1)}`
    : digits.startsWith("8")
    ? `62${digits}`
    : digits;
  if (normalized.length < 9 || normalized.length > 15) return "";
  return normalized;
}

export function toDisplayPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = String(raw).replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("62")) return "0" + digits.slice(2);
  if (digits.startsWith("0")) return digits;
  return "0" + digits;
}

export function toWaPhone(raw: string | null | undefined): string {
  const display = toDisplayPhone(raw);
  if (!display) return "";
  return "62" + display.replace(/^0/, "");
}

/** Deteksi apakah kodePelanggan lama berbasis nomor telepon (aman untuk disinkronkan saat ganti nomor). */
export function isPhoneBasedKode(kodePelanggan: string | null | undefined, noTelepon: string | null | undefined): boolean {
  if (!kodePelanggan) return false;
  const trimmedKode = kodePelanggan.trim();
  const kodeDigits = trimmedKode.replace(/\D/g, "");
  const phoneDigits = (noTelepon || "").replace(/\D/g, "");
  return Boolean(
    trimmedKode === noTelepon ||
      (phoneDigits && kodeDigits === phoneDigits) ||
      /^(08|628|\+628|\d{9,15})$/.test(trimmedKode)
  );
}

/** Bersihkan tag sistem tertentu dari catatan sebelum menambahkan tag baru. */
export function stripCatatanTags(catatan: string | null | undefined, patterns: RegExp[]): string {
  let result = catatan || "";
  for (const re of patterns) {
    result = result.replace(re, "");
  }
  return result
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" | ");
}

function appendCatatanTag(catatan: string, tag: string): string {
  const trimmedTag = tag.trim();
  if (!trimmedTag) return catatan;
  if (catatan.includes(trimmedTag)) return catatan;
  return catatan ? `${catatan} | ${trimmedTag}` : trimmedTag;
}

export function formatShortDateId(date: Date = new Date()): string {
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Memetakan hasil tindak lanjut lapangan dari `followup.html` (4 pilar: WA, Koordinat, Foto Rumah, Tunggakan)
 * ke field update PostgreSQL `Pelanggan`.
 */
export function mapFollowupStatusToDbUpdate(
  existing: ExistingPelangganSnapshot,
  payload: FollowupUpdatePayload,
  now: Date = new Date(),
  persistedFotoPath?: string | null
): {
  updateData: Record<string, unknown>;
  normalizedNewPhone?: string;
  invalidNewPhone?: boolean;
} {
  const status = typeof payload.status === "string" ? payload.status.trim() : "";
  const note = typeof payload.note === "string" ? payload.note.trim() : "";
  const tgl = formatShortDateId(now);

  const updateData: Record<string, unknown> = {
    terakhirFollowUp: now,
  };

  let nextCatatan = existing.catatan || "";
  let normalizedNewPhone: string | undefined;
  let invalidNewPhone = false;

  if (payload.edit && typeof payload.edit.phone === "string") {
    const rawTrimmed = payload.edit.phone.trim();
    const candidate = normalizeFollowupPhone(rawTrimmed);
    if (candidate.length >= 9) {
      if (candidate !== existing.noTelepon) {
        normalizedNewPhone = candidate;
      }
    } else if (rawTrimmed.length > 0) {
      invalidNewPhone = true;
    }
  }

  // Handle reopening / unchecking done without explicit issue status
  if (payload.isDone === false && (!status || status === "pending")) {
    if (existing.status === "nonaktif") {
      updateData.status = "aktif";
    }
    updateData.kondisiAkun = "butuh_survei";
    return { updateData };
  }

  if (status === "lunas") {
    updateData.kondisiAkun = "sehat";
    updateData.alasanKendala = null;
    nextCatatan = appendCatatanTag(nextCatatan, `[Lunas Tunai Lapangan (${tgl})]`);
  } else if (status === "nomor_baru" || status === "update") {
    const rawPhoneStr = payload.edit && typeof payload.edit.phone === "string" ? payload.edit.phone.trim() : "";
    const candidate = rawPhoneStr ? normalizeFollowupPhone(rawPhoneStr) : "";
    if (!candidate || candidate.length < 9) {
      invalidNewPhone = true;
    } else {
      updateData.kondisiAkun = "sehat";
      updateData.alasanKendala = null;
    }
  } else if (status === "survei") {
    // Di UI followup.html: "📍 2/3. Koordinat GPS & Foto Rumah Terverifikasi"
    // Jika masih ada kendala WA mati dan belum ada nomor baru valid, pertahankan status WA mati agar tidak hilang dari antrian WA
    const waBefore = getWaStatusInfo({
      noTelepon: existing.noTelepon,
      catatan: existing.catatan,
      alasanKendala: existing.alasanKendala,
    });
    const stillHasDeadWa =
      !normalizedNewPhone &&
      (["wa_tidak_aktif", "no_hp_mati", "no_hp_invalid"].includes(existing.alasanKendala || "") ||
        waBefore.status === "tidak_terdaftar" ||
        waBefore.status === "invalid");

    if (stillHasDeadWa) {
      updateData.kondisiAkun = existing.kondisiAkun === "bermasalah" ? "bermasalah" : "butuh_survei";
      if (existing.alasanKendala) {
        updateData.alasanKendala = existing.alasanKendala;
      }
    } else {
      updateData.kondisiAkun = "sehat";
      updateData.alasanKendala = null;
    }
    nextCatatan = stripCatatanTags(nextCatatan, [/\[Rute Terverifikasi[^\]]*\]/gi]);
    nextCatatan = appendCatatanTag(nextCatatan, `[Rute Terverifikasi (${tgl})]`);
  } else if (status === "butuh_survei") {
    updateData.kondisiAkun = "butuh_survei";
    updateData.alasanKendala = note ? `Survei: ${note}` : "Perlu survei fisik lapangan";
  } else if (status === "janji") {
    updateData.kondisiAkun = "peringatan";
    updateData.alasanKendala = note ? `Janji: ${note}` : "Janji bayar";
  } else if (status === "salah") {
    updateData.kondisiAkun = "bermasalah";
    updateData.alasanKendala = note ? `Tutup/Pindah: ${note}` : "Rumah tutup / nomor salah / pindah";
  } else if (status === "tolak") {
    updateData.status = "nonaktif";
    updateData.kondisiAkun = "bermasalah";
    updateData.alasanKendala = note ? `Menolak: ${note}` : "Menolak berlangganan";
  }

  // Setiap kali nomor telepon baru disimpan (meski dropdown bukan 'nomor_baru'), bersihkan tag WA lama
  if (normalizedNewPhone || ((status === "nomor_baru" || status === "update") && !invalidNewPhone)) {
    nextCatatan = stripCatatanTags(
      nextCatatan,
      normalizedNewPhone
        ? [/\[WA:\s*(?:Aktif|Tidak Terdaftar)[^\]]*\]/gi]
        : [/\[WA:\s*Tidak Terdaftar[^\]]*\]/gi]
    );
    nextCatatan = appendCatatanTag(nextCatatan, `[No WA Baru Lapangan (${tgl})]`);
  }

  if (payload.edit && typeof payload.edit.coords === "string") {
    const parts = payload.edit.coords.split(",");
    if (parts.length === 2) {
      const sLat = parts[0].trim();
      const sLng = parts[1].trim();
      const decRe = /^-?\d+(?:\.\d+)?$/;
      if (decRe.test(sLat) && decRe.test(sLng)) {
        const lat = Number(sLat);
        const lng = Number(sLng);
        if (
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          lat !== 0 &&
          lng !== 0 &&
          Math.abs(lat) <= 90 &&
          Math.abs(lng) <= 180
        ) {
          const coordsChanged =
            existing.latitude == null ||
            existing.longitude == null ||
            Math.abs(existing.latitude - lat) > 1e-6 ||
            Math.abs(existing.longitude - lng) > 1e-6;
          const hasValidAccuracy =
            typeof payload.edit.accuracy === "number" &&
            Number.isFinite(payload.edit.accuracy) &&
            payload.edit.accuracy >= 1 &&
            payload.edit.accuracy <= 5000;

          if (coordsChanged || hasValidAccuracy) {
            updateData.latitude = lat;
            updateData.longitude = lng;
            updateData.koordinatSumber = "gps_perangkat";
            updateData.koordinatAkurasi = hasValidAccuracy ? Math.round(payload.edit.accuracy!) : 10;
          }
        }
      }
    }
  }

  if (persistedFotoPath && typeof persistedFotoPath === "string" && persistedFotoPath.trim() !== "") {
    updateData.fotoRumah = persistedFotoPath.trim();
  }

  if (note && !nextCatatan.includes(note)) {
    nextCatatan = nextCatatan ? `${nextCatatan} | ${note}` : note;
  }

  if (nextCatatan !== (existing.catatan || "")) {
    updateData.catatan = nextCatatan;
  }

  return { updateData, normalizedNewPhone, invalidNewPhone };
}

export interface PelangganDbForFollowup {
  id: number;
  nama: string;
  noTelepon: string;
  kodePelanggan: string;
  status: string;
  alamat: string;
  patokanLokasi: string | null;
  fotoRumah: string | null;
  latitude: number | null;
  longitude: number | null;
  koordinatAkurasi: number | null;
  koordinatSumber: string | null;
  skemaBayar: string;
  kondisiAkun: string | null;
  alasanKendala: string | null;
  catatan: string | null;
  terakhirFollowUp: Date | null;
  updatedAt: Date;
  kelurahan?: { nama: string } | null;
  _count?: { tagihan?: number; pembayaran?: number; anggotaKolektif?: number };
  tagihan?: Array<{ jumlah: number }>;
}

/**
 * Mengevaluasi 4 pilar kesehatan pelanggan untuk Follow-Up Lapangan,
 * identik dengan matriks kesehatan di Data Pelanggan (`getPelangganHealthMatrix`).
 */
export function evaluateFollowupHealth(dbCust: PelangganDbForFollowup): {
  matrix: PelangganHealthMatrix;
  hasWaMati: boolean;
  needsGps: boolean;
  needsFoto: boolean;
  hasTunggakan: boolean;
  tunggakanBulan: number;
  nominal: number;
  catCode: "wa_mati" | "butuh_survei" | "janji_bayar";
  catLabel: string;
} {
  const unpaidRows = dbCust.tagihan || [];
  const unpaidCount = unpaidRows.length;
  const unpaidSum = unpaidRows.reduce((acc, t) => acc + (Number(t.jumlah) || 0), 0);

  // Pastikan _count selaras dengan tagihan belum bayar riil jika tersedia
  const countTagihan = dbCust._count?.tagihan ?? unpaidCount;
  const countBayar = dbCust._count?.pembayaran ?? 0;
  const effectiveTagihanCount = Math.max(countTagihan, countBayar + unpaidCount);

  const matrix = getPelangganHealthMatrix({
    id: dbCust.id,
    status: dbCust.status,
    noTelepon: dbCust.noTelepon,
    kondisiAkun: dbCust.kondisiAkun,
    alasanKendala: dbCust.alasanKendala,
    catatan: dbCust.catatan,
    latitude: dbCust.latitude,
    longitude: dbCust.longitude,
    koordinatAkurasi: dbCust.koordinatAkurasi,
    koordinatSumber: dbCust.koordinatSumber,
    fotoRumah: dbCust.fotoRumah,
    skemaBayar: dbCust.skemaBayar,
    _count: {
      tagihan: effectiveTagihanCount,
      pembayaran: countBayar,
      anggotaKolektif: dbCust._count?.anggotaKolektif,
    },
  });

  const hasWaMati = matrix.wa.status === "tidak_terdaftar" || matrix.wa.status === "invalid";
  const needsGps = matrix.gps.status === "kosong" || matrix.gps.status === "perkiraan";
  const needsFoto = matrix.foto.status === "belum";
  const tunggakanBulan = Math.max(unpaidCount, matrix.tagihan.bulanNunggak);
  const hasTunggakan =
    matrix.tagihan.status === "nunggak_1" ||
    matrix.tagihan.status === "nunggak_kronis" ||
    unpaidCount > 0;

  let catCode: "wa_mati" | "butuh_survei" | "janji_bayar" = "butuh_survei";
  let catLabel = "Kelengkapan Koordinat / Foto / Survei";

  if (hasWaMati) {
    catCode = "wa_mati";
    catLabel = "Nomor WA Mati / Tidak Terdaftar";
  } else if (hasTunggakan) {
    catCode = "janji_bayar";
    catLabel = `Tunggakan (${tunggakanBulan} bln)`;
  } else if (needsGps || needsFoto || dbCust.kondisiAkun === "butuh_survei") {
    catCode = "butuh_survei";
    catLabel =
      needsGps && needsFoto
        ? "Belum Koordinat & Foto Rumah"
        : needsGps
        ? "Belum / Perkiraan Koordinat GPS"
        : needsFoto
        ? "Belum Foto Rumah"
        : "Butuh Survei Lapangan";
  }

  return {
    matrix,
    hasWaMati,
    needsGps,
    needsFoto,
    hasTunggakan,
    tunggakanBulan,
    nominal: unpaidSum,
    catCode,
    catLabel,
  };
}

/**
 * Menggabungkan state dari file `followup_updates.json` dengan status riil terbaru di PostgreSQL
 * agar perubahan yang dilakukan admin di Data Pelanggan ikut tercermin di `followup.html`.
 */
export function deriveLiveUpdateFromPelanggan(
  pelanggan: {
    status: string;
    kondisiAkun: string | null;
    alasanKendala: string | null;
    catatan: string | null;
    noTelepon: string;
    latitude: number | null;
    longitude: number | null;
    terakhirFollowUp: Date | null;
    updatedAt: Date;
  },
  existingUpdate?: {
    status?: string;
    note?: string;
    isDone?: boolean;
    edit?: { phone?: string; coords?: string; fotoRumah?: string };
    updatedAt?: string;
  }
) {
  const base = existingUpdate ? { ...existingUpdate } : undefined;
  const cat = pelanggan.catatan || "";
  const alasan = (pelanggan.alasanKendala || "").toLowerCase();

  const dbTs = Math.max(
    pelanggan.terakhirFollowUp?.getTime() || 0,
    pelanggan.updatedAt?.getTime() || 0
  );
  const parsedFileTs = base?.updatedAt ? new Date(base.updatedAt).getTime() : 0;
  const fileTs = Number.isFinite(parsedFileTs) ? parsedFileTs : 0;

  if (!base || dbTs > fileTs) {
    if (pelanggan.status === "nonaktif") {
      return {
        status: "tolak",
        note: pelanggan.alasanKendala || base?.note || "Status pelanggan nonaktif",
        isDone: true,
        edit: base?.edit,
        updatedAt: (pelanggan.terakhirFollowUp || pelanggan.updatedAt).toISOString(),
      };
    }

    const hasFieldTag =
      cat.includes("[Lunas Tunai Lapangan") ||
      cat.includes("[No WA Baru Lapangan") ||
      cat.includes("[Rute Terverifikasi");

    if (
      pelanggan.kondisiAkun === "sehat" &&
      !pelanggan.alasanKendala &&
      hasFieldTag
    ) {
      let derivedStatus = base?.status || "survei";
      if (cat.includes("[Lunas Tunai Lapangan")) derivedStatus = "lunas";
      else if (cat.includes("[No WA Baru Lapangan")) derivedStatus = "nomor_baru";
      else if (cat.includes("[Rute Terverifikasi")) derivedStatus = "survei";

      return {
        status: derivedStatus,
        note: base?.note || "",
        isDone: true,
        edit: {
          ...(base?.edit || {}),
          phone: pelanggan.noTelepon,
        },
        updatedAt: (pelanggan.terakhirFollowUp || pelanggan.updatedAt).toISOString(),
      };
    }

    if (dbTs > fileTs && pelanggan.kondisiAkun === "butuh_survei") {
      return {
        status: "",
        note: pelanggan.alasanKendala || base?.note || "",
        isDone: false,
        edit: base?.edit,
        updatedAt: (pelanggan.terakhirFollowUp || pelanggan.updatedAt).toISOString(),
      };
    }

    if (
      (pelanggan.terakhirFollowUp != null || base != null) &&
      (pelanggan.kondisiAkun === "peringatan" || alasan.startsWith("janji"))
    ) {
      return {
        status: "janji",
        note: pelanggan.alasanKendala || base?.note || "",
        isDone: true,
        edit: base?.edit,
        updatedAt: (pelanggan.terakhirFollowUp || pelanggan.updatedAt).toISOString(),
      };
    }

    if (
      (pelanggan.terakhirFollowUp != null || base != null) &&
      pelanggan.kondisiAkun === "bermasalah" &&
      (alasan.includes("tutup") || alasan.includes("pindah"))
    ) {
      return {
        status: "salah",
        note: pelanggan.alasanKendala || base?.note || "",
        isDone: true,
        edit: base?.edit,
        updatedAt: (pelanggan.terakhirFollowUp || pelanggan.updatedAt).toISOString(),
      };
    }
  }

  return base;
}
