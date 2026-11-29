#!/usr/bin/env node
/**
 * Script Analisis Mendalam: Kalkulasi Problem Tagihan November 2026 & Kendala Lapangan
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
  console.log("📊 UPS HERU — KALKULASI MENDALAM PROBLEM TAGIHAN NOVEMBER 2026 & KENDALA LAPANGAN");
  console.log("==========================================================================================\n");

  const client = await pool.connect();

  try {
    // 1. Overview Seluruh Tagihan November 2026
    console.log("📈 [1/5] OVERVIEW TAGIHAN NOVEMBER 2026 (LEMBAR & NOMINAL):");
    const overviewRes = await client.query(`
      SELECT
        status,
        COUNT(*)::int AS lembar,
        COALESCE(SUM(jumlah), 0)::float AS total_rp
      FROM "Tagihan"
      WHERE bulan = 11 AND tahun = 2026 AND "deletedAt" IS NULL
      GROUP BY status
      ORDER BY total_rp DESC;
    `);

    let totalLembar = 0;
    let totalNominal = 0;
    let lunasLembar = 0;
    let lunasNominal = 0;
    let tunggakLembar = 0;
    let tunggakNominal = 0;

    overviewRes.rows.forEach(r => {
      totalLembar += r.lembar;
      totalNominal += r.total_rp;
      if (r.status === "lunas") {
        lunasLembar += r.lembar;
        lunasNominal += r.total_rp;
      } else {
        tunggakLembar += r.lembar;
        tunggakNominal += r.total_rp;
      }
      console.log(`• Status [${r.status.padEnd(12)}] : ${String(r.lembar).padStart(4)} lembar | Rp ${r.total_rp.toLocaleString("id-ID")}`);
    });

    const collectionRateLembar = totalLembar > 0 ? ((lunasLembar / totalLembar) * 100).toFixed(1) : 0;
    const collectionRateNominal = totalNominal > 0 ? ((lunasNominal / totalNominal) * 100).toFixed(1) : 0;

    console.log("------------------------------------------------------------------------------------------");
    console.log(`TOTAL TAGIHAN TERBIT  : ${totalLembar} lembar | Rp ${totalNominal.toLocaleString("id-ID")}`);
    console.log(`TOTAL LUNAS (TERBAYAR): ${lunasLembar} lembar (${collectionRateLembar}%) | Rp ${lunasNominal.toLocaleString("id-ID")} (${collectionRateNominal}%)`);
    console.log(`TOTAL TUNGGAKAN       : ${tunggakLembar} lembar (${(100 - collectionRateLembar).toFixed(1)}%) | Rp ${tunggakNominal.toLocaleString("id-ID")} (${(100 - collectionRateNominal).toFixed(1)}%)\n`);

    // 2. Korelasi Tunggakan dengan Kondisi Akun Pelanggan
    console.log("🔍 [2/5] KORELASI TUNGGAKAN DENGAN STATUS & KONDISI AKUN PELANGGAN:");
    const kondisiRes = await client.query(`
      SELECT
        p.status AS "pelangganStatus",
        COALESCE(p."kondisiAkun", 'null') AS "kondisiAkun",
        COUNT(*)::int AS lembar,
        COALESCE(SUM(t.jumlah), 0)::float AS total_rp
      FROM "Tagihan" t
      JOIN "Pelanggan" p ON t."pelangganId" = p.id
      WHERE t.bulan = 11 AND t.tahun = 2026
        AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')
        AND t."deletedAt" IS NULL
        AND p."deletedAt" IS NULL
      GROUP BY p.status, p."kondisiAkun"
      ORDER BY total_rp DESC;
    `);

    kondisiRes.rows.forEach(r => {
      console.log(`• Status Pelanggan: ${r.pelangganStatus.padEnd(10)} | Kondisi Akun: ${r.kondisiAkun.padEnd(14)} -> ${String(r.lembar).padStart(3)} lembar | Rp ${r.total_rp.toLocaleString("id-ID")}`);
    });
    console.log("");

    // 3. Problem Komunikasi WhatsApp (Nomor Mati vs Aktif)
    console.log("📱 [3/5] ANALISIS AKAR MASALAH KOMUNIKASI WHATSAPP PADA TUNGGAKAN NOV 2026:");
    const waRes = await client.query(`
      SELECT
        CASE
          WHEN p.catatan ILIKE '%[WA: Tidak Terdaftar%' 
            OR p."alasanKendala" = 'wa_tidak_aktif' 
            OR p."alasanKendala" = 'no_hp_mati' 
            OR p."alasanKendala" = 'no_hp_invalid' 
            OR p.catatan ILIKE '%mati%' 
            OR p.catatan ILIKE '%centang 1%' THEN '🔴 WA Mati / Tidak Terdaftar'
          WHEN p."kondisiAkun" = 'butuh_survei' THEN '🟡 Butuh Survei Fisik / GPS'
          WHEN p.catatan ILIKE '%[WA: Aktif%' THEN '🟢 WA Aktif (Bisa Dihubungi)'
          ELSE '⚪ Belum Dicek / Normal'
        END AS "kelompokKomunikasi",
        COUNT(DISTINCT p.id)::int AS total_warga,
        COUNT(t.id)::int AS total_tagihan,
        COALESCE(SUM(t.jumlah), 0)::float AS nominal_tertahan
      FROM "Tagihan" t
      JOIN "Pelanggan" p ON t."pelangganId" = p.id
      WHERE t.bulan = 11 AND t.tahun = 2026
        AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')
        AND t."deletedAt" IS NULL
        AND p."deletedAt" IS NULL
      GROUP BY 1
      ORDER BY nominal_tertahan DESC;
    `);

    waRes.rows.forEach(r => {
      const pPersen = tunggakNominal > 0 ? ((r.nominal_tertahan / tunggakNominal) * 100).toFixed(1) : 0;
      console.log(`• ${r.kelompokKomunikasi.padEnd(30)} : ${String(r.total_warga).padStart(3)} warga (${String(r.total_tagihan).padStart(3)} inv) | Rp ${r.nominal_tertahan.toLocaleString("id-ID").padStart(12)} (${pPersen}% dari tunggakan)`);
    });
    console.log("");

    // 4. Sebaran Tunggakan & Kendala per Kelurahan
    console.log("📍 [4/5] SEBARAN TUNGGAKAN & KENDALA LAPANGAN PER KELURAHAN:");
    const kelRes = await client.query(`
      SELECT
        COALESCE(k.nama, 'Lainnya / Belum Terdata') AS kelurahan,
        COUNT(DISTINCT p.id)::int AS total_warga_nunggak,
        COUNT(t.id)::int AS total_lembar,
        COALESCE(SUM(t.jumlah), 0)::float AS nominal_tunggakan,
        COUNT(DISTINCT p.id) FILTER (WHERE p.catatan ILIKE '%[WA: Tidak Terdaftar%' OR p."alasanKendala" = 'wa_tidak_aktif' OR p.catatan ILIKE '%mati%' OR p.catatan ILIKE '%centang 1%')::int AS warga_wa_mati,
        COUNT(DISTINCT p.id) FILTER (WHERE p."kondisiAkun" = 'butuh_survei')::int AS warga_butuh_survei
      FROM "Tagihan" t
      JOIN "Pelanggan" p ON t."pelangganId" = p.id
      LEFT JOIN "Kelurahan" k ON p."kelurahanId" = k.id
      WHERE t.bulan = 11 AND t.tahun = 2026
        AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')
        AND t."deletedAt" IS NULL
        AND p."deletedAt" IS NULL
      GROUP BY k.nama
      ORDER BY nominal_tunggakan DESC;
    `);

    console.log("| Kelurahan             | Warga Nunggak | Nominal Tunggakan (Rp) | WA Mati | Butuh Survei |");
    console.log("| :-------------------- | :-----------: | :--------------------: | :-----: | :----------: |");
    kelRes.rows.forEach(r => {
      const kel = r.kelurahan.padEnd(21);
      const w = String(r.total_warga_nunggak).padStart(13);
      const rp = `Rp ${Number(r.nominal_tunggakan).toLocaleString("id-ID")}`.padStart(22);
      const mati = String(r.warga_wa_mati).padStart(7);
      const srv = String(r.warga_butuh_survei).padStart(12);
      console.log(`| ${kel} | ${w} | ${rp} | ${mati} | ${srv} |`);
    });
    console.log("");

    // 5. Metode Pembayaran yang Masuk di Bulan November
    console.log("💳 [5/5] METODE PEMBAYARAN TAGIHAN NOVEMBER 2026 YANG BERHASIL MASUK:");
    const bayarRes = await client.query(`
      SELECT
        COALESCE(pembayaran.metode, 'manual') AS metode,
        COUNT(*)::int AS transaksi,
        COALESCE(SUM(pembayaran.jumlah), 0)::float AS total_rp
      FROM "Pembayaran" pembayaran
      JOIN "Tagihan" t ON pembayaran."tagihanId" = t.id
      WHERE t.bulan = 11 AND t.tahun = 2026
      GROUP BY pembayaran.metode
      ORDER BY total_rp DESC;
    `);

    if (bayarRes.rows.length === 0) {
      console.log("• Belum ada catatan spesifik metode di tabel Pembayaran (atau pencatatan via mutasi bank langsung).");
    } else {
      bayarRes.rows.forEach(r => {
        console.log(`• Metode: ${r.metode.padEnd(15)} | ${String(r.transaksi).padStart(4)} transaksi | Rp ${r.total_rp.toLocaleString("id-ID")}`);
      });
    }

    console.log("\n==========================================================================================");
    console.log("✅ KALKULASI SELESAI!");
    console.log("==========================================================================================");

  } catch (err) {
    console.error("❌ Gagal query kalkulasi:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
