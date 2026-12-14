// Code is a display/navigation reference, never a customer ID or mutation token.
export function pickupMapReference(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.kodePelanggan !== "string" || !row.kodePelanggan.trim() ||
      typeof row.alamat !== "string" || typeof row.latitude !== "number" ||
      typeof row.longitude !== "number" || !Number.isFinite(row.latitude) ||
      !Number.isFinite(row.longitude) || Math.abs(row.latitude) > 90 || Math.abs(row.longitude) > 180) return null;
  return {
    id: row.kodePelanggan,
    referenceKind: "pickup-code" as const,
    nama: row.kodePelanggan,
    kodePelanggan: row.kodePelanggan,
    alamat: row.alamat,
    lat: row.latitude,
    lng: row.longitude,
    latitude: row.latitude,
    longitude: row.longitude,
    status: typeof row.statusPengangkutan === "string" ? row.statusPengangkutan : "terjadwal",
    statusAngkut: row.statusPengangkutan === "diambil" ? "SELESAI_DIANGKUT" as const : "BELUM_DIANGKUT" as const,
  };
}
