/**
 * Replay skema "kanonik" (hasil translasi migrasi repo) pada cluster PostgreSQL
 * disposable, lalu laporkan hasilnya.
 *
 * Dipakai oleh:

 *  - `tests/p0-full-schema.integration.test.ts` (verifikasi skema penuh)
 *  - skrip diagnostik lokal
 *
 * Tidak menyentuh Supabase/produksi: cluster dibuat di `mkdtemp`, Unix socket,
 * port acak.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import type { TestCluster } from "./pg-test-cluster";

export const ROOT = path.resolve(import.meta.dirname, "..", "..");
export const CANONICAL_SCHEMA = path.join(
  ROOT,
  "tests/fixtures/canonical-schema-pg.generated.sql"
);

/**
 * DDL untuk 34 tabel yang ada di `prisma/schema.prisma` tetapi tidak pernah
 * dibuat migrasi (bukti B3). Turunan schema, bukan migrasi kanonik — hanya
 * untuk pengujian integrasi lokal.
 */
export const SCHEMA_DERIVED = path.join(
  ROOT,
  "tests/fixtures/schema-derived-tables.generated.sql"
);

/** Rekonsiliasi kolom untuk tabel yang dibuat migrasi namun kehilangan kolom. */
export const SCHEMA_DERIVED_ALTERS = path.join(
  ROOT,
  "tests/fixtures/schema-derived-alters.generated.sql"
);

/** FK untuk tabel schema-derived; dijalankan paling akhir. */
export const SCHEMA_DERIVED_FKS = path.join(
  ROOT,
  "tests/fixtures/schema-derived-fks.generated.sql"
);

export interface ApplyResult {
  applied: string[];
  failed: { file: string; error: string }[];
  tableCount: number;
}

/** Buat database baru lalu replay satu file SQL besar. */
export async function createDatabaseWithSchema(
  cluster: TestCluster,
  dbName: string,
  schemaFile: string,
  extraFiles: string[] = []
): Promise<ApplyResult> {
  const admin = new pg.Client({
    host: cluster.socketDir,
    port: cluster.port,
    user: "postgres",
    database: "postgres",
  });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.end();
  }

  const client = new pg.Client({
    host: cluster.socketDir,
    port: cluster.port,
    user: "postgres",
    database: dbName,
  });
  await client.connect();

  const result: ApplyResult = { applied: [], failed: [], tableCount: 0 };

  try {
    // Skema dijalankan sebagai satu skrip. `ON_ERROR_STOP` tidak tersedia lewat
    // simple query protocol, jadi kita jalankan per-statement agar kegagalan
    // dapat dilaporkan per potongan (bukan gagal buta di tengah).
    for (const file of [schemaFile, ...extraFiles]) {
      const sql = readFileSync(file, "utf8");
      try {
        await client.query(sql);
        result.applied.push(path.basename(file));
      } catch (err) {
        result.failed.push({
          file: path.basename(file),
          error: err instanceof Error ? err.message : String(err),
        });
        break; // jangan lanjut bila fondasi gagal
      }
    }

    const tables = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM information_schema.tables WHERE table_schema='public'`
    );
    result.tableCount = Number(tables.rows[0]?.count ?? "0");
  } finally {
    await client.end();
  }

  return result;
}

/** Daftar tabel + kolom pada schema public. */
export async function describeSchema(
  cluster: TestCluster,
  dbName: string
): Promise<{ tables: string[]; columnCount: number }> {
  const client = new pg.Client({
    host: cluster.socketDir,
    port: cluster.port,
    user: "postgres",
    database: dbName,
  });
  await client.connect();
  try {
    const tables = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema='public' AND table_type='BASE TABLE'
       ORDER BY table_name`
    );
    const cols = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM information_schema.columns WHERE table_schema='public'`
    );
    return {
      tables: tables.rows.map((r) => r.table_name),
      columnCount: Number(cols.rows[0]?.count ?? "0"),
    };
  } finally {
    await client.end();
  }
}
