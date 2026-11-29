import { describe, expect, it } from "vitest";
import { getRegistrationSourceInfo, getWaStatusInfo } from "../src/lib/pelanggan-status";

describe("pelanggan-status helper unit tests", () => {
  describe("getRegistrationSourceInfo", () => {
    it("mendeteksi pendaftar baru dari form website", () => {
      const res = getRegistrationSourceInfo({
        catatan: "Daftar mandiri via website | Pilihan: Langganan Baru",
      });
      expect(res.source).toBe("pendaftar_baru");
      expect(res.label).toContain("Pendaftar Baru");
      expect(res.isVerified).toBe(true);
    });

    it("mendeteksi update mandiri GPS & foto dari pelanggan lama yang belum diverifikasi", () => {
      const res = getRegistrationSourceInfo({
        catatan: "Pelanggan RT 02 | Update mandiri titik GPS & foto rumah via website (29 Nov 2026)",
      });
      expect(res.source).toBe("update_mandiri");
      expect(res.label).toContain("Update Mandiri");
      expect(res.isVerified).toBe(false);
    });

    it("mendeteksi update mandiri GPS & foto yang sudah diverifikasi rutenya oleh admin", () => {
      const res = getRegistrationSourceInfo({
        catatan: "Update mandiri titik GPS & foto rumah via website (29 Nov 2026) | [Rute Terverifikasi: Admin (29 Nov 2026)]",
      });
      expect(res.source).toBe("update_mandiri");
      expect(res.isVerified).toBe(true);
      expect(res.verifikasiText).toContain("Rute Terverifikasi");
    });

    it("mendeteksi input manual admin jika tidak ada penanda web", () => {
      const res = getRegistrationSourceInfo({
        catatan: "Warga ruko blok A, pembayaran tunai tahunan",
      });
      expect(res.source).toBe("manual");
      expect(res.label).toContain("Manual");
      expect(res.isVerified).toBe(true);
    });
  });

  describe("getWaStatusInfo", () => {
    it("mendeteksi nomor invalid / kosong", () => {
      expect(getWaStatusInfo({ noTelepon: "" }).status).toBe("invalid");
      expect(getWaStatusInfo({ noTelepon: "123" }).status).toBe("invalid");
    });

    it("mendeteksi status WA aktif dari tag catatan", () => {
      const res = getWaStatusInfo({
        noTelepon: "081234567890",
        catatan: "Pelanggan lama | [WA: Aktif (29 Nov 2026)]",
      });
      expect(res.status).toBe("aktif");
      expect(res.label).toBe("WA Aktif");
      expect(res.dateText).toBe("29 Nov 2026");
    });

    it("mendeteksi status WA tidak terdaftar dari tag catatan", () => {
      const res = getWaStatusInfo({
        noTelepon: "081234567890",
        catatan: "[WA: Tidak Terdaftar (29 Nov 2026)]",
      });
      expect(res.status).toBe("tidak_terdaftar");
      expect(res.label).toBe("Tidak Terdaftar");
    });

    it("mendeteksi status WA tidak aktif dari alasanKendala", () => {
      const res = getWaStatusInfo({
        noTelepon: "081234567890",
        alasanKendala: "wa_tidak_aktif",
      });
      expect(res.status).toBe("tidak_terdaftar");
    });

    it("mendeteksi status WA bermasalah dari catatan lapangan mati / centang 1", () => {
      const res = getWaStatusInfo({
        noTelepon: "081234567890",
        kondisiAkun: "bermasalah",
        catatan: "Hubungi gagal terus, centang 1",
      });
      expect(res.status).toBe("tidak_terdaftar");
    });

    it("mengembalikan belum_dicek jika tidak ada riwayat pengecekan", () => {
      const res = getWaStatusInfo({
        noTelepon: "081234567890",
        catatan: "Pelanggan biasa",
      });
      expect(res.status).toBe("belum_dicek");
      expect(res.label).toBe("Belum Dicek");
    });
  });
});
