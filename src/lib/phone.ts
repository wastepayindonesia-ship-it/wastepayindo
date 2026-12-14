/**
 * Normalisasi nomor telepon Indonesia (SEC-09).
 *
 * Sebelumnya login memakai `noTelepon: { contains: digits }`, artinya pencarian
 * sebagian. Itu bermasalah:
 *  - `0812` bisa cocok dengan banyak akun → akun pertama dipilih diam-diam.
 *  - Nomor yang tersimpan dalam format berbeda (`+62`, `62`, `0812`, spasi,
 *    tanda hubung) tidak cocok secara konsisten.
 *  - `contains` tidak dapat memakai index dan rawan salah-akun.
 *
 * Helper ini menghasilkan bentuk kanonik `62xxxxxxxxxx` dan daftar varian
 * penulisan yang lazim, supaya login dapat memakai **exact match** pada
 * beberapa varian sekaligus.
 */

/** Buang semua non-digit dan normalisasi prefix Indonesia ke `62`. */
export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return "";
  let clean = String(raw).replace(/\D/g, "");
  if (!clean) return "";
  if (clean.startsWith("0")) clean = "62" + clean.slice(1);
  else if (clean.startsWith("8")) clean = "62" + clean;
  return clean;
}

/**
 * Varian penulisan yang mungkin tersimpan di database untuk nomor yang sama.
 * Dipakai sebagai `IN (...)` agar tetap exact match tanpa `contains`.
 */
export function phoneVariants(raw: string | null | undefined): string[] {
  const canonical = normalizePhone(raw);
  if (!canonical) return [];
  const variants = new Set<string>([canonical]);
  if (canonical.startsWith("62")) {
    const local = canonical.slice(2);
    variants.add("0" + local);
    variants.add("+" + canonical);
    variants.add(local);
  }
  return [...variants].filter(Boolean);
}

/** Nomor valid untuk login: kanonik 62 + 9–14 digit total. */
export function isValidPhoneIdentifier(raw: string): boolean {
  const canonical = normalizePhone(raw);
  return /^62\d{8,13}$/.test(canonical);
}
