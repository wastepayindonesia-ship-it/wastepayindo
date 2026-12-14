/**
 * Aturan domain modul WastePay Perumahan (estate / area / rumah / okupansi).
 *
 * Nilai status disimpan sebagai string pada schema Prisma, sehingga validasi
 * whitelist harus dilakukan di lapisan aplikasi. Tanpa whitelist, nilai bebas
 * dari body request akan lolos ke kolom status dan ikut tersimpan sebagai
 * filter `?status=` pada query berikutnya.
 */

export const ESTATE_STATUSES = ["aktif", "nonaktif", "prospek"] as const;
export type EstateStatus = (typeof ESTATE_STATUSES)[number];

export const HOUSE_STATUSES = ["aktif", "kosong", "nonaktif"] as const;
export type HouseStatus = (typeof HOUSE_STATUSES)[number];

/** Normalisasi status perumahan. Mengembalikan `null` bila tidak diizinkan. */
export function normalizeEstateStatus(value: unknown): EstateStatus | null {
  if (typeof value !== "string") return null;
  const clean = value.trim().toLowerCase();
  return (ESTATE_STATUSES as readonly string[]).includes(clean)
    ? (clean as EstateStatus)
    : null;
}

/** Normalisasi status rumah/unit. Mengembalikan `null` bila tidak diizinkan. */
export function normalizeHouseStatus(value: unknown): HouseStatus | null {
  if (typeof value !== "string") return null;
  const clean = value.trim().toLowerCase();
  return (HOUSE_STATUSES as readonly string[]).includes(clean)
    ? (clean as HouseStatus)
    : null;
}

/** Regex kode perumahan/rumah: 2–32 karakter, huruf/angka/`-`/`_`. */
export const KODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,31}$/;
