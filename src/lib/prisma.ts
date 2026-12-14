import "@/lib/server-only-guard";
import { runtimePrisma } from "@/lib/db/clients";

/**
 * Client Prisma "default" aplikasi.
 *
 * Sejak B8/D2, ini **bukan lagi satu-satunya** client: ia adalah alias untuk
 * `runtimePrisma`, yaitu client yang — setelah role diprovision — memakai
 * kredensial `wastepay_app_runtime` (NOBYPASSRLS, non-owner, tanpa DDL).
 *
 * Konsekuensi penting:
 *  - Seluruh route yang masih memakai `prisma` global otomatis berjalan sebagai
 *    role runtime (bukan owner) begitu `DATABASE_RUNTIME_URL` diisi.
 *  - Route yang butuh operasi identitas WAJIB memakai
 *    `src/lib/server/identity-store.ts` atau `identityPrisma`; kalau tidak,
 *    aksesnya akan ditolak database (fail-closed), bukan diam-diam melebar.
 *  - Query tenant WAJIB membungkus `withAuthorizedTenant()` agar
 *    `app.current_tenant_id` terisi. Tanpa itu, RLS fail-closed menolak semua
 *    baris — lihat `src/lib/tenant/rls-client.ts`.
 *
 * Alias ini dipertahankan agar 120 route tidak perlu diubah serentak; migrasi
 * per domain dikerjakan bertahap (lihat WASTEPAY_P0_DATABASE_ACCESS_INVENTORY.md).
 */
export const prisma = runtimePrisma;
