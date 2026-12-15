import { PrismaClient, Prisma } from "@prisma/client";
import { prisma as defaultPrisma } from "@/lib/prisma";
import { TenantIsolationError } from "./isolation";
import { isReadOnlyDatabasePolicy } from '../db/policy';
import { configuredAppMode } from '@/lib/demo/config';

/**
 * Utilitas PostgreSQL Row-Level Security (RLS) untuk Prisma 7 & Connection Pooler (PgBouncer/Supavisor).
 *
 * Menggunakan transaksi lokal `set_config('app.current_tenant_id', tenantId, true)`.
 * Parameter ke-3 bernilai `true` (is_local = true) memastikan bahwa konfigurasi hanya
 * aktif selama transaksi berlangsung (setara dengan SET LOCAL).
 * Saat transaksi COMMIT atau ROLLBACK, variabel `app.current_tenant_id` otomatis dibersihkan
 * dari koneksi fisik PostgreSQL, sehingga tidak ada risiko kebocoran konteks saat koneksi
 * digunakan kembali oleh request lain di dalam pool (connection pool reuse safety).
 *
 * Diverifikasi empiris pada PostgreSQL 18.7 di `tests/rls-postgres.integration.test.ts`
 * (SEC-08: konteks tidak bocor antar transaksi pada koneksi pool yang sama).
 */

export interface AuthorizedTenantContext {
  /** TenantId yang SUDAH diverifikasi oleh layer otorisasi, bukan dari input klien. */
  tenantId: string;
  /**
   * Estate scope opsional. Bila diisi, `app.current_estate_id` ikut di-set agar
   * policy berbasis estate dapat menegakkan isolasi per perumahan.
   */
  estateId?: number | null;
  /** Live identity/membership verified by the request authorization boundary. */
  actorId?: number;
  actorRole?: string;
  customerId?: number | null;
}

function requireTenantId(tenantId: string | null | undefined): string {
  const clean = typeof tenantId === "string" ? tenantId.trim() : "";
  if (!clean) {
    // Fail-closed: tanpa tenant context, tidak ada operasi yang boleh berjalan.
    throw new TenantIsolationError(
      403,
      "Konteks tenant wajib tersedia untuk operasi data."
    );
  }
  return clean;
}

/**
 * Jalankan pekerjaan di dalam transaksi yang terikat pada tenant.
 *
 * Kontrak:
 *  - `ctx.tenantId` WAJIB berasal dari `requireTenantContext()`, bukan body/query.
 *  - Konfigurasi bersifat transaksi-lokal (`is_local = true`), sehingga aman untuk
 *    connection pooler dan tidak bocor ke request lain.
 *  - Callback TIDAK boleh memakai `prisma` global; wajib memakai `tx` yang diberikan,
 *    karena hanya `tx` yang berada di dalam batas RLS.
 */
export async function withAuthorizedTenant<T>(
  ctx: AuthorizedTenantContext,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  client: PrismaClient = defaultPrisma
): Promise<T> {
  const tenantId = requireTenantId(ctx.tenantId);
  const isSyntheticDemo = configuredAppMode() === 'demo' && !process.env.WASTEPAY_DEMO_DATABASE_URL?.trim();
  const readOnlyPolicy = isSyntheticDemo ? false : isReadOnlyDatabasePolicy();
  const readerRoles: Record<string, Prisma.Sql> = {
    pelanggan: Prisma.sql`SET LOCAL ROLE wastepay_customer_read`,
    operasional: Prisma.sql`SET LOCAL ROLE wastepay_operations_read`,
    kasir: Prisma.sql`SET LOCAL ROLE wastepay_cashier_read`,
    petugas: Prisma.sql`SET LOCAL ROLE wastepay_driver_read`,
  };
  if (readOnlyPolicy && (!Number.isSafeInteger(ctx.actorId) || ctx.actorId! <= 0 ||
      !['admin', 'superadmin', ...Object.keys(readerRoles)].includes(ctx.actorRole || ''))) {
    throw new TenantIsolationError(403, 'Identitas terverifikasi wajib tersedia untuk kebijakan read-only.');
  }

  return client.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;

      if (ctx.estateId !== undefined && ctx.estateId !== null) {
        const estateId = String(ctx.estateId);
        await tx.$executeRaw`SELECT set_config('app.current_estate_id', ${estateId}, true)`;
      } else if (readOnlyPolicy) {
        await tx.$executeRaw`SELECT set_config('app.current_estate_id', '', true)`;
      }
      if (ctx.actorId !== undefined || readOnlyPolicy) {
        await tx.$executeRaw`SELECT set_config('app.actor_user_id', ${String(ctx.actorId ?? '')}, true)`;
        await tx.$executeRaw`SELECT set_config('app.actor_role', ${ctx.actorRole ?? ''}, true)`;
        await tx.$executeRaw`SELECT set_config('app.actor_customer_id', ${String(ctx.customerId ?? '')}, true)`;
      }
      if (readOnlyPolicy && ctx.actorRole && readerRoles[ctx.actorRole]) {
        // Literal SQL capabilities only; never interpolate a client-supplied role.
        await tx.$executeRaw(readerRoles[ctx.actorRole]);
      }
      return work(tx);
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      maxWait: 5000,
      timeout: 10000,
    }
  );
}

/**
 * @deprecated Jangan dipakai untuk request tenant biasa.
 *
 * GUC `app.is_superadmin` adalah bypass yang dapat diaktifkan sendiri oleh siapa
 * pun yang bisa menjalankan SQL (dibuktikan di SEC-09b pada
 * `tests/rls-postgres.integration.test.ts`). Jalur akses lintas tenant harus
 * memakai role database terpisah (`wastepay_core`) dengan audit, bukan flag GUC.
 *
 * Fungsi ini dipertahankan sementara agar tidak memutus build, tetapi TIDAK
 * dipakai di `src/` dan akan dihapus setelah role terpisah tersedia.
 */
export async function withSuperadminPrivilegedContext<T>(
  callback: (tx: Prisma.TransactionClient) => Promise<T>,
  client: PrismaClient = defaultPrisma
): Promise<T> {
  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_superadmin', 'true', true)`;
    return callback(tx);
  });
}

/**
 * Alias lama. Dipertahankan untuk kompatibilitas pemanggil yang sudah ada;
 * delegasi ke `withAuthorizedTenant` agar hanya ada satu implementasi.
 */
export async function withTenantRls<T>(
  tenantId: string,
  callback: (tx: Prisma.TransactionClient) => Promise<T>,
  client: PrismaClient = defaultPrisma
): Promise<T> {
  return withAuthorizedTenant({ tenantId }, callback, client);
}
