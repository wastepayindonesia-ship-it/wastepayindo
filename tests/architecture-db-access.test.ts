import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Penjaga arsitektur akses database (D3 §14).
 *
 * Tujuan: mencegah REGRESI, bukan mengklaim bahwa seluruh route sudah ideal.
 * Setiap aturan di bawah mengunci invariant yang sudah diverifikasi pada batch
 * B8, sehingga perubahan berikutnya tidak dapat diam-diam membatalkannya.
 *
 * Targetnya bukan "0 hasil grep Prisma", melainkan **0 jalur akses tanpa
 * keputusan**: setiap penggunaan client database harus dapat dijelaskan.
 */

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

function rel(p: string) {
  return path.relative(ROOT, p);
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
}

const files = walk(SRC);

/** Modul yang BERHAK mengimpor client database mentah. */
const DB_CLIENT_ALLOWLIST = new Set([
  "src/lib/prisma.ts", // alias runtime
  "src/lib/db/clients.ts", // definisi client
  "src/lib/server/identity-store.ts", // akses identitas
  "src/lib/tenant/db-manager.ts", // database-per-tenant
  "src/lib/peta-single-pdf.ts", // pool terpisah untuk PDF
]);

describe("arsitektur akses database", () => {
  it("hanya modul infrastruktur yang mendefinisikan client database", () => {
    const offenders: string[] = [];

    for (const file of files) {
      const s = stripComments(readFileSync(file, "utf8"));
      if (/new\s+PrismaClient\s*\(/.test(s) && !DB_CLIENT_ALLOWLIST.has(rel(file))) {
        offenders.push(rel(file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it("tidak ada runtime DDL / raw unsafe", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const s = stripComments(readFileSync(file, "utf8"));
      if (/\$(executeRawUnsafe|queryRawUnsafe)\b/.test(s)) offenders.push(rel(file));
      if (/\b(ALTER|CREATE|DROP)\s+TABLE\b/i.test(s) && !rel(file).endsWith("db-patch.ts")) {
        offenders.push(rel(file) + " (DDL)");
      }
    }
    expect(offenders).toEqual([]);
  });

  it("client core/worker tidak diimpor dari route publik atau komponen client", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const r = rel(file);
      const s = stripComments(readFileSync(file, "utf8"));
      const usesCore = /\b(corePrisma|getCorePrisma|workerPrisma|getWorkerPrisma)\b/.test(s);
      if (!usesCore) continue;
      // Hanya boleh dipakai modul server yang jelas: route /api/core, worker, cron.
      const allowed =
        r.startsWith("src/app/api/core/") ||
        r.startsWith("src/app/api/cron/") ||
        r.startsWith("src/lib/") ||
        r.startsWith("src/app/api/admin/");
      if (!allowed) offenders.push(r);
    }
    expect(offenders).toEqual([]);
  });

  it("modul ber-`use client` tidak mengimpor client database", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const s = readFileSync(file, "utf8");
      if (!/^["']use client["'];?/m.test(s) && !/^\s*["']use client["']/.test(s)) continue;
      if (/from\s+["']@\/lib\/(prisma|db\/clients|server\/identity-store)["']/.test(s)) {
        offenders.push(rel(file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("identity store hanya menyentuh tabel identitas", () => {
    const s = readFileSync(path.join(SRC, "lib/server/identity-store.ts"), "utf8");
    // Model bisnis yang TIDAK boleh muncul di modul identitas.
    const forbidden = [
      "pelanggan",
      "tagihan",
      "pembayaran",
      "pengangkutan",
      "tenantLedger",
      "tenantPayout",
      "duitkuTransaction",
    ];
    const found = forbidden.filter((m) =>
      new RegExp(`(getIdentityPrisma\\(\\)|[a-zA-Z]+Prisma)\\.${m}\\b`).test(s)
    );
    expect(found).toEqual([]);
  });

  it("withAuthorizedTenant menolak tenant kosong dan memakai parameterized SQL", () => {
    const s = readFileSync(path.join(SRC, "lib/tenant/rls-client.ts"), "utf8");
    expect(s).toContain("requireTenantId");
    // Parameterized: tag template dengan interpolasi, bukan string concatenation.
    expect(s).toMatch(/\$executeRaw`[^`]*\$\{tenantId\}/);
    expect(s).not.toMatch(/set_config\([^`]*\+\s*tenantId/);
  });

  it("auth.ts tidak mengakses prisma global (wajib lewat identity store)", () => {
    const s = stripComments(readFileSync(path.join(SRC, "lib/auth.ts"), "utf8"));
    expect(s).not.toMatch(/from\s+["']@\/lib\/prisma["']/);
    expect(s).not.toMatch(/\bprisma\./);
    expect(s).toContain("identity-store");
  });

  it("DATABASE_MIGRATION_URL tidak dibaca dari kode aplikasi", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const s = stripComments(readFileSync(file, "utf8"));
      if (/DATABASE_MIGRATION_URL/.test(s)) offenders.push(rel(file));
    }
    expect(offenders).toEqual([]);
  });

  it("tidak ada fallback diam-diam ke service_role", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const s = stripComments(readFileSync(file, "utf8"));
      if (/SERVICE_ROLE_KEY/.test(s) && !rel(file).startsWith("src/lib/server/")) {
        offenders.push(rel(file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
