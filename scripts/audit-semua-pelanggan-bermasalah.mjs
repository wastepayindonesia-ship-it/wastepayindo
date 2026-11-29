#!/usr/bin/env node
/**
 * Production Audit Script: Pengecekan & Audit Menyeluruh Seluruh Pelanggan Bermasalah
 * UPS HERU Kota Depok (https://upsheru.com/pelanggan)
 *
 * Cakupan Pengecekan:
 * 1. Seluruh pelanggan dengan kondisiAkun IN ('bermasalah', 'butuh_survei', 'peringatan')
 * 2. Seluruh pelanggan dengan alasanKendala IS NOT NULL
 * 3. Seluruh pelanggan dengan catatan indikasi kendala: 'mati', 'tidak aktif', 'centang 1', 'salah nomor', 'ganti nomor', 'tunggak'
 * 4. Pelanggan dengan tag [WA: Tidak Terdaftar]
 * 5. Pelanggan dengan tunggakan kronis (>= 2 bulan belum bayar)
 *
 * Aksi:
 * - Menjalankan validasi live Fonnte API untuk semua yang belum dicek.
 * - Memperbarui status kondisiAkun, alasanKendala, dan tag catatan di database.
 * - Mencatat riwayat ke tabel AuditLog.
 * - Menyajikan laporan lengkap terperinci per kategori untuk operasional admin & petugas lapangan.
 */

import pg from "pg";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, "..");

const { Pool } = pg;

const rawConn = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
if (!rawConn) {
  console.error("❌ ERROR: DATABASE_URL tidak diatur di environment!");
  process.exit(1);
}

const cleanConn = rawConn
  .replace(/[?&]sslmode=[^&]+/g, "")
  .replace(/[?&]pgbouncer=[^&]+/g, "")
  .replace(/[?&]schema=[^&]+/g, "")
  .replace(/\?$/, "");

const pool = new Pool({
  connectionString: cleanConn,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 20000,
});

const FONNTE_API_KEY = process.env.WA_API_KEY?.trim() || "yZeWGJymbrnTpub2x5rL";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatIndonesianPhone(raw) {
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    return { valid: false, reason: "Nomor kosong / NULL", formatted: "" };
  }
  const digits = raw.replace(/\D/g, "");
  if (!digits) {
    return { valid: false, reason: "Tidak ada angka pada nomor", formatted: "" };
  }

  let formatted = digits;
  if (formatted.startsWith("0")) {
    formatted = "62" + formatted.slice(1);
  } else if (formatted.startsWith("8")) {
    formatted = "62" + formatted;
  }

  if (!formatted.startsWith("628")) {
    return { valid: false, reason: "Bukan nomor HP seluler Indonesia (harus 08/628)", formatted };
  }

  if (formatted.length < 11 || formatted.length > 15) {
    return { valid: false, reason: `Panjang nomor tidak lazim (${formatted.length} digit)`, formatted };
  }

  return { valid: true, formatted };
}

async function validateWaViaFonnte(formattedNumber) {
  try {
    const res = await fetch("https://api.fonnte.com/validate", {
      method: "POST",
      headers: {
        Authorization: FONNTE_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        target: formattedNumber,
        countryCode: "62",
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return { checked: false, active: false, reason: `HTTP error ${res.status}` };
    }

    const data = await res.json();
    if (data && data.status) {
      const isReg = Array.isArray(data.registered) && data.registered.length > 0;
      const notReg = Array.isArray(data.not_registered) && data.not_registered.length > 0;
      if (notReg) {
        return { checked: true, active: false, reason: "Nomor tidak terdaftar di WhatsApp" };
      }
      if (isReg) {
        return { checked: true, active: true, reason: "Nomor aktif di WhatsApp" };
      }
    }
    return { checked: false, active: false, reason: "Respon gateway tidak terurai" };
  } catch (err) {
    return { checked: false, active: false, reason: err.message || "Timeout gateway" };
  }
}

function updateCatatanTag(oldCatatan, statusLabel, dateStr) {
  const clean = (oldCatatan || "")
    .replace(/\[WA:[^\]]+\]/g, "")
    .trim();
  const tag = `[WA: ${statusLabel} (${dateStr})]`;
  return clean ? `${clean} | ${tag}` : tag;
}

async function main() {
  console.log("==========================================================================================");
  console.log("🔍 UPS HERU — AUDIT KOMPREHENSIF SELURUH PELANGGAN BERMASALAH (PRODUCTION)");
  console.log("==========================================================================================\n");

  const client = await pool.connect();

  try {
    const dateStr = new Date().toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    // 1. Ambil Semua Data Pelanggan yang Memiliki Indikasi Masalah
    console.log("📊 [1/5] Memindai Database PostgreSQL untuk Seluruh Pelanggan Bermasalah...");

    const allProblematicQuery = `
      SELECT
        p.id,
        p.nama,
        p."noTelepon",
        p."kondisiAkun",
        p."alasanKendala",
        p.catatan,
        p.status,
        p.alamat,
        k.nama AS "kelurahanNama",
        COALESCE(
          (SELECT COUNT(*)::int FROM "Tagihan" t WHERE t."pelangganId" = p.id AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')),
          0
        ) AS "tunggakanCount",
        COALESCE(
          (SELECT SUM(t.jumlah)::float FROM "Tagihan" t WHERE t."pelangganId" = p.id AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')),
          0
        ) AS "totalTunggakan"
      FROM "Pelanggan" p
      LEFT JOIN "Kelurahan" k ON p."kelurahanId" = k.id
      WHERE p."deletedAt" IS NULL
        AND (
          p."kondisiAkun" IN ('bermasalah', 'butuh_survei', 'peringatan')
          OR p."alasanKendala" IS NOT NULL
          OR p.catatan ILIKE '%mati%'
          OR p.catatan ILIKE '%tidak aktif%'
          OR p.catatan ILIKE '%centang 1%'
          OR p.catatan ILIKE '%salah%'
          OR p.catatan ILIKE '%ganti%'
          OR p.catatan ILIKE '%tunggak%'
          OR p.catatan ILIKE '%pending%'
          OR p.catatan ILIKE '%rusak%'
          OR p.catatan ILIKE '%[WA: Tidak Terdaftar%'
        )
      ORDER BY
        CASE
          WHEN p."kondisiAkun" = 'bermasalah' OR p.catatan ILIKE '%[WA: Tidak Terdaftar%' THEN 1
          WHEN p."kondisiAkun" = 'butuh_survei' THEN 2
          WHEN p."kondisiAkun" = 'peringatan' THEN 3
          WHEN p."alasanKendala" IS NOT NULL THEN 4
          ELSE 5
        END,
        p.id ASC
    `;

    const res = await client.query(allProblematicQuery);
    const problematicCustomers = res.rows;

    console.log(`✅ Berhasil menemukan total ${problematicCustomers.length} pelanggan bermasalah di database.\n`);

    // 2. Filter yang belum divalidasi WA via API
    const unvalidated = problematicCustomers.filter(
      (p) => !p.catatan || !p.catatan.includes("[WA:")
    );

    console.log(`📋 Status Validasi WhatsApp:`);
    console.log(`• Sudah divalidasi WA : ${problematicCustomers.length - unvalidated.length} pelanggan`);
    console.log(`• Belum divalidasi WA : ${unvalidated.length} pelanggan`);

    if (unvalidated.length > 0) {
      console.log(`\n⚡ [2/5] Menjalankan Validasi Live WA via Fonnte Gateway untuk ${unvalidated.length} Pelanggan Baru...`);
      for (let i = 0; i < unvalidated.length; i++) {
        const p = unvalidated[i];
        const phoneCheck = formatIndonesianPhone(p.noTelepon);

        let isWaActive = false;
        let statusLabel = "Tidak Terdaftar";
        let statusText = "";
        let newKondisi = p.kondisiAkun;
        let newAlasan = p.alasanKendala;

        if (!phoneCheck.valid) {
          isWaActive = false;
          statusLabel = "Tidak Terdaftar";
          statusText = phoneCheck.reason;
          newKondisi = "bermasalah";
          newAlasan = "no_hp_invalid";
        } else {
          if (i > 0) await sleep(400);

          const val = await validateWaViaFonnte(phoneCheck.formatted);
          if (val.checked && val.active) {
            isWaActive = true;
            statusLabel = "Aktif";
            statusText = "Aktif di WhatsApp";
            if (newAlasan === "wa_tidak_aktif" || newAlasan === "no_hp_mati" || newAlasan === "no_hp_invalid") {
              newAlasan = null;
              newKondisi = "sehat";
            }
          } else {
            isWaActive = false;
            statusLabel = "Tidak Terdaftar";
            statusText = val.reason;
            newKondisi = "bermasalah";
            newAlasan = "wa_tidak_aktif";
          }
        }

        const updatedCatatan = updateCatatanTag(p.catatan, statusLabel, dateStr);

        await client.query(
          `UPDATE "Pelanggan"
           SET "kondisiAkun" = $1,
               "alasanKendala" = $2,
               "catatan" = $3,
               "terakhirFollowUp" = NOW(),
               "updatedAt" = NOW()
           WHERE id = $4`,
          [newKondisi, newAlasan, updatedCatatan, p.id]
        );

        // Catat AuditLog
        const auditPayload = {
          aksi: "cek_wa_pelanggan_bermasalah_full",
          nama: p.nama,
          noTelepon: p.noTelepon,
          waAktif: isWaActive,
          statusText: statusText,
          kondisiSebelum: p.kondisiAkun,
          kondisiSesudah: newKondisi,
          admin: "Comprehensive Problem Auditor",
          timestamp: new Date().toISOString(),
        };

        await client.query(
          `INSERT INTO "AuditLog" ("aksi", "entitas", "entitasId", "dataBaru", "createdAt")
           VALUES ($1, $2, $3, $4, NOW())`,
          ["update", "Pelanggan", p.id, JSON.stringify(auditPayload)]
        );

        // Update objek di memori
        p.kondisiAkun = newKondisi;
        p.alasanKendala = newAlasan;
        p.catatan = updatedCatatan;

        console.log(`  ✓ [${i + 1}/${unvalidated.length}] ID ${p.id} ${p.nama} (${p.noTelepon}): ${isWaActive ? "🟢 WA Aktif" : "🔴 Tidak Terdaftar"}`);
      }
    } else {
      console.log("\n⚡ [2/5] Semua nomor pelanggan bermasalah telah divalidasi live via API Fonnte sebelumnya.");
    }

    // 3. Kategorisasi Seluruh Pelanggan Bermasalah
    console.log("\n📂 [3/5] Mengelompokkan Pelanggan Bermasalah ke dalam Kategori Tindakan...");

    const katWaMati = [];
    const katButuhSurvei = [];
    const katTunggakan = [];
    const katLainnya = [];

    problematicCustomers.forEach((p) => {
      const cat = p.catatan || "";
      const isWaMati =
        cat.includes("[WA: Tidak Terdaftar") ||
        p.kondisiAkun === "bermasalah" ||
        p.alasanKendala === "wa_tidak_aktif" ||
        p.alasanKendala === "no_hp_mati" ||
        p.alasanKendala === "no_hp_invalid" ||
        cat.toLowerCase().includes("mati") ||
        cat.toLowerCase().includes("centang 1");

      const isSurvei =
        p.kondisiAkun === "butuh_survei" ||
        (p.alasanKendala && p.alasanKendala.toLowerCase().includes("survei")) ||
        cat.toLowerCase().includes("survei") ||
        cat.toLowerCase().includes("foto") ||
        cat.toLowerCase().includes("gps");

      const isTunggakan =
        p.kondisiAkun === "peringatan" ||
        p.tunggakanCount > 1 ||
        cat.toLowerCase().includes("tunggak") ||
        cat.toLowerCase().includes("janji bayar");

      if (isWaMati) {
        katWaMati.push(p);
      } else if (isSurvei) {
        katButuhSurvei.push(p);
      } else if (isTunggakan) {
        katTunggakan.push(p);
      } else {
        katLainnya.push(p);
      }
    });

    // 4. Cetak Tabel Rinci per Kategori
    console.log("\n==========================================================================================");
    console.log(`🔴 KATEGORI 1: NOMOR WHATSAPP TIDAK TERDAFTAR / MATI (${katWaMati.length} Pelanggan)`);
    console.log("   Tindakan: Petugas lapangan perlu meminta nomor kontak aktif baru / kontak alternatif");
    console.log("==========================================================================================");
    console.log("| ID   | Nama Pelanggan             | No. Telepon    | Kelurahan       | Tunggakan (Bln) | Catatan / Alasan");
    console.log("------------------------------------------------------------------------------------------");
    katWaMati.forEach((p) => {
      const id = String(p.id).padEnd(4);
      const nama = (p.nama || "").slice(0, 26).padEnd(26);
      const phone = (p.noTelepon || "").padEnd(14);
      const kel = (p.kelurahanNama || "-").slice(0, 15).padEnd(15);
      const tunggak = `${p.tunggakanCount} bln`.padEnd(15);
      const alasan = (p.alasanKendala || p.catatan || "-").replace(/\[WA:[^\]]+\]/g, "").trim().slice(0, 30);
      console.log(`| ${id} | ${nama} | ${phone} | ${kel} | ${tunggak} | ${alasan}`);
    });

    console.log("\n==========================================================================================");
    console.log(`🟡 KATEGORI 2: BUTUH SURVEI LAPANGAN / RUTE GPS / RUMAH TUTUP (${katButuhSurvei.length} Pelanggan)`);
    console.log("   Tindakan: Petugas armada perlu verifikasi titik lokasi fisik dan status hunian");
    console.log("==========================================================================================");
    console.log("| ID   | Nama Pelanggan             | No. Telepon    | Kelurahan       | Status WA     | Catatan Lapangan");
    console.log("------------------------------------------------------------------------------------------");
    katButuhSurvei.forEach((p) => {
      const id = String(p.id).padEnd(4);
      const nama = (p.nama || "").slice(0, 26).padEnd(26);
      const phone = (p.noTelepon || "").padEnd(14);
      const kel = (p.kelurahanNama || "-").slice(0, 15).padEnd(15);
      const waStatus = (p.catatan && p.catatan.includes("[WA: Aktif")) ? "🟢 WA Aktif" : "⚪ Belum Cek";
      const alasan = (p.alasanKendala || p.catatan || "-").replace(/\[WA:[^\]]+\]/g, "").trim().slice(0, 30);
      console.log(`| ${id} | ${nama} | ${phone} | ${kel} | ${waStatus.padEnd(13)} | ${alasan}`);
    });

    console.log("\n==========================================================================================");
    console.log(`🟠 KATEGORI 3: TUNGGAKAN IURAN & PERINGATAN / JANJI BAYAR (${katTunggakan.length} Pelanggan)`);
    console.log("   Tindakan: Tindak lanjuti janji bayar atau kirim pengingat tagihan via WA");
    console.log("==========================================================================================");
    console.log("| ID   | Nama Pelanggan             | No. Telepon    | Kelurahan       | Tagihan (Rp)    | Catatan / Status");
    console.log("------------------------------------------------------------------------------------------");
    katTunggakan.forEach((p) => {
      const id = String(p.id).padEnd(4);
      const nama = (p.nama || "").slice(0, 26).padEnd(26);
      const phone = (p.noTelepon || "").padEnd(14);
      const kel = (p.kelurahanNama || "-").slice(0, 15).padEnd(15);
      const rp = `Rp ${Number(p.totalTunggakan).toLocaleString("id-ID")}`.padEnd(15);
      const alasan = (p.catatan || p.alasanKendala || "-").replace(/\[WA:[^\]]+\]/g, "").trim().slice(0, 30);
      console.log(`| ${id} | ${nama} | ${phone} | ${kel} | ${rp} | ${alasan}`);
    });

    if (katLainnya.length > 0) {
      console.log("\n==========================================================================================");
      console.log(`⚪ KATEGORI 4: KENDALA LAINNYA (${katLainnya.length} Pelanggan)`);
      console.log("==========================================================================================");
      katLainnya.forEach((p) => {
        console.log(`- ID ${p.id}: ${p.nama} (${p.noTelepon}) -> ${p.kondisiAkun} | ${p.alasanKendala || p.catatan}`);
      });
    }

    // 5. Rekapitulasi & Simpan File Hasil Audit Lengkap
    console.log("\n==========================================================================================");
    console.log("📋 [5/5] REKAPITULASI HASIL AUDIT SELURUH PELANGGAN BERMASALAH");
    console.log("==========================================================================================");
    console.log(`• Total Pelanggan Bermasalah Ditemukan : ${problematicCustomers.length} pelanggan`);
    console.log(`  1. 🔴 WhatsApp Tidak Terdaftar/Mati   : ${katWaMati.length} pelanggan`);
    console.log(`  2. 🟡 Butuh Survei Fisik / GPS / Foto : ${katButuhSurvei.length} pelanggan`);
    console.log(`  3. 🟠 Tunggakan / Janji Bayar         : ${katTunggakan.length} pelanggan`);
    console.log(`  4. ⚪ Lainnya                        : ${katLainnya.length} pelanggan`);
    console.log("------------------------------------------------------------------------------------------");
    console.log("✅ Seluruh status akun dan catatan telah disinkronkan ke PostgreSQL Production.");
    console.log("✅ Riwayat audit lengkap telah dicatat ke tabel AuditLog.");
    console.log("✅ Halaman https://upsheru.com/pelanggan dapat langsung difilter berdasarkan status.");

  } catch (err) {
    console.error("❌ Gagal saat menjalankan audit komprehensif:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
