export interface PetugasItem {
  id: number;
  nama: string;
  noTelepon?: string | null;
  aktif?: boolean;
  jabatan?: string | null;
}

export interface KendaraanItem {
  id: number;
  nama: string;
  platNomor: string | null;
  jenis: string;
  petugas?: { id: number; nama: string } | null;
}

export interface KategoriPickup {
  id: number;
  kode: string;
  nama: string;
  satuanMuatan: string;
  tarifDasar: number;
  tarifPerUnit: number | null;
}

export interface PesananPickup {
  id: number;
  noOrder: string;
  namaPemesan: string;
  noTelepon: string;
  alamat: string;
  patokan: string | null;
  kelurahan: string | null;
  kecamatan: string | null;
  latitude: number | null;
  longitude: number | null;
  estimasiMuatan: string;
  fotoSampah: string | null;
  tanggalJemput: string;
  waktuJemput: string | null;
  estimasiBiaya: number;
  biayaFinal: number | null;
  biayaTambahan?: number;
  diskon?: number;
  alasanPenyesuaianHarga?: string | null;
  metodeBayar: string;
  metodeBayarAktual?: string | null;
  statusBayar: string;
  setoranStatus?: string;
  jumlahDibayar?: number | null;
  kembalian?: number | null;
  buktiBayar: string | null;
  verifiedPaymentAt?: string | null;
  cashSettledAt?: string | null;
  status: string;
  catatanPetugas: string | null;
  fotoSelesai: string | null;
  lastForwardedAt?: string | null;
  lastForwardedTo?: string | null;
  petugasId: number | null;
  kendaraanId: number | null;
  createdAt: string;
  kategoriPickup: KategoriPickup;
  petugas: { id: number; nama: string; noTelepon?: string | null } | null;
  kendaraan: { id: number; nama: string; platNomor: string | null; jenis: string } | null;
}
