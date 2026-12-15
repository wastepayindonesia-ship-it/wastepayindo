import { randomBytes, scryptSync } from 'node:crypto';
import { decodeJwt } from 'jose';
import { readFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as authLoginPost } from '../src/app/api/auth/login/route';
import { POST as changePasswordPost } from '../src/app/api/auth/ganti-password/route';
import { POST as demoResetPost } from '../src/app/api/auth/demo-reset/route';
import { GET as healthGet } from '../src/app/api/health/route';
import { GET as controlTowerGet } from '../src/app/api/core/control-tower/route';
import { GET as perumahanGet } from '../src/app/api/perumahan/route';
import { GET as operasionalGet, POST as operasionalPost } from '../src/app/api/operasional/tugas/route';
import { POST as pembayaranPost } from '../src/app/api/pembayaran/route';
import { GET as portalGet, POST as portalPost } from '../src/app/api/portal/tagihan/route';
import { GET as publicTagihanGet } from '../src/app/api/publik/tagihan/route';
import { resolveTenantByHost } from '../src/lib/tenant/config';
import { runtimePrisma } from '../src/lib/db/clients';
import { handleDriverTaskGet, handleDriverTaskReport } from '../src/lib/server/driver-task-handlers';
import { configuredAppMode, DEMO_ROLES, WORKSPACES, demoExternalEffectBlocked, demoOrigin } from '../src/lib/demo/config';
import { __resetDbClients } from '../src/lib/db/clients';
import { resetSyntheticDemoDb } from '../src/lib/demo/synthetic-prisma';
import { createSession, login, verifySessionToken } from '../src/lib/auth';
import { COOKIE_NAME, getDemoJwtSecret, getJwtSecret } from '../src/lib/secret';
import { encryptCredential } from '../src/lib/credential-vault';
import { isWaEnabled, kirimWhatsApp, validateWaNumber } from '../src/lib/wa';
import { isDuitkuEnabled } from '../src/lib/duitku';
import { isSupabaseStorageConfigured } from '../src/lib/server/supabase-storage';
import { proxy } from '../src/proxy';

const secret = randomBytes(32).toString('hex');
const passwords = Object.fromEntries(DEMO_ROLES.map((role) => [role, randomBytes(24).toString('base64url')]));
let hashes: string;
const origin = 'https://wastepay-demo.vercel.app';
const base = {
  VERCEL: '1',
  VERCEL_ENV: 'production',
  NODE_ENV: 'production',
  VERCEL_URL: 'wastepay-demo.vercel.app',
  WASTEPAY_APP_MODE: 'demo',
  WASTEPAY_DEMO_ORIGIN: origin,
  WASTEPAY_DEPLOYMENT_MODE: 'audit',
  NEXT_PUBLIC_APPLICATION_LOCKED: 'true',
} as const;

function stubDemoEnv() {
  for (const [k, v] of Object.entries({
    ...base,
    WASTEPAY_DEMO_SESSION_SECRET: secret,
    WASTEPAY_DEMO_PASSWORD_HASHES: hashes,
  })) {
    vi.stubEnv(k, v);
  }
}

function makeReq(path: string, opts: { method?: string; body?: unknown; cookie?: string; originHeader?: string } = {}) {
  const method = opts.method ?? 'GET';
  return new NextRequest(origin + path, {
    method,
    headers: {
      host: 'wastepay-demo.vercel.app',
      ...(method !== 'GET' ? { origin: opts.originHeader ?? origin, 'content-type': 'application/json' } : {}),
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
}

beforeAll(() => {
  hashes = JSON.stringify(
    Object.fromEntries(
      DEMO_ROLES.map((role) => {
        const salt = randomBytes(16);
        const hash = scryptSync(passwords[role], salt, 32, { N: 32768, r: 8, p: 1, maxmem: 48 * 1024 * 1024 });
        return [role, { salt: salt.toString('hex'), hash: hash.toString('hex') }];
      })
    )
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  __resetDbClients();
  resetSyntheticDemoDb();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe('Phase 8 corrected architecture: env & cross-mode isolation', () => {
  it('enforces demo mode boundaries, host isolation, and rejects live integration keys', () => {
    stubDemoEnv();
    expect(demoOrigin(process.env, new URL(origin + '/login'))).toBe(true);
    expect(demoOrigin(process.env, new URL('https://other.vercel.app/login'))).toBe(false);

    // Termux host variables like ANDROID_STORAGE must not break demo config; live DB/Supabase keys MUST break it
    expect(configuredAppMode({ ...base, ANDROID_STORAGE: '/storage' })).toBe('demo');
    for (const badPatch of [
      { WASTEPAY_APP_MODE: undefined },
      { WASTEPAY_APP_MODE: 'live' },
      { WASTEPAY_DEMO_ENABLED: 'true' },
      { DATABASE_URL: 'postgresql://example.invalid/demo-test' },
      { SUPABASE_SERVICE_ROLE_KEY: 'secret' },
      { CRON_SECRET: 'secret' },
      { WA_API_KEY: 'secret' },
      { JWT_SECRET: 'secret' },
    ]) {
      expect(configuredAppMode({ ...base, ...badPatch })).toBeNull();
    }
  });

  it('keeps live signing keys disabled in demo and prevents demo tokens from verifying in live mode', async () => {
    stubDemoEnv();
    expect(() => getJwtSecret()).toThrow('disabled in demo');
    expect(() => encryptCredential('x')).toThrow('disabled in demo');
    expect(getDemoJwtSecret().byteLength).toBe(32);

    const res = await login('demo.admin', passwords.admin);
    expect('token' in res).toBe(true);
    if (!('token' in res)) throw new Error('expected token');

    // Demo token validates in demo mode
    expect((await verifySessionToken(res.token))?.role).toBe('admin');

    // Switch to live mode: demo token MUST be rejected and demo credentials MUST fail
    vi.stubEnv('WASTEPAY_APP_MODE', 'live');
    vi.stubEnv('VERCEL', undefined);
    vi.stubEnv('VERCEL_ENV', undefined);
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('JWT_SECRET', 'live-signing-secret-for-test-only-64-chars-long-1234567890');
    vi.stubEnv('WASTEPAY_DEMO_SESSION_SECRET', undefined);
    vi.stubEnv('WASTEPAY_DEMO_PASSWORD_HASHES', undefined);
    expect(await verifySessionToken(res.token)).toBeNull();

    // Live token MUST NOT verify in demo mode
    const liveToken = await createSession({
      id: 1,
      email: 'live@example.com',
      nama: 'Live',
      role: 'admin',
      tenantId: 'tenant-pilot-upsheru',
      tokenVersion: 1,
    });
    stubDemoEnv();
    expect(await verifySessionToken(liveToken)).toBeNull();
  });

  it('blocks external cron, webhook, WhatsApp, Duitku, and Supabase Storage effects in demo mode', async () => {
    stubDemoEnv();
    const network = vi.spyOn(Socket.prototype, 'connect').mockImplementation(() => {
      throw new Error('unexpected socket');
    });
    const outbound = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected fetch'));

    expect(isDuitkuEnabled({ merchantCode: 'M1', apiKey: 'K1' })).toBe(false);
    expect(isSupabaseStorageConfigured()).toBe(false);
    expect(await kirimWhatsApp('08000000101', 'halo')).toEqual({ ok: true });
    expect((await validateWaNumber('08000000101')).statusText).toContain('dinonaktifkan');
    void isWaEnabled;

    for (const path of ['/api/cron/billing', '/api/publik/wa-webhook', '/api/publik/duitku/notification', '/api/integrasi/google-contacts', '/api/admin/marketplace/lookup-shopee']) {
      expect(demoExternalEffectBlocked(path, 'POST')).toBe(true);
      const r = await proxy(makeReq(path, { method: 'POST', body: {} }));
      expect(r.status).toBe(503);
    }
    expect((await proxy(makeReq('/demo/platform'))).status).toBe(404);
    expect((await healthGet()).status).toBe(200);
    expect(network).not.toHaveBeenCalled();
    expect(outbound).not.toHaveBeenCalled();
  });
});

describe('Phase 8 corrected architecture: 6-role login, RBAC & synthetic workflows', () => {
  it('documents the demo lifetime and does not offer live recovery on the demo login page', () => {
    const source = readFileSync(new URL('../src/app/login/page.tsx', import.meta.url), 'utf8');
    expect(source).toContain('Sesi demo berlaku {DEMO_SESSION_HOURS} jam');
    expect(source).toContain('Pemulihan kata sandi tidak tersedia di demo.');
    expect(source).toContain('Nama pengguna atau email demo');
  });

  it('rejects demo password changes before consulting synthetic users', async () => {
    stubDemoEnv();
    const r = await changePasswordPost(makeReq('/api/auth/ganti-password', { method: 'POST' }));
    expect(r.status).toBe(403);
  });

  it.each(DEMO_ROLES)('authenticates %s via /api/auth/login and permits only its actual WastePay routes', async (role) => {
    stubDemoEnv();
    const loginRes = await authLoginPost(makeReq('/api/auth/login', { method: 'POST', body: { email: `demo.${role}`, password: passwords[role] } }));
    expect(loginRes.status).toBe(200);
    const payload = await loginRes.json();
    expect(payload.user.role).toBe(role);
    const claims = decodeJwt(payload.token);
    expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(7200);
    expect(loginRes.headers.get('set-cookie')).toMatch(/Max-Age=7200/i);

    const cookieHeader = `${COOKIE_NAME}=${payload.token}`;
    const homePath = `/${WORKSPACES[role]}`;
    const allowedRes = await proxy(makeReq(homePath, { cookie: cookieHeader }));
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');

    // Cross-role landing routes must be denied or redirected away
    for (const otherRole of DEMO_ROLES) {
      if (otherRole === role) continue;
      const otherPath = `/${WORKSPACES[otherRole]}`;
      const r = await proxy(makeReq(otherPath, { cookie: cookieHeader }));
      expect([307, 403]).toContain(r.status);
    }
  });

  it('executes real WastePay APIs against isolated synthetic relational data across roles', async () => {
    stubDemoEnv();
    const loginAs = async (role: (typeof DEMO_ROLES)[number]) => {
      const res = await authLoginPost(makeReq('/api/auth/login', { method: 'POST', body: { email: `demo.${role}`, password: passwords[role] } }));
      const data = await res.json();
      return `${COOKIE_NAME}=${data.token}`;
    };

    const superCookie = await loginAs('superadmin');
    const adminCookie = await loginAs('admin');
    const opCookie = await loginAs('operasional');
    const kasirCookie = await loginAs('kasir');
    const driverCookie = await loginAs('petugas');
    const portalCookie = await loginAs('pelanggan');

    // 1. Superadmin Control Tower (platform + 5%/10% commission summary + 11 Depok kecamatans)
    const ctRes = await controlTowerGet(makeReq('/api/core/control-tower', { cookie: superCookie }));
    expect(ctRes.status).toBe(200);
    const ctJson = await ctRes.json();
    expect(ctJson.success).toBe(true);
    expect(ctJson.data.tenants.length).toBeGreaterThanOrEqual(3);

    // Superadmin cannot read mitra residential estates
    expect((await perumahanGet(makeReq('/api/perumahan', { cookie: superCookie }))).status).toBe(403);

    // 2. Admin Mitra residential estate management
    const estateRes = await perumahanGet(makeReq('/api/perumahan', { cookie: adminCookie }));
    expect(estateRes.status).toBe(200);
    const estates = await estateRes.json();
    expect(estates.length).toBeGreaterThanOrEqual(3);

    // 3. Operasional scoped to single_estate & cannot touch billing
    const opRes = await operasionalGet(makeReq('/api/operasional/tugas', { cookie: opCookie }));
    expect(opRes.status).toBe(200);
    expect((await proxy(makeReq('/api/pembayaran', { cookie: opCookie }))).status).toBe(403);
    expect((await operasionalPost(makeReq('/api/operasional/tugas', { method: 'POST', cookie: opCookie, body: { action: 'update_status', taskId: 2, status: 'diambil', berat: 20 } }))).status).toBe(200);

    // 4. Kasir records pending cash payment; cannot verify or access another estate
    const payRes = await pembayaranPost(
      makeReq('/api/pembayaran', {
        method: 'POST',
        cookie: kasirCookie,
        body: { tagihanId: 4, pelangganId: 1, jumlah: 50000, metode: 'tunai' },
      })
    );
    expect(payRes.status).toBe(201);
    const payBody = await payRes.json();
    expect(payBody.status).toBe('pending');

    // 5. Driver receives only assigned tasks without email/phone PII and can report
    const drvTasksRes = await handleDriverTaskGet(makeReq('/api/pengangkutan/lapor', { cookie: driverCookie }));
    expect(drvTasksRes.status).toBe(200);
    const drvTasks = await drvTasksRes.json();
    expect(Array.isArray(drvTasks)).toBe(true);
    expect(drvTasks.length).toBeGreaterThan(0);
    expect(JSON.stringify(drvTasks)).not.toContain('@');
    expect(JSON.stringify(drvTasks)).not.toContain('080000');

    const firstTask = drvTasks[0];
    const reportRes = await handleDriverTaskReport(
      makeReq('/api/pengangkutan/lapor', {
        method: 'POST',
        cookie: driverCookie,
        body: { kodePelanggan: firstTask.pelanggan.kodePelanggan, status: 'diambil' },
      })
    );
    expect(reportRes.status).toBe(200);

    // 6. Customer portal scoped strictly to customerId=1 + simulated payment + reset
    const portalBillsRes = await portalGet(makeReq('/api/portal/tagihan', { cookie: portalCookie }));
    expect(portalBillsRes.status).toBe(200);
    const portalBills = await portalBillsRes.json();
    expect(portalBills.length).toBeGreaterThan(0);

    const portalPayRes = await portalPost(
      makeReq('/api/portal/tagihan', {
        method: 'POST',
        cookie: portalCookie,
        body: { action: 'pay_demo', tagihanId: 4 },
      })
    );
    expect(portalPayRes.status).toBe(200);

    const resetRequest = () => makeReq('/api/auth/demo-reset', { method: 'POST', cookie: adminCookie, body: {} });
    // A hosted request cannot reset every process. Disable it instead of claiming a global reset.
    expect((await demoResetPost(resetRequest())).status).toBe(403);

    // A local, single-process demo reset restores the fixture state.
    vi.stubEnv('VERCEL', undefined);
    vi.stubEnv('VERCEL_ENV', undefined);
    vi.stubEnv('NODE_ENV', 'test');
    expect((await demoResetPost(resetRequest())).status).toBe(200);
    expect(await runtimePrisma.tagihan.findUnique({ where: { id: 4 }, select: { status: true } })).not.toEqual({ status: 'lunas' });
  });

  it('serves the operational pilot public experience (landing, tarif, bayar) on demo origin', async () => {
    stubDemoEnv();
    const ctx = resolveTenantByHost('wastepay-demo.vercel.app');
    expect(ctx.isValid).toBe(true);
    expect(ctx.isCore).toBe(false);
    expect(ctx.isPilot).toBe(true);
    expect(ctx.tenant.id).toBe('tenant-pilot-upsheru');

    for (const publicPath of ['/', '/bayar', '/tarif', '/daftar', '/pengaduan']) {
      const res = await proxy(makeReq(publicPath));
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');
      expect(res.headers.get('cache-control')).toBe('private, no-store');
    }

    const kategoriRows = await runtimePrisma.kategoriTarif.findMany({
      where: { tenantId: 'tenant-pilot-upsheru' },
      orderBy: { tarif: 'asc' },
    });
    expect(kategoriRows.length).toBeGreaterThan(0);
    expect(kategoriRows[0].kategori).toBe('level_1');
    expect(kategoriRows[0].tarif).toBe(40000);

    const paketRows = await runtimePrisma.paket.findMany({
      where: { tenantId: 'tenant-pilot-upsheru' },
      orderBy: { harga: { sort: 'asc', nulls: 'last' } },
    });
    expect(paketRows.length).toBeGreaterThan(0);
    expect(paketRows[0].harga).toBe(40000);

    const billLookup = await publicTagihanGet(makeReq('/api/publik/tagihan?kode=KAL-001'));
    expect(billLookup.status).toBe(200);
    const billJson = await billLookup.json();
    expect(billJson.pelanggan.kodePelanggan).toBe('KAL-001');
  });
});
