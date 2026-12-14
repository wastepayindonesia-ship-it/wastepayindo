import { NextResponse } from "next/server";
import { PrismaClient, Prisma } from "@prisma/client";

export class TenantIsolationError extends Error {
  public status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "TenantIsolationError";
    this.status = status;
  }
}

/**
 * Menyuntikkan tenantId secara aman ke dalam where clause Prisma.
 * Menjamin parameter client tidak dapat memalsukan atau mengubah tenantId yang sah.
 */
export function scopeTenantWhere<T extends Record<string, any>>(
  tenantId: string,
  where?: T
): T & { tenantId: string } {
  const safeWhere = { ...(where || {}) } as any;
  safeWhere.tenantId = tenantId;
  return safeWhere;
}

export interface TenantScope {
  tenantId: string;
  isPilot?: boolean;
}

/**
 * Wajibkan tenantId. Dipakai di awal operasi tenant-sensitive agar tidak ada
 * query tanpa scope yang lolos secara tidak sengaja (SEC-13).
 *
 * Melempar `TenantIsolationError(403)` alih-alih mengembalikan nilai kosong:
 * kegagalan harus terlihat, bukan menjadi query tanpa filter.
 */
export function requireTenantId(tenantId: string | null | undefined): string {
  const clean = typeof tenantId === "string" ? tenantId.trim() : "";
  if (!clean) {
    throw new TenantIsolationError(403, "Konteks tenant wajib tersedia untuk operasi data.");
  }
  return clean;
}

/**
 * Bangun filter `where` Prisma yang terisolasi pada `tenantId`.
 * Default `allowPilotNullFallback = false` (seluruh data baru terisolasi ketat).
 * Fallback ke NULL hanya aktif jika eksplisit diaktifkan saat masa transisi backfill.
 */
export function buildTenantFilter(tenantId: string, allowPilotNullFallback = false) {
  if (allowPilotNullFallback) {
    return { OR: [{ tenantId }, { tenantId: null }] };
  }
  return { tenantId };
}

/** Periksa apakah `recordTenantId` cocok dengan `tenantScope` opsional (untuk lookup satuan by ID). */
export function matchesTenantScope(
  recordTenantId: string | null | undefined,
  tenantScope?: TenantScope
): boolean {
  if (!tenantScope) return true;
  if (recordTenantId) return recordTenantId === tenantScope.tenantId;
  return Boolean(tenantScope.isPilot);
}

/** Gabungkan filter tenant ke klausa `where` Prisma secara aman tanpa menimpa `OR`/`AND` yang sudah ada. */
export function withTenantWhere<T extends Record<string, any>>(
  where: T,
  tenantScope?: TenantScope
): T {
  if (!tenantScope) return where;
  const tf = buildTenantFilter(tenantScope.tenantId, Boolean(tenantScope.isPilot));
  if ("tenantId" in tf) {
    return { ...where, tenantId: tf.tenantId };
  }
  const prevAnd = Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [];
  return { ...where, AND: [...prevAnd, tf] };
}

/**
 * Menyuntikkan tenantId secara aman ke dalam data mutasi (create/insert).
 */
export function scopeTenantCreate<T extends Record<string, any>>(
  tenantId: string,
  data: T
): T & { tenantId: string } {
  const safeData = { ...data } as any;
  safeData.tenantId = tenantId;
  return safeData;
}

/**
 * Memverifikasi kepemilikan record agar tidak dapat dibaca, diubah, atau dihapus oleh tenant lain (IDOR Prevention).
 * Menghasilkan 404 (Not Found) jika record tidak ada, atau 403 (Forbidden) jika record milik tenant lain.
 *
 * `allowLegacyNull` default **false** (SEC-13): record ber-`tenantId` NULL TIDAK
 * dianggap milik tenant mana pun. Sebelumnya kondisi `record.tenantId && ...`
 * membuat baris NULL lolos untuk tenant apa pun, sehingga siapa pun dapat
 * membaca/mengubah data legacy. Aktifkan hanya untuk tenant pilot yang baris
 * lamanya memang belum ber-tenantId dan sudah diverifikasi.
 */
export function assertTenantOwnership<T extends { tenantId?: string | null }>(
  record: T | null | undefined,
  expectedTenantId: string,
  entityName = "Data",
  allowLegacyNull = false
): asserts record is T & { tenantId: string } {
  if (!record) {
    throw new TenantIsolationError(404, `${entityName} tidak ditemukan.`);
  }
  if (!record.tenantId) {
    if (allowLegacyNull) return;
    throw new TenantIsolationError(
      403,
      `Akses ditolak: ${entityName} tidak terikat ke organisasi tenant Anda.`
    );
  }
  if (record.tenantId !== expectedTenantId) {
    throw new TenantIsolationError(403, `Akses ditolak: ${entityName} bukan milik organisasi tenant Anda.`);
  }
}

/**
 * Varian ketat: record tanpa `tenantId` (data legacy) diperlakukan sebagai BUKAN milik tenant mana pun.
 * Dipakai pada resource finansial agar baris NULL tidak dapat diubah/dihapus lintas tenant.
 *
 * `allowLegacyNull` khusus tenant pilot: baris lama pilot memang belum ber-tenantId dan
 * filter baca pilot (`buildTenantFilter(..., true)`) tetap menyertakan `tenantId: null`,
 * jadi tolak baris NULL di sini akan mengunci admin pilot dari data lamanya sendiri.
 */
export function assertStrictTenantOwnership<T extends { tenantId?: string | null }>(
  record: T | null | undefined,
  expectedTenantId: string,
  entityName = "Data",
  allowLegacyNull = false
): asserts record is T & { tenantId: string } {
  if (!record) {
    throw new TenantIsolationError(404, `${entityName} tidak ditemukan.`);
  }
  if (!record.tenantId) {
    if (allowLegacyNull) return;
    throw new TenantIsolationError(403, `Akses ditolak: ${entityName} tidak terikat ke organisasi tenant Anda.`);
  }
  if (record.tenantId !== expectedTenantId) {
    throw new TenantIsolationError(403, `Akses ditolak: ${entityName} bukan milik organisasi tenant Anda.`);
  }
}

/**
 * Muat satu record lalu tegakkan kepemilikan tenant dalam satu langkah (SEC-19).
 *
 * Dipakai pada route `[id]` yang sebelumnya memakai `where: { id }` tanpa
 * memeriksa pemilik, sehingga admin tenant lain dapat mengubah/menghapus baris
 * hanya dengan menebak ID. Mengembalikan record yang sudah terverifikasi agar
 * pemanggil dapat memakai snapshot lama untuk audit.
 *
 * Kontrak:
 *  - `tenantId` kosong → `TenantIsolationError(403)`, tidak pernah menjadi query
 *    tanpa filter. `tenantId` berasal dari konteks otorisasi server, bukan body.
 *  - `allowLegacyNull` default **false**. Untuk jalur mutasi JANGAN pernah
 *    mengaktifkannya: baris ber-`tenantId` NULL bukan milik tenant mana pun.
 *  - Record tidak ditemukan → 404; milik tenant lain → 403. Keduanya memakai
 *    pesan generik tanpa membocorkan isi baris.
 *  - `finder` sengaja hanya menerima closure tanpa parameter, sehingga tidak ada
 *    jalan memakai `tenantId` yang berasal dari input klien.
 */
export async function loadTenantOwnedRecord<T extends { tenantId?: string | null }>(
  finder: () => Promise<T | null>,
  tenantId: string,
  entityName: string,
  allowLegacyNull = false
): Promise<T> {
  const scopedTenantId = requireTenantId(tenantId);
  const record = await finder();
  assertTenantOwnership(record, scopedTenantId, entityName, allowLegacyNull);
  return record;
}

/**
 * Helper error response untuk menangani TenantIsolationError secara seragam di API route
 */
export function handleTenantError(err: unknown): NextResponse {
  if (err instanceof TenantIsolationError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const msg = err instanceof Error ? err.message : "Kesalahan server internal";
  return NextResponse.json({ error: msg }, { status: 500 });
}

/**
 * Membuat Prisma Client terisolasi per tenant dengan Prisma Client Extensions ($extends).
 * Setiap operasi query, create, update, dan delete otomatis disuntikkan filter tenantId
 * sehingga tidak ada kebocoran data lintas tenant.
 */
export function createTenantScopedPrisma(tenantId: string, basePrisma: PrismaClient) {
  return basePrisma.$extends({
    query: {
      $allModels: {
        async findMany({ model, args, query }) {
          if ("tenantId" in (basePrisma as any)[model]?.fields || model !== "Tenant" && model !== "TenantDomain" && model !== "Category" && model !== "Kelurahan") {
            args.where = { ...(args.where || {}), tenantId } as any;
          }
          return query(args);
        },
        async findFirst({ model, args, query }) {
          if (model !== "Tenant" && model !== "TenantDomain" && model !== "Category" && model !== "Kelurahan") {
            args.where = { ...(args.where || {}), tenantId } as any;
          }
          return query(args);
        },
        async count({ model, args, query }) {
          if (model !== "Tenant" && model !== "TenantDomain" && model !== "Category" && model !== "Kelurahan") {
            args.where = { ...(args.where || {}), tenantId } as any;
          }
          return query(args);
        },
        async create({ model, args, query }) {
          if (model !== "Tenant" && model !== "TenantDomain" && model !== "Category" && model !== "Kelurahan") {
            args.data = { ...(args.data || {}), tenantId } as any;
          }
          return query(args);
        },
        async update({ model, args, query }) {
          if (model !== "Tenant" && model !== "TenantDomain" && model !== "Category" && model !== "Kelurahan") {
            args.where = { ...(args.where || {}), tenantId } as any;
          }
          return query(args);
        },
        async delete({ model, args, query }) {
          if (model !== "Tenant" && model !== "TenantDomain" && model !== "Category" && model !== "Kelurahan") {
            args.where = { ...(args.where || {}), tenantId } as any;
          }
          return query(args);
        },
      },
    },
  });
}
