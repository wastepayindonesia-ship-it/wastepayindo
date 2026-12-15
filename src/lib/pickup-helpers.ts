export const PICKUP_STATUSES = [
  "menunggu_konfirmasi",
  "dikonfirmasi",
  "ditugaskan",
  "otw",
  "dijemput",
  "selesai",
  "dibatalkan",
] as const;

export type PickupStatus = (typeof PICKUP_STATUSES)[number];

export const PICKUP_PAYMENT_STATUSES = ["belum_bayar", "lunas"] as const;
export type PickupPaymentStatus = (typeof PICKUP_PAYMENT_STATUSES)[number];

export const PICKUP_PAYMENT_METHODS = [
  "cod",
  "tunai",
  "qris",
  "transfer",
  "duitku",
] as const;
export type PickupPaymentMethod = (typeof PICKUP_PAYMENT_METHODS)[number];

export const PICKUP_SETORAN_STATUSES = [
  "belum_disetor",
  "sudah_disetor",
  "non_tunai",
] as const;
export type PickupSetoranStatus = (typeof PICKUP_SETORAN_STATUSES)[number];

export interface PickupCashOrderLike {
  id: number;
  noOrder: string;
  namaPemesan: string;
  status: string;
  statusBayar: string;
  metodeBayar: string;
  metodeBayarAktual?: string | null;
  setoranStatus?: string | null;
  estimasiBiaya: number;
  biayaFinal: number | null;
  biayaTambahan?: number | null;
  diskon?: number | null;
  jumlahDibayar?: number | null;
  kembalian?: number | null;
  petugasId?: number | null;
  petugas?: { id: number; nama: string } | null;
  tanggalJemput?: string | Date;
}

export interface DriverPendingSetoranGroup {
  petugasId: number | null;
  petugasNama: string;
  orderCount: number;
  totalNominal: number;
  orderIds: number[];
  noOrders: string[];
}

export interface PickupCashRegisterSummary {
  totalOrder: number;
  counts: {
    menunggu: number;
    aktif: number;
    selesai: number;
    dibatalkan: number;
    lunas: number;
    belumBayar: number;
  };
  grossOrderNonBatal: number;
  nilaiDibatalkan: number;
  totalLunas: number;
  totalPiutang: number;
  tunaiDiLaciKasir: number;
  tunaiDiDriverBelumSetor: number;
  totalTunai: number;
  totalNonTunai: number;
  totalBiayaTambahan: number;
  totalDiskon: number;
  selisihPenyesuaianTarif: number;
  totalKembalian: number;
  driverPendingSetoran: DriverPendingSetoranGroup[];
}

/**
 * Normalisasi nomor WhatsApp Indonesia (hapus karakter non-digit terlebih dahulu,
 * baru ubah awalan '0' menjadi '62').
 */
export function normalizeWaPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

/** Bangun link wa.me jika target bukan grup (@g.us). */
export function buildWaMeLink(phone: string | null | undefined, text: string): string | null {
  if (!phone || phone.includes("@g.us")) return null;
  const clean = normalizeWaPhone(phone);
  if (!clean) return null;
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

/** Cek apakah metode pembayaran termasuk kas tunai / COD. */
export function isCashPickupMethod(metode: string | null | undefined): boolean {
  const m = (metode || "cod").toLowerCase().trim();
  return m === "cod" || m === "tunai";
}

/** Resolusi metode bayar efektif (mengutamakan metodeBayarAktual jika sudah dicatat). */
export function resolveEffectivePaymentMethod(order: {
  metodeBayar?: string | null;
  metodeBayarAktual?: string | null;
}): string {
  return (order.metodeBayarAktual || order.metodeBayar || "cod").toLowerCase().trim();
}

/** Resolusi nominal tagihan efektif (biayaFinal jika ada, selain itu estimasiBiaya). */
export function resolveEffectiveAmount(order: {
  estimasiBiaya?: number | null;
  biayaFinal?: number | null;
}): number {
  const raw = order.biayaFinal !== null && order.biayaFinal !== undefined
    ? order.biayaFinal
    : (order.estimasiBiaya ?? 0);
  return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
}

/**
 * Resolusi status setoran kas register secara deterministik.
 * - Belum bayar -> 'belum_disetor'
 * - Lunas + non-tunai -> 'non_tunai'
 * - Lunas + tunai/COD -> pertahankan 'sudah_disetor' jika diminta/sudah disetor, selain itu 'belum_disetor'
 */
export function resolveSetoranStatus(
  metodeAktual: string,
  statusBayar: string,
  requestedSetoranStatus?: string | null
): PickupSetoranStatus {
  if (statusBayar !== "lunas") {
    return "belum_disetor";
  }
  if (!isCashPickupMethod(metodeAktual)) {
    return "non_tunai";
  }
  if (requestedSetoranStatus === "sudah_disetor") {
    return "sudah_disetor";
  }
  return "belum_disetor";
}

/** Hitung kembalian tunai di kasir secara aman. */
export function computeCashPaymentSettlement(billAmount: number, paidAmount: number): {
  billAmount: number;
  jumlahDibayar: number;
  kembalian: number;
  cukup: boolean;
} {
  const safeBill = Number.isFinite(billAmount) ? Math.max(0, Math.round(billAmount)) : 0;
  const safePaid = Number.isFinite(paidAmount) ? Math.max(0, Math.round(paidAmount)) : 0;
  return {
    billAmount: safeBill,
    jumlahDibayar: safePaid,
    kembalian: Math.max(0, safePaid - safeBill),
    cukup: safePaid >= safeBill,
  };
}

/**
 * Hitung agregasi Cash Register Pickup Insidental secara akurat:
 * - Order `dibatalkan` dipisahkan dan TIDAK dihitung sebagai omzet maupun kas masuk.
 * - Memisahkan uang lunas vs piutang (`belum_bayar`).
 * - Memisahkan tunai yang sudah masuk laci kasir (`sudah_disetor`), tunai yang masih
 *   dipegang driver (`belum_disetor`), dan penerimaan non-tunai (QRIS/transfer/Duitku).
 */
export function calculatePickupCashRegister(
  orders: PickupCashOrderLike[]
): PickupCashRegisterSummary {
  let menunggu = 0;
  let aktif = 0;
  let selesai = 0;
  let dibatalkan = 0;
  let lunas = 0;
  let belumBayar = 0;

  let grossOrderNonBatal = 0;
  let nilaiDibatalkan = 0;
  let totalLunas = 0;
  let totalPiutang = 0;
  let tunaiDiLaciKasir = 0;
  let tunaiDiDriverBelumSetor = 0;
  let totalNonTunai = 0;
  let totalBiayaTambahan = 0;
  let totalDiskon = 0;
  let selisihPenyesuaianTarif = 0;
  let totalKembalian = 0;

  const pendingDriverMap = new Map<string, DriverPendingSetoranGroup>();

  for (const order of orders) {
    const amount = resolveEffectiveAmount(order);

    if (order.status === "dibatalkan") {
      dibatalkan += 1;
      nilaiDibatalkan += amount;
      continue;
    }

    if (order.status === "menunggu_konfirmasi") menunggu += 1;
    else if (order.status === "selesai") selesai += 1;
    else if (["dikonfirmasi", "ditugaskan", "otw", "dijemput"].includes(order.status)) aktif += 1;

    grossOrderNonBatal += amount;
    totalBiayaTambahan += Math.max(0, Math.round(order.biayaTambahan ?? 0));
    totalDiskon += Math.max(0, Math.round(order.diskon ?? 0));

    if (order.biayaFinal !== null && order.biayaFinal !== undefined) {
      selisihPenyesuaianTarif += Math.round(order.biayaFinal - (order.estimasiBiaya ?? 0));
    }

    if (order.statusBayar === "lunas") {
      lunas += 1;
      totalLunas += amount;
      totalKembalian += Math.max(0, Math.round(order.kembalian ?? 0));

      const metode = resolveEffectivePaymentMethod(order);
      if (isCashPickupMethod(metode)) {
        if (order.setoranStatus === "sudah_disetor") {
          tunaiDiLaciKasir += amount;
        } else {
          tunaiDiDriverBelumSetor += amount;
          const driverKey = order.petugasId ? `p-${order.petugasId}` : "unassigned";
          const existingGroup = pendingDriverMap.get(driverKey);
          if (existingGroup) {
            existingGroup.orderCount += 1;
            existingGroup.totalNominal += amount;
            existingGroup.orderIds.push(order.id);
            existingGroup.noOrders.push(order.noOrder);
          } else {
            pendingDriverMap.set(driverKey, {
              petugasId: order.petugasId ?? null,
              petugasNama: order.petugas?.nama || "Tanpa Nama Driver (Loket/Unassigned)",
              orderCount: 1,
              totalNominal: amount,
              orderIds: [order.id],
              noOrders: [order.noOrder],
            });
          }
        }
      } else {
        totalNonTunai += amount;
      }
    } else {
      belumBayar += 1;
      totalPiutang += amount;
    }
  }

  return {
    totalOrder: orders.length,
    counts: {
      menunggu,
      aktif,
      selesai,
      dibatalkan,
      lunas,
      belumBayar,
    },
    grossOrderNonBatal,
    nilaiDibatalkan,
    totalLunas,
    totalPiutang,
    tunaiDiLaciKasir,
    tunaiDiDriverBelumSetor,
    totalTunai: tunaiDiLaciKasir + tunaiDiDriverBelumSetor,
    totalNonTunai,
    totalBiayaTambahan,
    totalDiskon,
    selisihPenyesuaianTarif,
    totalKembalian,
    driverPendingSetoran: Array.from(pendingDriverMap.values()).sort(
      (a, b) => b.totalNominal - a.totalNominal
    ),
  };
}

/**
 * Konversi YYYY-MM-DD (zona WIB UTC+7) ke rentang UTC [start, endExclusive).
 * Midnight WIB = 17:00 UTC hari sebelumnya.
 */
export function getWibDateRangeBounds(
  dateFrom?: string | null,
  dateTo?: string | null
): { gte?: Date; lt?: Date } | null {
  const parseYmd = (ymd: string): [number, number, number] | null => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return [y, m, d];
  };

  const bounds: { gte?: Date; lt?: Date } = {};
  if (dateFrom) {
    const parts = parseYmd(dateFrom);
    if (parts) {
      bounds.gte = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], -7, 0, 0, 0));
    }
  }
  if (dateTo) {
    const parts = parseYmd(dateTo);
    if (parts) {
      bounds.lt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1, -7, 0, 0, 0));
    }
  }

  return bounds.gte || bounds.lt ? bounds : null;
}

export interface BuildPickupForwardMessageParams {
  noOrder: string;
  targetName: string;
  namaMitra?: string;
  kategoriNama: string;
  estimasiMuatan: string;
  tanggalJemput: Date | string;
  waktuJemput?: string | null;
  namaPemesan: string;
  noTeleponPemesan: string;
  alamat: string;
  patokan?: string | null;
  kelurahan?: string | null;
  kecamatan?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  fotoSampahUrl?: string | null;
  estimasiBiaya: number;
  biayaFinal?: number | null;
  metodeBayar: string;
  metodeBayarAktual?: string | null;
  statusBayar: string;
  armadaLabel?: string | null;
  catatanAdmin?: string | null;
  driverAppUrl?: string | null;
  trackingUrl?: string | null;
}

/** Susun format pesan WhatsApp Disposisi Detail Pesanan Pickup untuk Driver/Grup. */
export function buildPickupForwardMessage(p: BuildPickupForwardMessageParams): {
  judul: string;
  pesan: string;
} {
  const brand = (p.namaMitra || "WastePay.id").toUpperCase();
  const tgl = new Date(p.tanggalJemput);
  const tglLabel = Number.isNaN(tgl.getTime())
    ? String(p.tanggalJemput).slice(0, 10)
    : tgl.toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });

  const cleanCustomerPhone = normalizeWaPhone(p.noTeleponPemesan);
  const googleMapsUrl =
    p.latitude && p.longitude
      ? `https://www.google.com/maps?q=${p.latitude},${p.longitude}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.alamat)}`;

  const nominal = resolveEffectiveAmount(p);
  const metode = resolveEffectivePaymentMethod(p);
  const isCash = isCashPickupMethod(metode);
  const statusBayarLabel =
    p.statusBayar === "lunas"
      ? "SUDAH LUNAS ✅ (Tidak perlu tagih lagi)"
      : isCash
      ? `BELUM BAYAR — TAGIH TUNAI / COD Rp ${nominal.toLocaleString("id-ID")} 💵`
      : `BELUM BAYAR (${metode.toUpperCase()}) ⏳`;

  const wilayahParts = [
    p.kelurahan ? `Kel. ${p.kelurahan}` : null,
    p.kecamatan ? `Kec. ${p.kecamatan}` : null,
  ].filter(Boolean);

  const lines: string[] = [
    `🚛 *DISPOSISI ORDER PICKUP — ${brand}*`,
    `No Order: *${p.noOrder}*`,
    `Kepada: *${p.targetName}*`,
    ``,
    `📦 *Layanan*: ${p.kategoriNama}`,
    `⚖️ *Muatan*: ${p.estimasiMuatan}`,
    `🗓️ *Jadwal*: ${tglLabel} (Shift: ${(p.waktuJemput || "fleksibel").toUpperCase()})`,
  ];

  if (p.armadaLabel) {
    lines.push(`🚚 *Armada*: ${p.armadaLabel}`);
  }

  lines.push(
    ``,
    `👤 *Pemesan*: ${p.namaPemesan}`,
    cleanCustomerPhone
      ? `📱 *Kontak WA*: https://wa.me/${cleanCustomerPhone}`
      : `📱 *Kontak*: ${p.noTeleponPemesan}`,
    `📍 *Alamat*: ${p.alamat}`
  );

  if (wilayahParts.length > 0) {
    lines.push(`🏘️ *Wilayah*: ${wilayahParts.join(", ")}`);
  }
  if (p.patokan) {
    lines.push(`🧭 *Patokan*: ${p.patokan}`);
  }
  lines.push(`🗺️ *Navigasi Maps*: ${googleMapsUrl}`);
  if (p.fotoSampahUrl) {
    lines.push(`📸 *Foto Muatan*: ${p.fotoSampahUrl}`);
  }

  lines.push(
    ``,
    `💰 *RINCIAN TAGIHAN & KASIR:*`,
    `• Nominal: *Rp ${nominal.toLocaleString("id-ID")}*${
      p.biayaFinal !== null && p.biayaFinal !== undefined && p.biayaFinal !== p.estimasiBiaya
        ? ` _(estimasi awal Rp ${p.estimasiBiaya.toLocaleString("id-ID")})_`
        : ""
    }`,
    `• Metode: *${metode.toUpperCase()}*`,
    `• Status: *${statusBayarLabel}*`
  );

  if (p.catatanAdmin && p.catatanAdmin.trim()) {
    lines.push(``, `📋 *Instruksi Admin*:`, `*${p.catatanAdmin.trim()}*`);
  }

  if (p.driverAppUrl || p.trackingUrl) {
    lines.push(``, `━━━━━━━━━━━━━━━━━━━━━`);
    if (p.driverAppUrl) {
      lines.push(`📲 *Update OTW & Foto Selesai*: ${p.driverAppUrl}`);
    }
    if (p.trackingUrl) {
      lines.push(`🔗 *Link Status Order*: ${p.trackingUrl}`);
    }
    lines.push(`━━━━━━━━━━━━━━━━━━━━━`);
  }

  return {
    judul: `Disposisi Pickup ${p.noOrder} ke ${p.targetName}`,
    pesan: lines.join("\n"),
  };
}

/** Susun pesan notifikasi konfirmasi penugasan ke warga pemesan. */
export function buildPickupCustomerAssignMessage(params: {
  noOrder: string;
  namaPemesan: string;
  namaMitra?: string;
  kategoriNama: string;
  tanggalJemput: Date | string;
  waktuJemput?: string | null;
  petugasNama?: string | null;
  petugasPhone?: string | null;
  armadaLabel?: string | null;
  nominal: number;
  statusBayar: string;
  trackingUrl?: string | null;
}): { judul: string; pesan: string } {
  const brand = params.namaMitra || "WastePay.id";
  const tgl = new Date(params.tanggalJemput);
  const tglLabel = Number.isNaN(tgl.getTime())
    ? String(params.tanggalJemput).slice(0, 10)
    : tgl.toLocaleDateString("id-ID", { dateStyle: "long" });

  const lines = [
    `✅ *PESANAN PICKUP DIPROSES — ${brand.toUpperCase()}*`,
    `No Order: *${params.noOrder}*`,
    ``,
    `Halo Kak *${params.namaPemesan}*,`,
    `Pesanan pickup *${params.kategoriNama}* Anda telah dijadwalkan untuk penjemputan pada *${tglLabel}* (Shift: *${(params.waktuJemput || "fleksibel").toUpperCase()}*).`,
  ];

  if (params.petugasNama) {
    lines.push(
      ``,
      `🚛 *Driver / Petugas*: ${params.petugasNama}${
        params.petugasPhone ? ` (${params.petugasPhone})` : ""
      }`
    );
  }
  if (params.armadaLabel) {
    lines.push(`🚚 *Armada*: ${params.armadaLabel}`);
  }

  lines.push(
    ``,
    `💰 *Total Tagihan*: Rp ${params.nominal.toLocaleString("id-ID")} (${
      params.statusBayar === "lunas" ? "Lunas" : "Bayar di Tempat / COD"
    })`
  );

  if (params.trackingUrl) {
    lines.push(``, `Pantau status armada secara langsung di:`, `🌐 ${params.trackingUrl}`);
  }

  lines.push(``, `Terima kasih telah menggunakan layanan *${brand}*. 🙏`);

  return {
    judul: `Update Penugasan Pickup ${params.noOrder}`,
    pesan: lines.join("\n"),
  };
}

/** Sanitasi sel CSV agar aman dari CSV/Excel formula injection (=, +, -, @). */
export function csvEscape(value: string | number | null | undefined): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@]/.test(s)) {
    s = "'" + s;
  }
  if (/[",\n;\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

