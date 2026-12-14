import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import type { Pool } from "pg";
import { applicationDatabaseSchema, isManagedReadOnlyDatabasePolicy, isReadOnlyDatabasePolicy } from "@/lib/db/policy";
import { isRestrictedAuditDeployment } from "@/lib/deployment-access";
import { prisma as defaultPrisma } from "@/lib/prisma";
import { createPgPool } from "@/lib/pg-pool";
import { TenantConfig } from "./types";
import { resolveTenantByHost } from "./config";
import { resolveTenantWithDbFallback } from "./server-resolver";

// Global cache agar tetap persist di lingkungan serverless Lambda (jika warm instance)
const globalForTenantPrisma = globalThis as unknown as {
  tenantPrismaCache?: Map<string, PrismaClient>;
  tenantPoolCache?: Map<string, Pool>;
};

if (!globalForTenantPrisma.tenantPrismaCache) {
  globalForTenantPrisma.tenantPrismaCache = new Map<string, PrismaClient>();
}
if (!globalForTenantPrisma.tenantPoolCache) {
  globalForTenantPrisma.tenantPoolCache = new Map<string, Pool>();
}

const prismaCache = globalForTenantPrisma.tenantPrismaCache;
const poolCache = globalForTenantPrisma.tenantPoolCache;

/**
 * Membuat PrismaClient terisolasi untuk Tenant dengan Database mandiri (Database-per-Tenant)
 */
function createDedicatedTenantPrisma(connectionString: string): PrismaClient {
  if (isRestrictedAuditDeployment() || isReadOnlyDatabasePolicy()) {
    throw new Error('Dedicated tenant database access is disabled in restricted or read-only deployment');
  }
  const cleanConn = connectionString
    .replace(/([?&])sslmode=[^&]*&?/g, "$1")
    .replace(/[?&]$/, "");
  const pool = createPgPool(connectionString, 2);

  const adapter = isManagedReadOnlyDatabasePolicy()
    ? new PrismaPg(pool, { schema: applicationDatabaseSchema() })
    : new PrismaPg(pool);
  const client = new PrismaClient({ adapter });

  poolCache.set(cleanConn, pool);
  return client;
}

/**
 * Mendapatkan koneksi database untuk Tenant tertentu.
 * Jika tenant belum memiliki DB terpisah (atau mode dev/pilot default), gunakan default prisma.
 */
export function getTenantDb(tenantOrHost?: TenantConfig | string | null): PrismaClient {
  if (!tenantOrHost) {
    return defaultPrisma;
  }

  let tenant: TenantConfig;
  if (typeof tenantOrHost === "string") {
    tenant = resolveTenantByHost(tenantOrHost).tenant;
  } else {
    tenant = tenantOrHost;
  }

  const dedicatedConn = tenant.dbConfig?.connectionString?.trim();

  // Jika tidak ada dedicated DB atau sama persis dengan DB default
  if (!dedicatedConn || dedicatedConn === process.env.DATABASE_URL?.trim()) {
    return defaultPrisma;
  }

  // Cek cache
  const cached = prismaCache.get(tenant.slug);
  if (cached) {
    return cached;
  }

  // Buat koneksi baru dan simpan di cache
  const newClient = createDedicatedTenantPrisma(dedicatedConn);
  prismaCache.set(tenant.slug, newClient);
  return newClient;
}

/**
 * Mendapatkan koneksi PrismaClient terisolasi langsung dari context incoming Request
 */
export async function getRequestTenantDb(request?: Request | null): Promise<PrismaClient> {
  if (!request) {
    return defaultPrisma;
  }
  const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const ctx = await resolveTenantWithDbFallback(rawHost);
  return getTenantDb(ctx.tenant);
}

/**
 * Helper untuk cleanup / disconnect semua koneksi saat shutdown server
 */
export async function disconnectAllTenantDbs(): Promise<void> {
  for (const [slug, client] of prismaCache.entries()) {
    try {
      await client.$disconnect();
    } catch (err) {
      console.error(`[MultiTenant] Gagal disconnect prisma tenant ${slug}:`, err);
    }
  }
  prismaCache.clear();

  for (const pool of poolCache.values()) {
    try {
      await pool.end();
    } catch (err) {
      console.error("[MultiTenant] Gagal menutup pool koneksi:", err);
    }
  }
  poolCache.clear();
}
