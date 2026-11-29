#!/usr/bin/env node
/**
 * Relokasi Pembayaran Salah Alokasi Periode (H. Suripto & Kasus Serupa)
 *
 * Kasus:
 * Pembayaran transfer manual masuk pada 28 Nov 2026 namun teralokasi ke tagihan
 * Desember 2026 (INV/.../202612) sehingga tagihan November 2026 (INV/.../202611)
 * tertinggal dengan status 'tunggakan' / 'belum_bayar'.
 *
 * Logika Idempoten:
 * 1. Temukan pelanggan yang memiliki Tagihan 12/2026 berstatus 'lunas' TETAPI Tagihan 11/2026
 *    masih berstatus 'tunggakan' atau 'belum_bayar'.
 * 2. Pindahkan baris Pembayaran dari Tagihan 12/2026 ke Tagihan 11/2026.
 * 3. Ubah status Tagihan 11/2026 menjadi 'lunas' (tanggalLunas disinkronkan).
 * 4. Kembalikan status Tagihan 12/2026 menjadi 'belum_bayar' (tanggalLunas di-null-kan).
 */

import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

// Muat .env jika dijalankan langsung
if (!process.env.DATABASE_URL) {
  try {
    const envPath = path.join(process.cwd(), ".env");
    if (fs.existsSync(envPath)) {
      const lines = fs.readFileSync(envPath, "utf8").split("\n");
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx === -1) continue;
        const k = trimmed.slice(0, eqIdx).trim();
        const v = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
        if (!process.env[k]) process.env[k] = v;
      }
    }
  } catch {}
}

export async function relokasiPembayaranSalahAlokasi(client) {
  console.log("🔍 Memeriksa tagihan salah alokasi (Desember lunas tapi November belum lunas)...");

  // Cari data anomali secara spesifik
  const queryCari = `
    SELECT 
      p.id as "pelangganId",
      p."kodePelanggan",
      p.nama as "pelangganNama",
      des.id as "tagihanDesId",
      des."noInvoice" as "invoiceDes",
      des.jumlah as "jumlahDes",
      des."tanggalLunas" as "tglLunasDes",
      nov.id as "tagihanNovId",
      nov."noInvoice" as "invoiceNov",
      nov.jumlah as "jumlahNov",
      nov.status as "statusNov",
      pb.id as "pembayaranId",
      pb.jumlah as "jumlahBayar",
      pb.metode,
      pb.tanggal as "tglBayar"
    FROM "Tagihan" des
    JOIN "Tagihan" nov 
      ON nov."pelangganId" = des."pelangganId" 
     AND nov.bulan = 11 AND nov.tahun = 2026
     AND nov."deletedAt" IS NULL
     AND nov.status IN ('belum_bayar', 'tunggakan')
    JOIN "Pelanggan" p ON p.id = des."pelangganId" AND p."deletedAt" IS NULL
    LEFT JOIN "Pembayaran" pb 
      ON pb."tagihanId" = des.id 
     AND pb.status = 'terverifikasi'
    WHERE des.bulan = 12 AND des.tahun = 2026
      AND des."deletedAt" IS NULL
      AND des.status = 'lunas';
  `;

  const res = await client.query(queryCari);
  if (res.rows.length === 0) {
    console.log("✓ Tidak ditemukan anomali salah alokasi tagihan (semua data konsisten).");
    return { corrected: 0 };
  }

  console.log(`⚠️ Ditemukan ${res.rows.length} kasus salah alokasi tagihan:`);
  for (const row of res.rows) {
    console.log(`  - Pelanggan: ${row.pelangganNama} (${row.kodePelanggan})`);
    console.log(`    Tagihan Des (${row.invoiceDes}): Lunas -> kembalikan ke belum_bayar`);
    console.log(`    Tagihan Nov (${row.invoiceNov}): ${row.statusNov} -> ubah menjadi Lunas`);
    if (row.pembayaranId) {
      console.log(`    Pembayaran ID #${row.pembayaranId} (${row.metode}, Rp ${row.jumlahBayar}): pindahkan ke Tagihan Nov`);
    }

    await client.query("BEGIN");
    try {
      if (row.pembayaranId) {
        // 1. Pindahkan Pembayaran ke Tagihan November
        await client.query(
          `UPDATE "Pembayaran" 
           SET "tagihanId" = $1, 
               "catatan" = COALESCE("catatan", '') || ' [Relokasi otomatis: dipindahkan dari tagihan 12/2026 ke 11/2026]',
               "updatedAt" = NOW()
           WHERE id = $2`,
          [row.tagihanNovId, row.pembayaranId]
        );
      }

      // 2. Set Tagihan November menjadi Lunas
      const tglLunas = row.tglLunasDes || row.tglBayar || new Date();
      await client.query(
        `UPDATE "Tagihan" 
         SET status = 'lunas', 
             "tanggalLunas" = $1, 
             "updatedAt" = NOW()
         WHERE id = $2`,
        [tglLunas, row.tagihanNovId]
      );

      // 3. Kembalikan Tagihan Desember menjadi belum_bayar
      await client.query(
        `UPDATE "Tagihan" 
         SET status = 'belum_bayar', 
             "tanggalLunas" = NULL, 
             "updatedAt" = NOW()
         WHERE id = $1`,
        [row.tagihanDesId]
      );

      await client.query("COMMIT");
      console.log(`    ✓ Berhasil merelokasi tagihan untuk ${row.pelangganNama}!`);
    } catch (err) {
      await client.query("ROLLBACK");
      console.error(`    ❌ Gagal merelokasi untuk ${row.pelangganNama}:`, err.message);
      throw err;
    }
  }

  return { corrected: res.rows.length };
}

async function main() {
  const rawConn = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
  if (!rawConn) {
    console.error("❌ DATABASE_URL tidak ditemukan!");
    process.exit(1);
  }

  const cleanConn = rawConn.replace(/[?&]sslmode=[^&]+/g, "").replace(/\?$/, "");
  const pool = new Pool({
    connectionString: cleanConn,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });

  const client = await pool.connect();
  try {
    await relokasiPembayaranSalahAlokasi(client);
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"))) {
  main().catch((e) => {
    console.error("Error executing script:", e);
    process.exit(1);
  });
}
