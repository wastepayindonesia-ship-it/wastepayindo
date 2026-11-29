#!/usr/bin/env node
/**
 * Production Audit Script: Pengecekan & Validasi Nomor WhatsApp Pelanggan Bermasalah
 * UPS HERU Kota Depok (https://upsheru.com/pelanggan)
 *
 * Script ini:
 * 1. Memeriksa database PostgreSQL production.
 * 2. Mengambil pelanggan bermasalah (kondisiAkun 'bermasalah'/'butuh_survei', alasanKendala ada,
 *    atau catatan lapangan 'mati'/'centang 1'/'tidak aktif').
 * 3. Melakukan validasi live ke server WhatsApp via Fonnte API (https://api.fonnte.com/validate).
 * 4. Memperbarui status kondisiAkun, alasanKendala, dan menambahkan badge [WA: Aktif (tgl)] / [WA: Tidak Terdaftar (tgl)].
 * 5. Mencatat setiap perubahan ke tabel AuditLog.
 */

import pg from "pg";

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
    return { valid: false, reason: "Tidak ada angka pada nomor telepon", formatted: "" };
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
  console.log("======================================================================");
  console.log("🚀 UPS HERU — AUDIT LIVE NOMOR WHATSAPP PELANGGAN (PRODUCTION)");
  console.log("======================================================================\n");

  const client = await pool.connect();

  try {
    // 1. Cek Diagnostik Database
    console.log("📊 [1/4] Menjalankan Pemeriksaan Diagnostik Tabel Pelanggan & AuditLog...");

    const totalPelangganRes = await client.query(
      `SELECT COUNT(*)::int AS total FROM "Pelanggan" WHERE "deletedAt" IS NULL`
    );
    const totalCount = totalPelangganRes.rows[0].total;

    const kondisiCountsRes = await client.query(`
      SELECT COALESCE("kondisiAkun", 'null') AS kondisi, COUNT(*)::int AS count
      FROM "Pelanggan"
      WHERE "deletedAt" IS NULL
      GROUP BY "kondisiAkun"
      ORDER BY count DESC
    `);

    const auditedCountsRes = await client.query(`
      SELECT
        COUNT(*) FILTER (WHERE catatan ILIKE '%[WA: Aktif%')::int AS wa_aktif,
        COUNT(*) FILTER (WHERE catatan ILIKE '%[WA: Tidak Terdaftar%')::int AS wa_mati,
        COUNT(*) FILTER (WHERE catatan NOT ILIKE '%[WA:%' OR catatan IS NULL)::int AS wa_belum_dicek
      FROM "Pelanggan"
      WHERE "deletedAt" IS NULL
    `);

    const auditLogCountRes = await client.query(`
      SELECT COUNT(*)::int AS total
      FROM "AuditLog"
      WHERE "entitas" = 'Pelanggan'
        AND "dataBaru" ILIKE '%cek_wa%'
    `);

    console.log(`• Total Pelanggan Aktif di Database : ${totalCount} pelanggan`);
    console.log("• Distribusi Kondisi Akun           :");
    kondisiCountsRes.rows.forEach((r) => {
      console.log(`   - ${r.kondisi.padEnd(15)} : ${r.count}`);
    });

    const aud = auditedCountsRes.rows[0];
    console.log("• Status Audit WA Saat Ini          :");
    console.log(`   - 🟢 WA Aktif       : ${aud.wa_aktif}`);
    console.log(`   - 🔴 Tidak Terdaftar: ${aud.wa_mati}`);
    console.log(`   - ⚪ Belum Dicek    : ${aud.wa_belum_dicek}`);
    console.log(`• Riwayat di Tabel AuditLog        : ${auditLogCountRes.rows[0].total} entitas tercatat\n`);

    // 2. Ambil Target Pelanggan Bermasalah & Prioritas
    console.log("🔍 [2/4] Menyeleksi Pelanggan Bermasalah / Memerlukan Verifikasi WA...");

    const candidatesRes = await client.query(`
      SELECT id, nama, "noTelepon", "kondisiAkun", "alasanKendala", catatan, status
      FROM "Pelanggan"
      WHERE "deletedAt" IS NULL
        AND (
          "kondisiAkun" IN ('bermasalah', 'butuh_survei')
          OR "alasanKendala" IS NOT NULL
          OR catatan ILIKE '%mati%'
          OR catatan ILIKE '%tidak aktif%'
          OR catatan ILIKE '%centang 1%'
          OR catatan ILIKE '%salah%'
          OR catatan ILIKE '%ganti%'
          OR (catatan NOT ILIKE '%[WA:%' OR catatan IS NULL)
        )
      ORDER BY
        CASE 
          WHEN "kondisiAkun" = 'bermasalah' THEN 1
          WHEN "kondisiAkun" = 'butuh_survei' THEN 2
          WHEN "alasanKendala" IS NOT NULL THEN 3
          WHEN catatan ILIKE '%mati%' OR catatan ILIKE '%centang 1%' THEN 4
          ELSE 5
        END,
        id ASC
      LIMIT 100
    `);

    const candidates = candidatesRes.rows;
    console.log(`Ditemukan ${candidates.length} pelanggan dalam antrean audit batch.\n`);

    if (candidates.length === 0) {
      console.log("✅ Semua pelanggan bermasalah telah diaudit sebelumnya!");
      return;
    }

    // 3. Eksekusi Validasi Live & Update Database
    console.log("⚡ [3/4] Melakukan Validasi Live via Fonnte Gateway & Menulis AuditLog...");
    console.log("------------------------------------------------------------------------------------------------------------------");
    console.log(`| #   | ID   | Nama Pelanggan              | No. Telepon    | Hasil WA           | Status Baru  | Alasan Kendala`);
    console.log("------------------------------------------------------------------------------------------------------------------");

    const dateStr = new Date().toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    let successCount = 0;
    let aktifCount = 0;
    let tidakTerdaftarCount = 0;
    let formatInvalidCount = 0;

    for (let i = 0; i < candidates.length; i++) {
      const p = candidates[i];
      const phoneCheck = formatIndonesianPhone(p.noTelepon);

      let isWaActive = false;
      let statusLabel = "Tidak Terdaftar";
      let statusText = "";
      let newKondisi = p.kondisiAkun;
      let newAlasan = p.alasanKendala;

      if (!phoneCheck.valid) {
        // Format nomor tidak valid
        formatInvalidCount++;
        tidakTerdaftarCount++;
        isWaActive = false;
        statusLabel = "Tidak Terdaftar";
        statusText = phoneCheck.reason;
        newKondisi = "bermasalah";
        newAlasan = "no_hp_invalid";
      } else {
        // Jeda rate-limit
        if (i > 0) await sleep(400);

        const val = await validateWaViaFonnte(phoneCheck.formatted);

        if (val.checked && val.active) {
          aktifCount++;
          isWaActive = true;
          statusLabel = "Aktif";
          statusText = "Aktif di WhatsApp";
          if (newAlasan === "wa_tidak_aktif" || newAlasan === "no_hp_mati" || newAlasan === "no_hp_invalid") {
            newAlasan = null;
            newKondisi = "sehat";
          }
        } else {
          tidakTerdaftarCount++;
          isWaActive = false;
          statusLabel = "Tidak Terdaftar";
          statusText = val.reason;
          newKondisi = "bermasalah";
          newAlasan = "wa_tidak_aktif";
        }
      }

      // Update tabel Pelanggan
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

      // Insert ke tabel AuditLog
      const auditPayload = {
        aksi: "cek_wa_production_batch",
        nama: p.nama,
        noTelepon: p.noTelepon,
        waAktif: isWaActive,
        statusText: statusText,
        kondisiSebelum: p.kondisiAkun,
        kondisiSesudah: newKondisi,
        admin: "Production Batch Auditor",
        timestamp: new Date().toISOString(),
      };

      await client.query(
        `INSERT INTO "AuditLog" ("aksi", "entitas", "entitasId", "dataBaru", "createdAt")
         VALUES ($1, $2, $3, $4, NOW())`,
        ["update", "Pelanggan", p.id, JSON.stringify(auditPayload)]
      );

      successCount++;

      const numStr = String(i + 1).padStart(3, " ");
      const idStr = String(p.id).padEnd(4, " ");
      const namaStr = (p.nama || "").slice(0, 27).padEnd(27, " ");
      const phoneStr = (p.noTelepon || "").padEnd(14, " ");
      const waStr = (isWaActive ? "🟢 Aktif" : "🔴 Tidak Terdaftar").padEnd(18, " ");
      const konStr = (newKondisi || "-").padEnd(12, " ");
      const alasanStr = (newAlasan || "-").slice(0, 20);

      console.log(`| ${numStr} | ${idStr} | ${namaStr} | ${phoneStr} | ${waStr} | ${konStr} | ${alasanStr}`);
    }

    console.log("------------------------------------------------------------------------------------------------------------------");

    // Insert Ringkasan Batch ke AuditLog (entitasId = 0)
    const batchSummary = {
      aksi: "cek_wa_massal_selesai",
      totalDiproses: successCount,
      waAktifCount: aktifCount,
      tidakTerdaftarCount: tidakTerdaftarCount,
      formatInvalidCount: formatInvalidCount,
      tanggal: dateStr,
      admin: "Production Batch Auditor",
    };

    await client.query(
      `INSERT INTO "AuditLog" ("aksi", "entitas", "entitasId", "dataBaru", "createdAt")
       VALUES ($1, $2, $3, $4, NOW())`,
      ["update", "Pelanggan", 0, JSON.stringify(batchSummary)]
    );

    // 4. Rekapitulasi Akhir
    console.log("\n📊 [4/4] Rekapitulasi Hasil Audit WhatsApp Pelanggan:");
    console.log(`• Total Nomor Diproses   : ${successCount}`);
    console.log(`• 🟢 Nomor WA Aktif       : ${aktifCount}`);
    console.log(`• 🔴 Tidak Terdaftar/Mati: ${tidakTerdaftarCount} (Termasuk ${formatInvalidCount} format tidak valid)`);
    console.log(`• Status Update Database : ✅ Berhasil disimpan ke tabel Pelanggan`);
    console.log(`• Status Audit Trail     : ✅ ${successCount + 1} entri dicatat ke tabel AuditLog`);
    console.log("\n🎉 Audit WhatsApp selesai dengan sukses!");
    console.log("Silakan cek langsung di https://upsheru.com/pelanggan (badge filter dan status WA sudah terpasang rapi).");
  } catch (err) {
    console.error("❌ Gagal saat menjalankan audit WA:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
