import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B9 — isolasi kredensial database.
 *
 * Sebelum perbaikan, `resolveRoleDatabaseUrl()` diam-diam memakai `DATABASE_URL`
 * untuk setiap role. Di produksi `DATABASE_URL` adalah kredensial **pemilik
 * tabel**, sehingga:
 *   - RLS tidak pernah berlaku,
 *   - satu kebocoran memberi akses penuh semua tenant,
 *   - "pemisahan role" hanya kosmetik.
 *
 * Test ini mengunci tiga hal:
 *   1. mode `isolated` TIDAK PERNAH memakai kredensial role lain,
 *   2. mode `shared` hanya untuk lokal dan selalu berteriak,
 *   3. produksi selalu `isolated` apa pun env-nya.
 */

const mod = await import("../src/lib/db/clients");

const ORIGINAL_ENV = { ...process.env };

/** `NODE_ENV` bertipe readonly pada @types/node; helper kecil agar tetap jelas. */
function setNodeEnv(value: string): void {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

beforeEach(() => {
  vi.resetModules();
  mod.__resetDbClients();
  delete process.env.DATABASE_RUNTIME_URL;
  delete process.env.DATABASE_IDENTITY_URL;
  delete process.env.DATABASE_CORE_URL;
  delete process.env.DATABASE_WORKER_URL;
  delete process.env.WASTEPAY_DB_CREDENTIAL_MODE;
  process.env.DATABASE_URL = "postgresql://owner-synthetic@127.0.0.1:5432/synthetic_db";
  setNodeEnv("test");
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("B9: mode kredensial", () => {
  it("default non-production adalah shared", () => {
    expect(mod.getCredentialMode()).toBe("shared");
  });

  it("produksi SELALU isolated, apa pun env-nya", () => {
    setNodeEnv("production");
    process.env.WASTEPAY_DB_CREDENTIAL_MODE = "shared";
    expect(mod.getCredentialMode()).toBe("isolated");
  });

  it("nilai mode tak dikenal tidak pernah menjadi longgar", () => {
    process.env.WASTEPAY_DB_CREDENTIAL_MODE = "banana";
    expect(mod.getCredentialMode()).toBe("isolated");
  });

  it("mode isolated eksplisit dihormati di non-production", () => {
    process.env.WASTEPAY_DB_CREDENTIAL_MODE = "isolated";
    expect(mod.getCredentialMode()).toBe("isolated");
  });
});

describe("B9: resolveRoleDatabaseUrl", () => {
  it("memakai env khusus role bila ada", () => {
    process.env.DATABASE_RUNTIME_URL = "postgresql://runtime-synthetic@127.0.0.1:5432/synthetic_db";
    const resolved = mod.resolveRoleDatabaseUrl("runtime");
    expect(resolved.dedicated).toBe(true);
    expect(resolved.url).toContain("runtime-synthetic");
  });

  it("mode shared memakai DATABASE_URL dan memberi peringatan", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const resolved = mod.resolveRoleDatabaseUrl("identity");
    expect(resolved.dedicated).toBe(false);
    expect(resolved.url).toContain("owner-synthetic");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("DATABASE_IDENTITY_URL");

    // Peringatan hanya sekali per role.
    mod.resolveRoleDatabaseUrl("identity");
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("mode isolated MELEMPAR, tidak pernah memakai kredensial role lain", () => {
    process.env.WASTEPAY_DB_CREDENTIAL_MODE = "isolated";

    for (const role of ["runtime", "identity", "core", "worker"] as const) {
      expect(() => mod.resolveRoleDatabaseUrl(role)).toThrow(mod.DatabaseCredentialError);
    }
  });

  it("produksi menolak kredensial bersama", () => {
    setNodeEnv("production");
    expect(() => mod.resolveRoleDatabaseUrl("runtime")).toThrow(/isolated/);
  });

  it("tanpa kredensial sama sekali → error yang jelas, bukan diam", () => {
    delete process.env.DATABASE_URL;
    expect(() => mod.resolveRoleDatabaseUrl("runtime")).toThrow(mod.DatabaseCredentialError);
  });

  it("tidak pernah memakai SUPABASE_SERVICE_ROLE_KEY sebagai kredensial database", () => {
    delete process.env.DATABASE_URL;
    process.env.WASTEPAY_DB_CREDENTIAL_MODE = "shared";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    expect(() => mod.resolveRoleDatabaseUrl("runtime")).toThrow(mod.DatabaseCredentialError);
  });
});

describe("B9: status & penegakan", () => {
  it("status melaporkan sharedCredential untuk role tanpa env", () => {
    const status = mod.getRoleSeparationStatus();
    expect(status.runtime.configured).toBe(false);
    expect(status.runtime.sharedCredential).toBe(true);
    expect(status.runtime.envVar).toBe("DATABASE_RUNTIME_URL");
  });

  it("status tidak melaporkan sharedCredential pada mode isolated", () => {
    process.env.WASTEPAY_DB_CREDENTIAL_MODE = "isolated";
    const status = mod.getRoleSeparationStatus();
    expect(status.runtime.sharedCredential).toBe(false);
    expect(status.runtime.configured).toBe(false);
  });

  it("assertRuntimeRoleSeparation melempar bila env belum lengkap", () => {
    expect(() => mod.assertRuntimeRoleSeparation()).toThrow(mod.DatabaseCredentialError);
  });

  it("assertRuntimeRoleSeparation lulus bila seluruh role punya env", () => {
    process.env.DATABASE_RUNTIME_URL = "postgresql://r@h/d";
    process.env.DATABASE_IDENTITY_URL = "postgresql://i@h/d";
    process.env.DATABASE_CORE_URL = "postgresql://c@h/d";
    process.env.DATABASE_WORKER_URL = "postgresql://w@h/d";
    process.env.DATABASE_ADMIN_URL = "postgresql://a@h/d";
    expect(() => mod.assertRuntimeRoleSeparation()).not.toThrow();
  });
});
