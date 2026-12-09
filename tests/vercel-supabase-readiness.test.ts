import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveTenantByHost } from "../src/lib/tenant/config";
import { getSiteUrl } from "../src/lib/seo";
import { appBaseUrl } from "../src/lib/wa";
import { getAppBaseUrl } from "../src/lib/duitku";
import { createPgPool } from "../src/lib/pg-pool";
import {
  isSupabaseStorageConfigured,
  uploadBufferToSupabaseStorage,
} from "../src/lib/server/supabase-storage";
import { persistBase64Image } from "../src/lib/server/media-storage";
import { readJsonCache, writeJsonCacheAtomic } from "../src/lib/server/ephemeral-json-cache";

describe("Vercel + Supabase readiness adapters", () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...savedEnv };
    vi.restoreAllMocks();
  });

  it("resolveTenantByHost: menolak vercel.app liar bila env tidak disetel, dan menerima PRIMARY_TENANT_HOST bila disetel eksplisit", () => {
    delete process.env.PRIMARY_TENANT_HOST;
    delete process.env.APP_HOSTS;
    delete process.env.ALLOW_VERCEL_APP_URL;
    delete process.env.ALLOW_VERCEL_PREVIEW;

    expect(resolveTenantByHost("unregistered-app.vercel.app").isValid).toBe(false);
    expect(resolveTenantByHost("attacker.com").isValid).toBe(false);

    process.env.PRIMARY_TENANT_HOST = "wastepayindo.vercel.app";
    const resolved = resolveTenantByHost("wastepayindo.vercel.app");
    expect(resolved.isValid).toBe(true);
    expect(resolved.isCore).toBe(false);
    expect(resolved.baseUrl).toBe("https://wastepayindo.vercel.app");

    // Host lain tetap ditolak meski PRIMARY_TENANT_HOST disetel
    expect(resolveTenantByHost("other-evil.vercel.app").isValid).toBe(false);

    process.env.PRIMARY_TENANT_MODE = "core";
    const coreResolved = resolveTenantByHost("wastepayindo.vercel.app");
    expect(coreResolved.isValid).toBe(true);
    expect(coreResolved.isCore).toBe(true);
  });

  it("URL helpers: mengizinkan domain vercel.app hanya saat ALLOW_VERCEL_APP_URL=true", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://wastepayindo.vercel.app/";
    delete process.env.ALLOW_VERCEL_APP_URL;

    expect(getSiteUrl()).toBe("https://upsheru.com");
    expect(appBaseUrl()).toBe("https://upsheru.com");
    expect(getAppBaseUrl()).toBe("https://upsheru.com");

    process.env.ALLOW_VERCEL_APP_URL = "true";
    expect(getSiteUrl()).toBe("https://wastepayindo.vercel.app");
    expect(appBaseUrl()).toBe("https://wastepayindo.vercel.app");
    expect(getAppBaseUrl()).toBe("https://wastepayindo.vercel.app");
  });

  it("Supabase Storage: mengunggah buffer dengan header service role dan mengembalikan URL publik HTTPS", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(isSupabaseStorageConfigured()).toBe(false);

    process.env.SUPABASE_URL = "https://demo123.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    process.env.SUPABASE_STORAGE_BUCKET = "wastepay-uploads";
    expect(isSupabaseStorageConfigured()).toBe(true);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => "",
    });
    vi.stubGlobal("fetch", fetchMock);

    const fakePngBase64 =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const url = await persistBase64Image(fakePngBase64, "pelanggan", "tenant-abc");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).toMatch(
      /^https:\/\/demo123\.supabase\.co\/storage\/v1\/object\/wastepay-uploads\/tenants\/tenant-abc\/pelanggan\/pelanggan_\d+_[a-f0-9]+\.png$/
    );
    expect(calledInit.headers.Authorization).toBe("Bearer service-role-secret");
    expect(calledInit.headers.apikey).toBe("service-role-secret");
    expect(url).toMatch(
      /^https:\/\/demo123\.supabase\.co\/storage\/v1\/object\/public\/wastepay-uploads\/tenants\/tenant-abc\/pelanggan\/pelanggan_\d+_[a-f0-9]+\.png$/
    );

    await expect(
      uploadBufferToSupabaseStorage({
        buffer: Buffer.from("abc"),
        objectPath: "/test/a.jpg",
        contentType: "image/jpeg",
      })
    ).resolves.toBe(
      "https://demo123.supabase.co/storage/v1/object/public/wastepay-uploads/test/a.jpg"
    );
  });

  it("createPgPool: membersihkan sslmode, mengaktifkan SSL Supabase, dan memakai max=1 di Vercel", async () => {
    process.env.VERCEL = "1";
    const pool = createPgPool(
      "postgresql://postgres:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true",
      5
    );
    expect(pool.options.max).toBe(1);
    expect(pool.options.connectionString).toBe(
      "postgresql://postgres:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
    );
    expect(pool.options.ssl).toEqual({ rejectUnauthorized: false });
    await pool.end();
  });

  it("ephemeral-json-cache: fallback ke os.tmpdir() saat filesystem utama EROFS", () => {
    const tmpName = `test-cache-${Date.now()}.json`;
    const tmpPath = path.join(os.tmpdir(), tmpName);
    const primaryPath = "/nonexistent-readonly-path/cache.json";

    const mkdirSpy = vi.spyOn(fs, "mkdirSync").mockImplementation((target) => {
      if (String(target).startsWith("/nonexistent-readonly-path")) {
        const err = new Error("EROFS: read-only file system") as NodeJS.ErrnoException;
        err.code = "EROFS";
        throw err;
      }
      return undefined;
    });

    writeJsonCacheAtomic(primaryPath, tmpName, { ok: true, count: 2 });
    mkdirSpy.mockRestore();

    const loaded = readJsonCache(primaryPath, tmpName);
    expect(loaded).toEqual({ ok: true, count: 2 });

    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
  });
});
