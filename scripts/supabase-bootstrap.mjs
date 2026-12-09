/**
 * Bootstrap Database Supabase Baru untuk Project WastePay (Vercel + Supabase)
 *
 * Cara pakai setelah .env (DATABASE_URL + DIRECT_URL) terisi:
 *   1. npx prisma db push
 *   2. npm run db:supabase:bootstrap
 *
 * Fitur (idempoten):
 * - Memakai DIRECT_URL (port 5432) jika tersedia agar DDL & RLS berjalan aman di luar transaction pooler.
 * - Menyemai record baseline Tenant & TenantDomain (termasuk PRIMARY_TENANT_HOST bila diisi).
 * - Menerapkan policy RLS aman (`20261127000000_vps_rls_hardening`, kompatibel dengan query tanpa SET LOCAL).
 * - Membuat bucket Supabase Storage publik (`SUPABASE_STORAGE_BUCKET`, default `wastepay-uploads`) bila kredensial Supabase tersedia.
 */

import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

function loadDotEnv() {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function normalizeHost(raw) {
  if (!raw) return "";
  return raw
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .split("/")[0]
    .split(":")[0]
    .replace(/[^a-z0-9.-]/g, "");
}

async function ensureSupabaseBucket() {
  const baseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "wastepay-uploads";

  if (!baseUrl || !serviceKey) {
    console.log("ℹ️  SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi — pembuatan bucket Storage dilewati.");
    return;
  }

  const res = await fetch(`${baseUrl}/storage/v1/bucket`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      id: bucket,
      name: bucket,
      public: true,
    }),
  });

  if (res.ok) {
    console.log(`✓ Supabase Storage bucket "${bucket}" (public) berhasil dibuat.`);
  } else if (res.status === 409 || (await res.text().catch(() => "")).toLowerCase().includes("already exists")) {
    console.log(`✓ Supabase Storage bucket "${bucket}" sudah tersedia.`);
  } else {
    console.warn(`⚠️ Gagal memastikan bucket "${bucket}" (HTTP ${res.status}) — pastikan bucket dibuat manual di Supabase Dashboard.`);
  }
}

async function main() {
  loadDotEnv();

  const rawUrl = (process.env.DIRECT_URL || process.env.DATABASE_URL || "").trim();
  if (!rawUrl) {
    throw new Error("DIRECT_URL atau DATABASE_URL wajib diisi di environment atau .env.");
  }

  const cleanConn = rawUrl.replace(/([?&])sslmode=[^&]*&?/g, "$1").replace(/[?&]$/, "");
  const needsSsl =
    process.env.DATABASE_SSL === "true" ||
    rawUrl.includes("supabase.com") ||
    rawUrl.includes("supabase.co") ||
    process.env.NODE_ENV === "production";

  const pool = new Pool({
    connectionString: cleanConn,
    max: 1,
    connectionTimeoutMillis: 15000,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  });

  pool.on("error", (err) => {
    console.error("[supabase-bootstrap] Idle pool error:", err.message);
  });

  const client = await pool.connect();

  try {
    console.log("🚀 Memulai bootstrap database Supabase baru...");

    const tableCheck = await client.query(`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'Tenant'
      ) AS ready;
    `);

    if (!tableCheck.rows[0]?.ready) {
      throw new Error(
        'Tabel "Tenant" belum ada. Jalankan "npm run db:push" (dengan DIRECT_URL port 5432) terlebih dahulu!'
      );
    }

    await client.query(`
      INSERT INTO "Tenant" (
        "id", "slug", "namaMitra", "tipePengelola", "status", "paketLangganan",
        "customDomain", "subdomain", "warnaTema", "createdAt", "updatedAt"
      ) VALUES
      (
        'tenant-core-o2w', 'o2w-core', 'O2W Hero', 'core', 'aktif', 'enterprise',
        'o2whero.com', 'core.o2whero.com', '#0284c7', NOW(), NOW()
      ),
      (
        'tenant-pilot-upsheru', 'upsheru', 'UPS HERU', 'tps3r', 'aktif', 'percontohan',
        'upsheru.com', 'upsheru.o2whero.com', '#059669', NOW(), NOW()
      )
      ON CONFLICT ("id") DO NOTHING;
    `);

    const primaryHost = normalizeHost(process.env.PRIMARY_TENANT_HOST || process.env.NEXT_PUBLIC_APP_URL);
    const targetTenantId =
      process.env.PRIMARY_TENANT_MODE === "core" ? "tenant-core-o2w" : "tenant-pilot-upsheru";

    if (primaryHost && primaryHost !== "localhost" && primaryHost !== "127.0.0.1") {
      await client.query(
        `INSERT INTO "TenantDomain" ("tenantId", "domain", "isPrimary", "isVerified", "sslStatus", "createdAt", "updatedAt")
         VALUES ($1, $2, true, true, 'active', NOW(), NOW())
         ON CONFLICT ("domain") DO NOTHING;`,
        [targetTenantId, primaryHost]
      );
      console.log(`✓ Domain utama "${primaryHost}" terdaftar untuk ${targetTenantId}.`);
    }

    const rlsPath = path.join(
      process.cwd(),
      "prisma",
      "migrations",
      "20261127000000_vps_rls_hardening",
      "migration.sql"
    );
    if (fs.existsSync(rlsPath)) {
      const rlsSql = fs.readFileSync(rlsPath, "utf8");
      await client.query(rlsSql);
      console.log("✓ Policy PostgreSQL RLS & indeks komposit berhasil diterapkan.");
    }

    await ensureSupabaseBucket();
    console.log("✅ Bootstrap Supabase selesai dan siap digunakan oleh Vercel.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("❌ [supabase-bootstrap] Gagal:", err.message || err);
  process.exit(1);
});
