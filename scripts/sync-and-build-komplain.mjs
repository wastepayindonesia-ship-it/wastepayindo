#!/usr/bin/env node
/**
 * Script: Generator & Sync Builder komplain-petugas.html (Alat Kerja Komplain Lapangan)
 * UPS HERU Kota Depok (https://upsheru.com/komplain-petugas)
 *
 * Fitur:
 * 1. Menarik data komplain aktif & data pelanggan dari PostgreSQL (jika terkoneksi).
 * 2. Melindungi privasi warga: TIDAK memuat nomor telepon warga di alat kerja lapangan.
 * 3. Menyimpan master data di data/komplain_master.json.
 * 4. Memperbarui public/komplain-petugas.html & public/komplain.html dengan data terbaru.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, "..");

const { Pool } = pg;
const masterJsonPath = path.join(ROOT_DIR, "data", "komplain_master.json");
const publicPetugas = path.join(ROOT_DIR, "public", "komplain-petugas.html");
const publicKomplain = path.join(ROOT_DIR, "public", "komplain.html");

async function main() {
  console.log("🚛 [1/3] Menyiapkan sinkronisasi komplain lapangan...");

  let complaints = [];

  // 1. Coba tarik dari PostgreSQL jika DATABASE_URL tersedia
  const rawConn = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
  if (rawConn) {
    const cleanConn = rawConn
      .replace(/[?&]sslmode=[^&]+/g, "")
      .replace(/[?&]pgbouncer=[^&]+/g, "")
      .replace(/[?&]schema=[^&]+/g, "")
      .replace(/\?$/, "");

    const pool = new Pool({
      connectionString: cleanConn,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 5000,
    });

    try {
      console.log("📡 Menghubungkan ke PostgreSQL...");
      const client = await pool.connect();
      const res = await client.query(`
        SELECT k.id, k.jenis, k.deskripsi, k.foto, k.status, k.tanggapan, k."createdAt", k."updatedAt",
               p.id as pelanggan_id, p.nama, p."kodePelanggan", p.alamat, p."rtRw", p."patokanLokasi",
               p."fotoRumah", p.latitude, p.longitude,
               kel.nama as kelurahan_nama,
               wil.nama as wilayah_nama,
               zon.nama as zona_nama
        FROM "Komplain" k
        JOIN "Pelanggan" p ON k."pelangganId" = p.id
        LEFT JOIN "Kelurahan" kel ON p."kelurahanId" = kel.id
        LEFT JOIN "Wilayah" wil ON p."wilayahId" = wil.id
        LEFT JOIN "Zona" zon ON wil."zonaId" = zon.id
        ORDER BY CASE WHEN k.status = 'baru' THEN 1 WHEN k.status = 'proses' THEN 2 ELSE 3 END,
                 k."createdAt" DESC
        LIMIT 100
      `);
      client.release();
      await pool.end();

      if (res.rows && res.rows.length > 0) {
        console.log(`✅ Berhasil menarik ${res.rows.length} komplain dari PostgreSQL.`);
        complaints = res.rows.map((r, idx) => {
          const lat = r.latitude || -6.442;
          const lng = r.longitude || 106.835;
          const gmapsUrl = r.latitude && r.longitude
            ? `https://www.google.com/maps?q=${lat},${lng}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.alamat + " Depok")}`;

          let jenisLabel = "Sampah Tidak Diangkut";
          if (r.jenis === "sampah_menumpuk") jenisLabel = "Sampah Menumpuk";
          else if (r.jenis === "lainnya") jenisLabel = "Keluhan Pelayanan";

          return {
            id: r.id,
            displayId: idx + 1,
            jenis: r.jenis,
            jenisLabel,
            deskripsi: r.deskripsi,
            foto: r.foto || null,
            status: r.status,
            tanggapan: r.tanggapan || null,
            createdAt: r.createdAt,
            slaText: "Hari ini",
            pelanggan: {
              id: r.pelanggan_id,
              nama: r.nama,
              kodePelanggan: r.kodePelanggan || `UP-${r.pelanggan_id}`,
              alamat: r.alamat || "-",
              rtRw: r.rtRw || "-",
              patokanLokasi: r.patokanLokasi || "-",
              fotoRumah: r.fotoRumah || null,
              lat,
              lng,
              gmapsUrl,
              kelurahan: r.kelurahan_nama || "Depok",
              wilayah: r.wilayah_nama || "-",
              zona: r.zona_nama || "Zona Cilodong",
              jadwalHari: "Senin, Kamis",
              rute: "Rute Armada",
            },
          };
        });
      }
    } catch (dbErr) {
      console.warn("⚠️ Koneksi DB dilewati, memakai fallback data/komplain_master.json:", dbErr.message);
    }
  }

  // 2. Jika tidak ada hasil dari DB, gunakan data/komplain_master.json
  if (complaints.length === 0) {
    if (fs.existsSync(masterJsonPath)) {
      complaints = JSON.parse(fs.readFileSync(masterJsonPath, "utf8"));
      console.log(`📦 Memuat ${complaints.length} komplain dari data/komplain_master.json.`);
    } else {
      console.error("❌ Data master tidak ditemukan!");
      process.exit(1);
    }
  } else {
    fs.writeFileSync(masterJsonPath, JSON.stringify(complaints, null, 2), "utf8");
    console.log(`💾 File ${masterJsonPath} diperbarui.`);
  }

  // 3. Suntikkan JSON terbaru ke dalam file HTML
  console.log("🎨 [2/3] Menyuntikkan dataset terbaru ke template HTML...");
  if (!fs.existsSync(publicPetugas)) {
    console.error("❌ Template public/komplain-petugas.html tidak ditemukan!");
    process.exit(1);
  }

  let htmlContent = fs.readFileSync(publicPetugas, "utf8");
  const regex = /const INITIAL_COMPLAINTS = \[[\s\S]*?\];/;
  const replacement = `const INITIAL_COMPLAINTS = ${JSON.stringify(complaints, null, 2)};`;

  if (regex.test(htmlContent)) {
    htmlContent = htmlContent.replace(regex, replacement);
  }

  fs.writeFileSync(publicPetugas, htmlContent, "utf8");
  fs.writeFileSync(publicKomplain, htmlContent, "utf8");

  console.log("✅ [3/3] File HTML berhasil diperbarui:");
  console.log(`   - ${publicPetugas}`);
  console.log(`   - ${publicKomplain}`);
  console.log("\n🎉 Builder Komplain Lapangan Berhasil Dijalankan!");
}

main().catch(console.error);
