// Presentation only: never infer or recalculate historical attribution/rates.
export function customerAcquisitionLabel(source: string | null | undefined, rate: number | null | undefined): string {
  if (source !== "WASTEPAY" && source !== "MITRA") return "Atribusi tidak tersedia";
  return `${source === "WASTEPAY" ? "WastePay" : "Mitra"} ${rate != null && Number.isFinite(rate) ? `${rate}%` : "—"}`;
}
