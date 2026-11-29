#!/usr/bin/env node
/**
 * Script Analisis: Pelanggan Terhapus (Deleted) & Anomali Tagihan Tertinggal (Orphan / Ghost Bills)
 * UPS HERU Kota Depok
 */

import pg from "pg";

const { Pool } = pg;

const rawConn = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
if (!rawConn) {
  console.error("❌ ERROR: DATABASE_URL tidak diatur!");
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

async function main() {
  console.log("==========================================================================================");
  console.log("🔍 UPS HERU — ANALISIS PELANGGAN TERHAPUS & ANOMALI TAGIHAN TERTINGGAL (NOVEMBER 2026)");
  console.log("==========================================================================================\n");

  const client = await pool.connect();

  try {
    // 1. Populasi Pelanggan di Database (Aktif vs Terhapus)
    console.log("👥 [1/5] STATISTIK DATA PELANGGAN (AKTIF vs TERHAPUS / SOFT-DELETE):");
    const custStatsRes = await client.query(`
      SELECT
        CASE WHEN "deletedAt" IS NULL THEN 'Aktif (Tidak Terhapus)' ELSE 'Terhapus (Soft-Delete)' END AS kategori,
        status,
        COUNT(*)::int AS count
      FROM "Pelanggan"
      GROUP BY 1, 2
      ORDER BY 1, count DESC;
    `);

    let totalCustAktif = 0;
    let totalCustDeleted = 0;

    custStatsRes.rows.forEach(r => {
      if (r.kategori.includes("Aktif")) totalCustAktif += r.count;
      else totalCustDeleted += r.count;
      console.log(`• ${r.kategori.padEnd(25)} | Status: ${r.status.padEnd(10)} : ${r.count} pelanggan`);
    });
    console.log(`------------------------------------------------------------------------------------------`);
    console.log(`TOTAL PELANGGAN AKTIF     : ${totalCustAktif} pelanggan`);
    console.log(`TOTAL PELANGGAN TERHAPUS  : ${totalCustDeleted} pelanggan`);
    console.log(`TOTAL KESELURUHAN RECORD  : ${totalCustAktif + totalCustDeleted} pelanggan\n`);

    // 2. Anomali Tagihan November 2026: Warga Terhapus vs Warga Aktif vs Orphan
    console.log("🧾 [2/5] KLASIFIKASI TAGIHAN NOVEMBER 2026 BERDASARKAN STATUS INTEGRITAS DATA:");
    const integrityRes = await client.query(`
      SELECT
        CASE
          WHEN p.id IS NULL THEN '1. Orphan (Pelanggan Tidak Ada di DB)'
          WHEN p."deletedAt" IS NOT NULL THEN '2. Pelanggan Sudah Dihapus (Soft-Deleted)'
          WHEN t."deletedAt" IS NOT NULL THEN '3. Tagihan Sendiri Di-Delete'
          ELSE '4. Murni Pelanggan Aktif & Valid'
        END AS klasifikasi,
        t.status AS "statusTagihan",
        COUNT(t.id)::int AS jumlah_lembar,
        COALESCE(SUM(t.jumlah), 0)::float AS total_rp
      FROM "Tagihan" t
      LEFT JOIN "Pelanggan" p ON t."pelangganId" = p.id
      WHERE t.bulan = 11 AND t.tahun = 2026
      GROUP BY 1, 2
      ORDER BY 1, 2;
    `);

    integrityRes.rows.forEach(r => {
      console.log(`• ${r.klasifikasi.padEnd(42)} | Status: ${r.statusTagihan.padEnd(12)} -> ${String(r.jumlah_lembar).padStart(4)} inv | Rp ${r.total_rp.toLocaleString("id-ID")}`);
    });
    console.log("");

    // 3. Rincian Seluruh Tagihan November 2026 yang Milik Pelanggan Terhapus
    console.log("⚠️ [3/5] DAFTAR RINCI 20 TAGIHAN MILIK PELANGGAN YANG SUDAH TERHAPUS (NOVEMBER 2026):");
    const deletedInvoicesRes = await client.query(`
      SELECT
        t.id AS "tagihanId",
        t."noInvoice",
        t.jumlah,
        t.status AS "statusTagihan",
        p.id AS "pelangganId",
        p.nama,
        p."noTelepon",
        p.catatan,
        p.status AS "pelangganStatus",
        p."deletedAt" AS "tanggalDihapus",
        t."createdAt" AS "tanggalTagihanDibuat"
      FROM "Tagihan" t
      LEFT JOIN "Pelanggan" p ON t."pelangganId" = p.id
      WHERE t.bulan = 11 AND t.tahun = 2026
        AND (p."deletedAt" IS NOT NULL OR p.id IS NULL)
      ORDER BY t.id ASC;
    `);

    let nominalGhostDeleted = 0;
    console.log("------------------------------------------------------------------------------------------------------------------");
    console.log("| Tagihan ID | Pelanggan ID | Nama Pelanggan              | No. Telepon    | Nominal (Rp) | Status Tagihan | Tgl Dihapus");
    console.log("------------------------------------------------------------------------------------------------------------------");
    deletedInvoicesRes.rows.forEach(r => {
      nominalGhostDeleted += r.jumlah;
      const tId = String(r.tagihanId).padEnd(10);
      const pId = String(r.pelangganId || "ORPHAN").padEnd(12);
      const nama = (r.nama || "NON-EXISTENT").slice(0, 27).padEnd(27);
      const telp = (r.noTelepon || "-").padEnd(14);
      const rp = `Rp ${Number(r.jumlah).toLocaleString("id-ID")}`.padStart(12);
      const st = (r.statusTagihan || "-").padEnd(14);
      const tgl = r.tanggalDihapus ? new Date(r.tanggalDihapus).toLocaleDateString("id-ID") : "-";
      console.log(`| ${tId} | ${pId} | ${nama} | ${telp} | ${rp} | ${st} | ${tgl}`);
    });
    console.log("------------------------------------------------------------------------------------------------------------------");
    console.log(`TOTAL TAGIHAN DARI PELANGGAN TERHAPUS: ${deletedInvoicesRes.rows.length} lembar | Rp ${nominalGhostDeleted.toLocaleString("id-ID")}\n`);

    // 4. Rekalkulasi Murni (Bersih) Tagihan November 2026
    console.log("⚖️ [4/5] REKALKULASI BERSIH (NETTO) TAGIHAN NOVEMBER 2026:");
    const nettoRes = await client.query(`
      SELECT
        t.status,
        COUNT(t.id)::int AS lembar,
        COALESCE(SUM(t.jumlah), 0)::float AS nominal
      FROM "Tagihan" t
      JOIN "Pelanggan" p ON t."pelangganId" = p.id
      WHERE t.bulan = 11 AND t.tahun = 2026
        AND t."deletedAt" IS NULL
        AND p."deletedAt" IS NULL
      GROUP BY t.status
      ORDER BY nominal DESC;
    `);

    let netTotalLembar = 0;
    let netTotalNominal = 0;
    let netLunasLembar = 0;
    let netLunasNominal = 0;
    let netTunggakLembar = 0;
    let netTunggakNominal = 0;

    nettoRes.rows.forEach(r => {
      netTotalLembar += r.lembar;
      netTotalNominal += r.nominal;
      if (r.status === "lunas") {
        netLunasLembar += r.lembar;
        netLunasNominal += r.nominal;
      } else {
        netTunggakLembar += r.lembar;
        netTunggakNominal += r.nominal;
      }
    });

    const netRateNominal = netTotalNominal > 0 ? ((netLunasNominal / netTotalNominal) * 100).toFixed(1) : 0;
    const netRateLembar = netTotalLembar > 0 ? ((netLunasLembar / netTotalLembar) * 100).toFixed(1) : 0;

    console.log(`• TOTAL TAGIHAN BERSIH TERBIT : ${netTotalLembar} lembar | Rp ${netTotalNominal.toLocaleString("id-ID")}`);
    console.log(`• BERHASIL LUNAS REAL        : ${netLunasLembar} lembar (${netRateLembar}%) | Rp ${netLunasNominal.toLocaleString("id-ID")} (${netRateNominal}%)`);
    console.log(`• REAL TUNGGAKAN AKTIF        : ${netTunggakLembar} lembar (${(100 - netRateLembar).toFixed(1)}%) | Rp ${netTunggakNominal.toLocaleString("id-ID")} (${(100 - netRateNominal).toFixed(1)}%)`);
    console.log(`------------------------------------------------------------------------------------------`);
    console.log(`• SELISIH TUNGGAKAN SEMU (DARI PELANGGAN DIHAPUS):`);
    console.log(`  - Jumlah Lembar Semu : 20 lembar`);
    console.log(`  - Nominal Semu       : Rp ${nominalGhostDeleted.toLocaleString("id-ID")}`);
    console.log(`  - Efek: Piutang aktif November 2026 sebenarnya HANYA Rp ${netTunggakNominal.toLocaleString("id-ID")} (bukan Rp 13,12 Juta!)\n`);

    // 5. Analisis All-Time: Berapa Total Tagihan Terhapus Sepanjang Waktu?
    console.log("🌐 [5/5] HISTORIS ALL-TIME TAGIHAN DARI PELANGGAN YANG TERHAPUS (SEMUA BULAN):");
    const allTimeDeletedRes = await client.query(`
      SELECT
        t.status,
        COUNT(t.id)::int AS count,
        COALESCE(SUM(t.jumlah), 0)::float AS total_rp
      FROM "Tagihan" t
      JOIN "Pelanggan" p ON t."pelangganId" = p.id
      WHERE p."deletedAt" IS NOT NULL
      GROUP BY t.status
      ORDER BY total_rp DESC;
    `);

    allTimeDeletedRes.rows.forEach(r => {
      console.log(`• All-Time Status: [${r.status.padEnd(12)}] : ${String(r.count).padStart(4)} lembar | Rp ${r.total_rp.toLocaleString("id-ID")}`);
    });

    console.log("\n==========================================================================================");
    console.log("✅ ANALISIS PELANGGAN TERHAPUS SELESAI!");
    console.log("==========================================================================================");

  } catch (err) {
    console.error("❌ Gagal query analisis pelanggan terhapus:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
