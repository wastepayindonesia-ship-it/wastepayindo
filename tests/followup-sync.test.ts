import { describe, expect, it } from "vitest";
import {
  buildPhoneVariants,
  deriveLiveUpdateFromPelanggan,
  evaluateFollowupHealth,
  isPhoneBasedKode,
  mapFollowupStatusToDbUpdate,
  normalizeFollowupPhone,
  type ExistingPelangganSnapshot,
  type PelangganDbForFollowup,
} from "../src/lib/followup-sync";
import { getWaStatusInfo } from "../src/lib/pelanggan-status";

function makeSnapshot(overrides: Partial<ExistingPelangganSnapshot> = {}): ExistingPelangganSnapshot {
  return {
    id: 185,
    noTelepon: "628787880606",
    kodePelanggan: "628787880606",
    status: "aktif",
    kondisiAkun: "bermasalah",
    alasanKendala: "wa_tidak_aktif",
    catatan: "Pelanggan lama | [WA: Tidak Terdaftar (29 Nov 2026)]",
    terakhirFollowUp: null,
    latitude: -6.44,
    longitude: 106.83,
    ...overrides,
  };
}

describe("followup-sync helpers", () => {
  it("normalizes phone numbers and generates search variants", () => {
    expect(normalizeFollowupPhone("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeFollowupPhone("+62 812 3456 7890")).toBe("6281234567890");
    const variants = buildPhoneVariants("081234567890");
    expect(variants).toContain("081234567890");
    expect(variants).toContain("6281234567890");
    expect(variants).toContain("+6281234567890");
  });

  it("maps status 'nomor_baru' to sehat, strips old WA mati tag, and normalizes new phone", () => {
    const now = new Date("2026-12-03T08:00:00.000Z");
    const existing = makeSnapshot();
    const res = mapFollowupStatusToDbUpdate(
      existing,
      {
        status: "nomor_baru",
        note: "Dapat nomor baru dari tetangga",
        isDone: true,
        edit: { phone: "081299988877" },
      },
      now
    );

    expect(res.updateData.kondisiAkun).toBe("sehat");
    expect(res.updateData.alasanKendala).toBeNull();
    expect(res.normalizedNewPhone).toBe("6281299988877");
    expect(String(res.updateData.catatan)).not.toContain("WA: Tidak Terdaftar");
    expect(String(res.updateData.catatan)).toContain("No WA Baru Lapangan");
    expect(String(res.updateData.catatan)).toContain("Dapat nomor baru dari tetangga");

    const waAfter = getWaStatusInfo({
      noTelepon: res.normalizedNewPhone,
      kondisiAkun: String(res.updateData.kondisiAkun),
      alasanKendala: res.updateData.alasanKendala as string | null,
      catatan: String(res.updateData.catatan),
    });
    expect(waAfter.status).toBe("belum_dicek");
  });

  it("maps status 'survei' (terverifikasi) to sehat and appends Rute Terverifikasi tag", () => {
    const now = new Date("2026-12-03T08:00:00.000Z");
    const existing = makeSnapshot({
      kondisiAkun: "butuh_survei",
      alasanKendala: "Perlu survei fisik lapangan",
      catatan: "[WA: Aktif (29 Nov 2026)]",
    });
    const res = mapFollowupStatusToDbUpdate(
      existing,
      {
        status: "survei",
        note: "Tong sampah di depan pagar",
        isDone: true,
        edit: { coords: "-6.441234, 106.835678" },
      },
      now
    );

    expect(res.updateData.kondisiAkun).toBe("sehat");
    expect(res.updateData.alasanKendala).toBeNull();
    expect(res.updateData.latitude).toBeCloseTo(-6.441234, 5);
    expect(res.updateData.longitude).toBeCloseTo(106.835678, 5);
    expect(res.updateData.koordinatSumber).toBe("gps_perangkat");
    expect(String(res.updateData.catatan)).toContain("[Rute Terverifikasi");
  });

  it("maps status 'tolak' to nonaktif status and bermasalah condition", () => {
    const existing = makeSnapshot({ catatan: "" });
    const res = mapFollowupStatusToDbUpdate(existing, {
      status: "tolak",
      note: "Pakai gerobak RT",
      isDone: true,
    });

    expect(res.updateData.status).toBe("nonaktif");
    expect(res.updateData.kondisiAkun).toBe("bermasalah");
    expect(res.updateData.alasanKendala).toBe("Menolak: Pakai gerobak RT");
  });

  it("maps 'janji', 'salah', 'lunas', and reopening isDone=false accurately", () => {
    const existing = makeSnapshot({ catatan: "" });

    const janji = mapFollowupStatusToDbUpdate(existing, { status: "janji", note: "Bayar tgl 5", isDone: true });
    expect(janji.updateData.kondisiAkun).toBe("peringatan");
    expect(janji.updateData.alasanKendala).toBe("Janji: Bayar tgl 5");

    const salah = mapFollowupStatusToDbUpdate(existing, { status: "salah", note: "Rumah kosong", isDone: true });
    expect(salah.updateData.kondisiAkun).toBe("bermasalah");
    expect(salah.updateData.alasanKendala).toBe("Tutup/Pindah: Rumah kosong");

    const lunas = mapFollowupStatusToDbUpdate(existing, { status: "lunas", isDone: true });
    expect(lunas.updateData.kondisiAkun).toBe("sehat");
    expect(lunas.updateData.alasanKendala).toBeNull();
    expect(String(lunas.updateData.catatan)).toContain("Lunas Tunai Lapangan");

    const reopened = mapFollowupStatusToDbUpdate(
      makeSnapshot({ kondisiAkun: "sehat", alasanKendala: null }),
      { status: "", isDone: false }
    );
    expect(reopened.updateData.kondisiAkun).toBe("butuh_survei");
  });

  it("detects phone-based kodePelanggan vs generated kelurahan code", () => {
    expect(isPhoneBasedKode("6281234567890", "6281234567890")).toBe(true);
    expect(isPhoneBasedKode("081234567890", "6281234567890")).toBe(true);
    expect(isPhoneBasedKode("KAL-8F3K2P", "6281234567890")).toBe(false);
  });

  it("rejects 'nomor_baru' with invalid phone without marking pelanggan sehat", () => {
    const existing = makeSnapshot();
    const res = mapFollowupStatusToDbUpdate(existing, {
      status: "nomor_baru",
      note: "belum ada",
      isDone: true,
      edit: { phone: "0812-34" },
    });

    expect(res.invalidNewPhone).toBe(true);
    expect(res.normalizedNewPhone).toBeUndefined();
    expect(res.updateData.kondisiAkun).toBeUndefined();
    expect(res.updateData.catatan).not.toContain("No WA Baru Lapangan");
  });

  it("derives live state from PostgreSQL when admin updates Pelanggan directly with field tags", () => {
    const dbUpdatedAt = new Date("2026-12-03T10:00:00.000Z");
    const derived = deriveLiveUpdateFromPelanggan(
      {
        status: "aktif",
        kondisiAkun: "sehat",
        alasanKendala: null,
        catatan: "[No WA Baru Lapangan (03 Des 2026)] | [WA: Aktif (03 Des 2026)]",
        noTelepon: "6281299988877",
        latitude: -6.44,
        longitude: 106.83,
        terakhirFollowUp: dbUpdatedAt,
        updatedAt: dbUpdatedAt,
      },
      {
        status: "janji",
        isDone: true,
        updatedAt: "2026-12-01T10:00:00.000Z",
      }
    );

    expect(derived?.isDone).toBe(true);
    expect(derived?.status).toBe("nomor_baru");
    expect(derived?.edit?.phone).toBe("6281299988877");
  });

  it("does not falsely mark customer as done when cek-wa sets terakhirFollowUp + [WA: Aktif]", () => {
    const derived = deriveLiveUpdateFromPelanggan({
      status: "aktif",
      kondisiAkun: "sehat",
      alasanKendala: null,
      catatan: "[WA: Aktif (29 Nov 2026)] | Nunggak 2 bln",
      noTelepon: "6285840146568",
      latitude: -6.44,
      longitude: 106.83,
      terakhirFollowUp: new Date("2026-12-03T08:00:00.000Z"),
      updatedAt: new Date("2026-12-03T08:00:00.000Z"),
    });

    expect(derived).toBeUndefined();
  });

  it("reopens customer when DB kondisiAkun is reset to butuh_survei after file update", () => {
    const derived = deriveLiveUpdateFromPelanggan(
      {
        status: "aktif",
        kondisiAkun: "butuh_survei",
        alasanKendala: "Perlu cek ulang",
        catatan: "",
        noTelepon: "6285840146568",
        latitude: -6.44,
        longitude: 106.83,
        terakhirFollowUp: new Date("2026-12-03T11:00:00.000Z"),
        updatedAt: new Date("2026-12-03T11:00:00.000Z"),
      },
      {
        status: "survei",
        isDone: true,
        updatedAt: "2026-12-03T08:00:00.000Z",
      }
    );

    expect(derived?.isDone).toBe(false);
    expect(derived?.status).toBe("");
  });

  it("propagates admin dashboard edits when updatedAt > terakhirFollowUp === fileTs", () => {
    const t1 = new Date("2026-12-03T08:00:00.000Z");
    const t2 = new Date("2026-12-03T12:00:00.000Z");
    const derived = deriveLiveUpdateFromPelanggan(
      {
        status: "nonaktif",
        kondisiAkun: "bermasalah",
        alasanKendala: "Dinonaktifkan admin",
        catatan: "",
        noTelepon: "6285840146568",
        latitude: -6.44,
        longitude: 106.83,
        terakhirFollowUp: t1,
        updatedAt: t2,
      },
      {
        status: "janji",
        isDone: true,
        updatedAt: t1.toISOString(),
      }
    );

    expect(derived?.status).toBe("tolak");
    expect(derived?.isDone).toBe(true);
    expect(derived?.note).toBe("Dinonaktifkan admin");
  });

  it("restores active status when reopening a previously rejected (tolak) customer", () => {
    const existing = makeSnapshot({
      status: "nonaktif",
      kondisiAkun: "bermasalah",
      alasanKendala: "Menolak berlangganan",
    });
    const res = mapFollowupStatusToDbUpdate(existing, {
      status: "",
      isDone: false,
    });

    expect(res.updateData.status).toBe("aktif");
    expect(res.updateData.kondisiAkun).toBe("butuh_survei");
  });

  it("strips old WA Aktif tag when nomor_baru changes to an unverified new phone", () => {
    const existing = makeSnapshot({
      noTelepon: "628111111111",
      catatan: "Pelanggan lama | [WA: Aktif (29 Nov 2026)]",
    });
    const res = mapFollowupStatusToDbUpdate(existing, {
      status: "nomor_baru",
      isDone: true,
      edit: { phone: "081299988877" },
    });

    expect(res.normalizedNewPhone).toBe("6281299988877");
    expect(String(res.updateData.catatan)).not.toContain("WA: Aktif");
    expect(String(res.updateData.catatan)).toContain("No WA Baru Lapangan");
  });

  it("persists fotoRumah and GPS accuracy when submitted via followup payload", () => {
    const existing = makeSnapshot({ fotoRumah: null, latitude: null, longitude: null });
    const res = mapFollowupStatusToDbUpdate(
      existing,
      {
        status: "survei",
        isDone: true,
        edit: {
          coords: "-6.440123, 106.835456",
          accuracy: 8,
        },
      },
      new Date("2026-12-03T09:00:00.000Z"),
      "/uploads/tenants/tenant-pilot-upsheru/pelanggan/foto_test.jpg"
    );

    expect(res.updateData.fotoRumah).toBe("/uploads/tenants/tenant-pilot-upsheru/pelanggan/foto_test.jpg");
    expect(res.updateData.latitude).toBeCloseTo(-6.440123, 5);
    expect(res.updateData.longitude).toBeCloseTo(106.835456, 5);
    expect(res.updateData.koordinatAkurasi).toBe(8);
    expect(res.updateData.koordinatSumber).toBe("gps_perangkat");
  });

  it("evaluates all 4 pillars matching Data Pelanggan health matrix", () => {
    const baseDb: PelangganDbForFollowup = {
      id: 901,
      nama: "Bpk Uji 4 Pilar",
      noTelepon: "6281234567890",
      kodePelanggan: "KAL-TEST01",
      status: "aktif",
      alamat: "Jl Merdeka",
      patokanLokasi: null,
      fotoRumah: null,
      latitude: null,
      longitude: null,
      koordinatAkurasi: null,
      koordinatSumber: null,
      skemaBayar: "mandiri",
      kondisiAkun: "sehat",
      alasanKendala: null,
      catatan: "[WA: Tidak Terdaftar (03 Des 2026)]",
      terakhirFollowUp: null,
      updatedAt: new Date("2026-12-03T09:00:00.000Z"),
      kelurahan: { nama: "Kalibaru" },
      _count: { tagihan: 2, pembayaran: 0 },
      tagihan: [{ jumlah: 50000 }, { jumlah: 50000 }],
    };

    const health = evaluateFollowupHealth(baseDb);
    expect(health.hasWaMati).toBe(true);
    expect(health.needsGps).toBe(true);
    expect(health.needsFoto).toBe(true);
    expect(health.hasTunggakan).toBe(true);
    expect(health.tunggakanBulan).toBe(2);
    expect(health.nominal).toBe(100000);
    expect(health.matrix.isBermasalah).toBe(true);
    expect(health.catCode).toBe("wa_mati");
  });

  it("normalizes valid phones and rejects numbers shorter than 9 or longer than 15 digits", () => {
    expect(normalizeFollowupPhone("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeFollowupPhone("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizeFollowupPhone("08123")).toBe("");
    expect(normalizeFollowupPhone("628123456789012345")).toBe("");
  });

  it("rejects zero-island (0, 0) and malformed decimal coordinates without mutating DB coords", () => {
    const existing = makeSnapshot({ latitude: -6.44, longitude: 106.83 });

    const zeroRes = mapFollowupStatusToDbUpdate(existing, {
      status: "survei",
      isDone: true,
      edit: { coords: "0, 0" },
    });
    expect(zeroRes.updateData.latitude).toBeUndefined();
    expect(zeroRes.updateData.longitude).toBeUndefined();
    expect(zeroRes.updateData.koordinatSumber).toBeUndefined();

    const malformedRes = mapFollowupStatusToDbUpdate(existing, {
      status: "survei",
      isDone: true,
      edit: { coords: "-6.44abc, 106.83" },
    });
    expect(malformedRes.updateData.latitude).toBeUndefined();
    expect(malformedRes.updateData.longitude).toBeUndefined();
    expect(malformedRes.updateData.koordinatSumber).toBeUndefined();
  });

  it("preserves existing perkiraan koordinatSumber when unchanged coords are submitted without GPS accuracy", () => {
    const existing = makeSnapshot({
      latitude: -6.4401,
      longitude: 106.8355,
      koordinatSumber: "perkiraan_rw",
      koordinatAkurasi: 250,
    });
    const res = mapFollowupStatusToDbUpdate(existing, {
      status: "janji",
      isDone: true,
      edit: { coords: "-6.440100, 106.835500" },
    });

    expect(res.updateData.latitude).toBeUndefined();
    expect(res.updateData.longitude).toBeUndefined();
    expect(res.updateData.koordinatSumber).toBeUndefined();
    expect(res.updateData.koordinatAkurasi).toBeUndefined();
  });

  it("strips old WA status tags when a new phone is supplied even with status survei", () => {
    const existing = makeSnapshot({
      noTelepon: "628111111111",
      catatan: "Pelanggan | [WA: Tidak Terdaftar (01 Des 2026)]",
    });
    const res = mapFollowupStatusToDbUpdate(existing, {
      status: "survei",
      isDone: true,
      edit: { phone: "081299988877" },
    });

    expect(res.invalidNewPhone).toBeFalsy();
    expect(res.normalizedNewPhone).toBe("6281299988877");
    expect(String(res.updateData.catatan)).not.toContain("WA: Tidak Terdaftar");
    expect(String(res.updateData.catatan)).toContain("No WA Baru Lapangan");
    expect(String(res.updateData.catatan)).toContain("Rute Terverifikasi");
  });

  it("preserves wa_tidak_aktif marker when survei (GPS/foto quick-save) is saved without a new phone", () => {
    const existing = makeSnapshot({
      kondisiAkun: "bermasalah",
      alasanKendala: "wa_tidak_aktif",
      catatan: "Alamat butuh validasi",
      latitude: null,
      longitude: null,
    });
    const res = mapFollowupStatusToDbUpdate(existing, {
      status: "survei",
      isDone: true,
      edit: { coords: "-6.441234, 106.834567", accuracy: 12 },
    });

    expect(res.updateData.kondisiAkun).toBe("bermasalah");
    expect(res.updateData.alasanKendala).toBe("wa_tidak_aktif");
    expect(res.updateData.latitude).toBeCloseTo(-6.441234, 5);
  });
});
