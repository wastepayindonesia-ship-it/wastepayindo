import { prisma } from "@/lib/prisma";
import { applicationDatabaseSchema } from "@/lib/db/policy";
import { configuredAppMode } from "@/lib/demo/config";

/**
 * Schema readiness check — READ ONLY (SEC-16).
 *
 * ## Latar belakang
 *
 * Sebelumnya file ini (`db-patch.ts`) menjalankan `ALTER TABLE` / `CREATE INDEX`
 * / `CREATE TABLE` lewat `$executeRawUnsafe` dari **8 route operasional**, dengan
 * setiap statement dibungkus `.catch(() => {})` sehingga kegagalan tidak pernah
 * terlihat. Tiga akibatnya:
 *
 *  1. Runtime aplikasi **wajib** memiliki hak DDL. Itu bertentangan langsung
 *     dengan least privilege: role `wastepay_app_runtime` pada
 *     `docs/security/p0/sql/02_runtime_roles.DRAFT.sql` sengaja tidak diberi
 *     `CREATE`, sehingga seluruh route pemanggil akan gagal begitu role
 *     non-owner diterapkan.
 *  2. Setiap request berpotensi memicu DDL implisit. `ALTER TABLE ... ADD COLUMN`
 *     mengambil `ACCESS EXCLUSIVE` lock — pada tabel panas (`Pelanggan`) itu
 *     memblokir seluruh trafik tenant.
 *  3. `catch(() => {})` menyembunyikan drift skema. Route tetap berjalan lalu
 *     gagal jauh di belakang dengan error Prisma yang tidak informatif.
 *
 * ## Pengganti
 *
 * Fungsi di bawah hanya **membaca** katalog PostgreSQL (`information_schema` /
 * `pg_indexes`). Tidak ada DDL, tidak ada `$executeRawUnsafe`, tidak ada
 * perubahan skema. Perubahan skema dipindahkan ke migration draft:
 * `docs/security/p0/sql/06_runtime_schema_parity.DRAFT.sql`.
 *
 * Perilaku:
 *  - Skema lengkap → senyap, route berjalan normal.
 *  - Skema belum lengkap → satu `console.error` terperinci (sekali per proses
 *    per objek) berisi daftar objek yang hilang dan rujukan ke migration draft.
 *    Route **tidak** diblokir: aplikasi tetap melayani selama query-nya sendiri
 *    masih valid, sesuai prinsip "jangan sembunyikan kegagalan, jangan pula
 *    mematikan layanan karena drift yang tidak fatal".
 *  - `assertSchemaReady()` tersedia bagi route yang memang **butuh** objek
 *    tertentu; ia melempar `SchemaNotReadyError` (503) alih-alih menebak.
 */

export class SchemaNotReadyError extends Error {
  public readonly status = 503;
  public readonly missing: readonly string[];

  constructor(missing: readonly string[]) {
    super(
      `Skema database belum siap: ${missing.join(", ")}. ` +
        `Jalankan migration yang disetujui (lihat docs/security/p0/sql/06_runtime_schema_parity.DRAFT.sql).`
    );
    this.name = "SchemaNotReadyError";
    this.missing = missing;
  }
}

/** Objek skema yang dulu dibuat diam-diam oleh `db-patch.ts`. */
const REQUIRED_COLUMNS: ReadonlyArray<{ table: string; column: string }> = [
  { table: "Rute", column: "kendaraanId" },
  { table: "Pelanggan", column: "skemaBayar" },
  { table: "Pelanggan", column: "indukKolektifId" },
  { table: "Pelanggan", column: "namaGrupKolektif" },
  { table: "Pelanggan", column: "kondisiAkun" },
  { table: "Pelanggan", column: "alasanKendala" },
  { table: "Pelanggan", column: "terakhirFollowUp" },
];

const REQUIRED_TABLES: readonly string[] = ["_RuteKelurahans", "_RuteZonas"];

const REQUIRED_INDEXES: readonly string[] = [
  "Rute_kendaraanId_idx",
  "_RuteKelurahans_AB_unique",
  "_RuteZonas_AB_unique",
  "Pelanggan_skemaBayar_idx",
  "Pelanggan_indukKolektifId_idx",
  "Pelanggan_kondisiAkun_idx",
];

/** Cache hasil pemeriksaan per proses; skema tidak berubah tanpa deploy/migrasi. */
let readinessPromise: Promise<readonly string[]> | null = null;
const reportedMissing = new Set<string>();

type ColumnRow = { table_name: string; column_name: string };
type NameRow = { name: string };

async function inspectSchema(): Promise<readonly string[]> {
  const schema = applicationDatabaseSchema();
  const [columnRows, tableRows, indexRows] = await Promise.all([
    prisma.$queryRaw<ColumnRow[]>`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = ${schema}
    `,
    prisma.$queryRaw<NameRow[]>`
      SELECT table_name AS name
      FROM information_schema.tables
      WHERE table_schema = ${schema}
    `,
    prisma.$queryRaw<NameRow[]>`
      SELECT indexname AS name
      FROM pg_indexes
      WHERE schemaname = ${schema}
    `,
  ]);

  const columns = new Set(columnRows.map((r) => `${r.table_name}.${r.column_name}`));
  const tables = new Set(tableRows.map((r) => r.name));
  const indexes = new Set(indexRows.map((r) => r.name));

  const missing: string[] = [];
  for (const { table, column } of REQUIRED_COLUMNS) {
    if (!columns.has(`${table}.${column}`)) missing.push(`kolom ${table}.${column}`);
  }
  for (const table of REQUIRED_TABLES) {
    if (!tables.has(table)) missing.push(`tabel ${table}`);
  }
  for (const index of REQUIRED_INDEXES) {
    if (!indexes.has(index)) missing.push(`index ${index}`);
  }
  return missing;
}

/**
 * Periksa kesiapan skema tanpa mengubah database. Hasil di-cache per proses.
 * Kegagalan koneksi tidak dianggap "skema hilang" — kegagalan itu dilaporkan
 * apa adanya lewat `console.error`, dan pemanggil tetap boleh melanjutkan
 * (query sebenarnya akan memunculkan error koneksi yang sesungguhnya).
 */
export async function checkSchemaReadiness(): Promise<readonly string[]> {
  if (configuredAppMode() === "demo" && !process.env.WASTEPAY_DEMO_DATABASE_URL?.trim()) {
    return [] as readonly string[];
  }
  if (!readinessPromise) {
    readinessPromise = inspectSchema().catch((err: unknown) => {
      console.error("[schema-readiness] gagal membaca katalog database:", err);
      // Jangan cache kegagalan: biar percobaan berikutnya memeriksa ulang.
      readinessPromise = null;
      return [] as readonly string[];
    });
  }

  const missing = await readinessPromise;

  if (missing.length > 0) {
    const fresh = missing.filter((m) => !reportedMissing.has(m));
    if (fresh.length > 0) {
      fresh.forEach((m) => reportedMissing.add(m));
      console.error(
        `[schema-readiness] ${fresh.length} objek skema belum ada: ${fresh.join(", ")}. ` +
          "Runtime TIDAK lagi membuatnya otomatis (SEC-16). " +
          "Jalankan migration yang disetujui: docs/security/p0/sql/06_runtime_schema_parity.DRAFT.sql"
      );
    }
  }

  return missing;
}

/**
 * Versi tegas untuk route yang benar-benar bergantung pada objek tertentu.
 * Melempar `SchemaNotReadyError` (503) alih-alih menebak atau menulis DDL.
 */
export async function assertSchemaReady(): Promise<void> {
  const missing = await checkSchemaReadiness();
  if (missing.length > 0) {
    throw new SchemaNotReadyError(missing);
  }
}

/** Reset cache — hanya untuk test. */
export function __resetSchemaReadinessCache(): void {
  readinessPromise = null;
  reportedMissing.clear();
}

/**
 * @deprecated Nama lama dipertahankan agar pemanggil tidak putus, tetapi kini
 * hanya menjalankan pemeriksaan baca. Tidak ada DDL yang dieksekusi.
 *
 * Gunakan `checkSchemaReadiness()` pada kode baru.
 */
export const ensureArmadaRuteSchema = checkSchemaReadiness;

/** @deprecated Lihat `ensureArmadaRuteSchema`. */
export const ensureKolektifSchema = checkSchemaReadiness;

/** @deprecated Lihat `ensureArmadaRuteSchema`. */
export const ensureKesehatanSchema = checkSchemaReadiness;
