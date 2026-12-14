// Label & warna status komplain — dipakai MapView (marker) & PetaMap (panel).
export const KOMPLAIN_LABEL: Record<string, string> = {
  tidak_diangkut: "Sampah tidak diangkut",
  sampah_menumpuk: "Sampah menumpuk",
  lainnya: "Keluhan lainnya",
};

export const KOMPLAIN_WARNA: Record<string, string> = {
  baru: "#ff5c5c",
  proses: "#f5a524",
  // Alias legacy: data lama masih menyimpan "diproses".
  diproses: "#f5a524",
  selesai: "#b7e13c",
};
