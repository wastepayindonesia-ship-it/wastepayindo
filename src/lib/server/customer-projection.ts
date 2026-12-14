import type { Prisma } from "@prisma/client";

// Explicitly enumerate the administrative customer record. Do not add new
// database columns here without reviewing their permission and consumers.
export const customerAdministrativeFields = {
  id: true, nama: true, noTelepon: true, kategori: true, alamat: true,
  rtRw: true, kodePelanggan: true, fotoRumah: true, patokanLokasi: true,
  latitude: true, longitude: true, koordinatSumber: true, koordinatAkurasi: true,
  penanggungjawab: true, referal: true, customTarif: true, status: true, catatan: true,
  houseId: true, skemaBayar: true, indukKolektifId: true, namaGrupKolektif: true,
  kondisiAkun: true, alasanKendala: true, terakhirFollowUp: true,
  sumberAkuisisi: true, komisiRate: true, wilayahId: true, kelurahanId: true,
  paketId: true, createdAt: true, updatedAt: true,
} satisfies Prisma.PelangganSelect;
