import "@/lib/server-only-guard";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { createDemoPgPool, createPgPool } from "@/lib/pg-pool";
import { configuredAppMode } from "@/lib/demo/config";
import { createSyntheticPrismaClient } from "@/lib/demo/synthetic-prisma";
import { applicationDatabaseSchema, isManagedReadOnlyDatabasePolicy, isReadOnlyDatabasePolicy } from './policy';

/**
 * Pemisahan database client per fungsi (D2/D3.0 — B9).
 *
 * ## Model
 *
 * | Client | Env | Role target | Boleh |
 * |---|---|---|---|
 * | `runtimePrisma` | `DATABASE_RUNTIME_URL` | `wastepay_app_runtime` | DML tenant, tunduk RLS |
 * | `identityPrisma` | `DATABASE_IDENTITY_URL` | `wastepay_identity` | baca User/Tenant/Membership |
 * | `corePrisma` | `DATABASE_CORE_URL` | `wastepay_core` | operasi lintas tenant teraudit |
 * | `workerPrisma` | `DATABASE_WORKER_URL` | `wastepay_worker` | billing/notifikasi |
 *
 * `DATABASE_MIGRATION_URL` **tidak** dibaca di sini. Kredensial migrasi hanya
 * dipakai Prisma CLI (`prisma.config.ts`), tidak pernah tersedia pada runtime.
 * Dikunci oleh `tests/architecture-db-access.test.ts`.
 *
 * ## Mode kredensial (B9)
 *
 * `WASTEPAY_DB_CREDENTIAL_MODE` menentukan perilaku bila env per-role kosong:
 *
 * | Mode | Env per-role kosong | Dipakai untuk |
 * |---|---|---|
 * | `shared` (default) | memakai `DATABASE_URL`, **dengan peringatan** | pengembangan lokal, test unit |
 * | `isolated` | **melempar `DatabaseCredentialError`** | staging / produksi / uji keamanan |
 *
 * **`shared` ditolak** bila `NODE_ENV === "production"` atau
 * `WASTEPAY_DB_CREDENTIAL_MODE=isolated`. Dengan kata lain: tidak ada jalur
 * fail-open yang tidak disengaja di staging/produksi.
 *
 * Fallback `shared` tidak pernah menyentuh `service_role`; `SUPABASE_SERVICE_ROLE_KEY`
 * hanya dibaca `src/lib/server/supabase-storage.ts` untuk storage, bukan database.
 *
 * ## Batasan yang jujur
 *
 * Menyediakan client terpisah **belum** membuat aplikasi aman. Selama mode masih
 * `shared`, runtime memakai kredensial yang sama dengan role lain — pemisahan
 * belum berlaku. Status tersedia lewat `getRoleSeparationStatus()` dan ditegakkan
 * oleh `assertRuntimeRoleSeparation()`.
 */

type RoleName = "runtime" | "identity" | "admin" | "core" | "worker";

export type CredentialMode = "shared" | "isolated";

export const ROLE_ENV: Record<RoleName, string> = {
  runtime: "DATABASE_RUNTIME_URL",
  identity: "DATABASE_IDENTITY_URL",
  admin: "DATABASE_ADMIN_URL",
  core: "DATABASE_CORE_URL",
  worker: "DATABASE_WORKER_URL",
};

/** Pool lebih kecil untuk role yang jarang dipakai. */
const ROLE_POOL_MAX: Record<RoleName, number> = {
  runtime: 5,
  identity: 2,
  admin: 2,
  core: 2,
  worker: 2,
};

/** Kegagalan konfigurasi kredensial — jangan ditelan, jangan di-fallback diam-diam. */
export class DatabaseCredentialError extends Error {
  public readonly role: RoleName;
  public readonly envVar: string;

  constructor(role: RoleName, envVar: string, detail: string) {
    super(`[db/clients] role "${role}": ${detail}`);
    this.name = "DatabaseCredentialError";
    this.role = role;
    this.envVar = envVar;
  }
}

/**
 * Mode kredensial efektif.
 *
 * Produksi SELALU `isolated`. Selain itu mengikuti env, default `shared` agar
 * pengembangan lokal tidak terhenti.
 */
export function getCredentialMode(): CredentialMode {
  if (process.env.NODE_ENV === "production" || isReadOnlyDatabasePolicy()) return "isolated";

  const raw = process.env.WASTEPAY_DB_CREDENTIAL_MODE?.trim().toLowerCase();
  if (raw === "isolated") return "isolated";
  // Env tidak diset menghasilkan `undefined`, bukan string kosong.
  if (raw === undefined || raw === "" || raw === "shared") return "shared";

  // Nilai tak dikenal: jangan menebak ke arah longgar.
  return "isolated";
}

const warned = new Set<string>();

export interface RoleDatabaseUrl {
  url: string;
  /** `true` bila memakai env khusus role, `false` bila memakai `DATABASE_URL`. */
  dedicated: boolean;
}

/**
 * Resolusi connection string untuk satu role.
 *
 * Kontrak (B9):
 *  - env khusus role ada → dipakai, `dedicated: true`.
 *  - mode `isolated` + env kosong → **lempar**, tidak pernah memakai kredensial lain.
 *  - mode `shared` + env kosong → `DATABASE_URL` + satu `console.warn` per role.
 *  - tidak ada kredensial sama sekali → `null` (pemanggil yang memutuskan).
 */
export function resolveRoleDatabaseUrl(role: RoleName): RoleDatabaseUrl {
  const dedicated = process.env[ROLE_ENV[role]]?.trim();
  if (dedicated) return { url: dedicated, dedicated: true };

  const mode = getCredentialMode();

  if (mode === "isolated") {
    throw new DatabaseCredentialError(
      role,
      ROLE_ENV[role],
      `${ROLE_ENV[role]} kosong sedangkan mode kredensial "isolated". ` +
        `Runtime tidak boleh memakai kredensial bersama. ` +
        `Set ${ROLE_ENV[role]} dengan login principal role terbatas.`
    );
  }

  const legacy = process.env.DATABASE_URL?.trim();
  if (!legacy) {
    throw new DatabaseCredentialError(
      role,
      ROLE_ENV[role],
      `tidak ada kredensial: ${ROLE_ENV[role]} dan DATABASE_URL keduanya kosong.`
    );
  }

  if (!warned.has(role)) {
    warned.add(role);
    console.warn(
      `[db/clients] ${ROLE_ENV[role]} belum diset — client "${role}" memakai DATABASE_URL ` +
        `(mode "shared", hanya untuk pengembangan lokal). ` +
        `Pemisahan role BELUM aktif; lihat WASTEPAY_P0_RUNTIME_ROLE_MATRIX.md.`
    );
  }
  return { url: legacy, dedicated: false };
}

export interface RoleSeparationEntry {
  configured: boolean;
  envVar: string;
  /** `true` bila client ini akan memakai kredensial bersama. */
  sharedCredential: boolean;
}

/** Status pemisahan role, untuk verifikasi staging & diagnostik. */
export function getRoleSeparationStatus(): Record<RoleName, RoleSeparationEntry> {
  const mode = getCredentialMode();
  const entry = (role: RoleName): RoleSeparationEntry => {
    const configured = Boolean(process.env[ROLE_ENV[role]]?.trim());
    return {
      configured,
      envVar: ROLE_ENV[role],
      sharedCredential: !configured,
    };
  };

  const status = {
    runtime: entry("runtime"),
    identity: entry("identity"),
    admin: entry("admin"),
    core: entry("core"),
    worker: entry("worker"),
  };

  // Mode isolated tanpa env bukan "shared", melainkan gagal saat dipakai.
  if (mode === "isolated") {
    for (const value of Object.values(status)) value.sharedCredential = false;
  }
  return status;
}

/**
 * Lempar bila salah satu role belum punya kredensial khusus.
 *
 * Dipakai pada staging untuk membuktikan pemisahan benar-benar aktif.
 */
export function assertRuntimeRoleSeparation(): void {
  const status = getRoleSeparationStatus();
  const missing = Object.entries(status)
    .filter(([, v]) => !v.configured)
    .map(([role, v]) => `${role} (${v.envVar})`);

  if (missing.length > 0) {
    throw new DatabaseCredentialError(
      "runtime",
      "DATABASE_RUNTIME_URL",
      `pemisahan role belum aktif. Env belum diset: ${missing.join(", ")}. ` +
        `Runtime masih memakai kredensial bersama — RLS tidak akan berlaku.`
    );
  }
}

// ---------------------------------------------------------------------------
// Cache client per proses (serverless warm instance + HMR)
// ---------------------------------------------------------------------------

const globalForClients = globalThis as unknown as {
  __wastepayDbClients?: Partial<Record<RoleName, PrismaClient>>;
};

if (!globalForClients.__wastepayDbClients) {
  globalForClients.__wastepayDbClients = {};
}

function createClientForRole(role: RoleName): PrismaClient {
  // Tidak ada kredensial: JANGAN melempar saat modul diakses. Banyak test dan
  // tooling mengimpor modul ini tanpa DATABASE_URL; melempar di sini akan
  // menggagalkan import, bukan query. Pool tetap dibuat dengan string kosong
  // dan kegagalan baru muncul ketika benar-benar query.
  let url: string | undefined;
  try {
    url = resolveRoleDatabaseUrl(role).url;
  } catch (err) {
    if (err instanceof DatabaseCredentialError) {
      // Mode isolated tanpa kredensial: biarkan gagal saat query, bukan saat import.
      url = undefined;
    } else {
      throw err;
    }
  }

  const groups: Record<RoleName, string> = { runtime: 'wastepay_app_runtime', identity: 'wastepay_identity', admin: 'wastepay_admin', core: 'wastepay_core', worker: 'wastepay_worker' };
  const pool = createPgPool(url, ROLE_POOL_MAX[role], groups[role]);
  const adapter = isManagedReadOnlyDatabasePolicy()
    ? new PrismaPg(pool, { schema: applicationDatabaseSchema() })
    : new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

function getClient(role: RoleName): PrismaClient {
  if (configuredAppMode() === "demo") {
    const demoDbUrl = process.env.WASTEPAY_DEMO_DATABASE_URL?.trim();
    if (demoDbUrl) {
      const cache = globalForClients.__wastepayDbClients!;
      const existing = cache[role];
      if (existing) return existing;
      const pool = createDemoPgPool(ROLE_POOL_MAX[role]);
      const adapter = new PrismaPg(pool);
      const client = new PrismaClient({ adapter });
      cache[role] = client;
      return client;
    }
    const g = globalThis as unknown as { __wastepaySyntheticPrisma?: PrismaClient };
    if (!g.__wastepaySyntheticPrisma) {
      g.__wastepaySyntheticPrisma = createSyntheticPrismaClient() as PrismaClient;
    }
    return g.__wastepaySyntheticPrisma;
  }

  const cache = globalForClients.__wastepayDbClients!;
  const existing = cache[role];
  if (existing) return existing;

  const client = createClientForRole(role);
  cache[role] = client;
  return client;
}

/** Client tenant runtime — WAJIB tunduk RLS setelah role diterapkan. */
export function getRuntimePrisma(): PrismaClient {
  return getClient("runtime");
}

/** Client identitas — login, sesi, membership. Tidak menyentuh data bisnis. */
export function getIdentityPrisma(): PrismaClient {
  return getClient("identity");
}

/**
 * Client administrasi akun staf (CRUD `User` + `TenantMembership`).
 *
 * Dipisahkan dari `identity` karena dua operasi ini berbeda hak:
 *   - `identity`: baca identitas untuk login/sesi (SELECT + UPDATE tokenVersion).
 *   - `admin`:      mengelola akun staf (INSERT/UPDATE/DELETE `User`).
 *
 * Runtime tenant TIDAK boleh mendapat hak ini; lihat
 * `WASTEPAY_P0_RUNTIME_ROLE_MATRIX.md`.
 */
export function getIdentityAdminPrisma(): PrismaClient {
  return getClient("admin");
}

/** Client operasi platform lintas tenant (teraudit). */
export function getCorePrisma(): PrismaClient {
  return getClient("core");
}

/** Client worker — cron billing, notifikasi, rekonsiliasi. */
export function getWorkerPrisma(): PrismaClient {
  return getClient("worker");
}

/**
 * Lazy proxies: modul ini diimpor banyak route, sehingga client tidak boleh
 * dibuat saat import (beberapa test/environment tidak punya DATABASE_URL).
 */
function lazyClient(role: RoleName): PrismaClient {
  return new Proxy({} as PrismaClient, {
    get(_target, prop, receiver) {
      const client = getClient(role);
      const value = Reflect.get(client as object, prop, receiver);
      return typeof value === "function" ? value.bind(client) : value;
    },
    has(_target, prop) {
      return prop in (getClient(role) as object);
    },
  });
}

export const runtimePrisma: PrismaClient = lazyClient("runtime");
export const identityPrisma: PrismaClient = lazyClient("identity");
export const identityAdminPrisma: PrismaClient = lazyClient("admin");
export const corePrisma: PrismaClient = lazyClient("core");
export const workerPrisma: PrismaClient = lazyClient("worker");

/** Untuk test: bersihkan cache client & peringatan. */
export function __resetDbClients(): void {
  const cache = globalForClients.__wastepayDbClients!;
  for (const key of Object.keys(cache) as RoleName[]) {
    delete cache[key];
  }
  const g = globalThis as unknown as { __wastepaySyntheticPrisma?: PrismaClient };
  delete g.__wastepaySyntheticPrisma;
  warned.clear();
}
