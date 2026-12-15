import { randomBytes, scryptSync } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  __resetDbClients,
  corePrisma,
  identityAdminPrisma,
  identityPrisma,
  runtimePrisma,
  workerPrisma,
} from '../src/lib/db/clients';
import { DEMO_ROLES } from '../src/lib/demo/config';
import { resetSyntheticDemoDb } from '../src/lib/demo/synthetic-prisma';
import { login } from '../src/lib/auth';
import { COOKIE_NAME } from '../src/lib/secret';
import { computePartnerEscrowSummary } from '../src/lib/server/partner-settlement';
import { POST as pelangganPost } from '../src/app/api/pelanggan/route';
import { POST as payoutsPost, PATCH as payoutsPatch } from '../src/app/api/core/payouts/route';
import { GET as portalGet, POST as portalPost } from '../src/app/api/portal/tagihan/route';
import { POST as logoutPost } from '../src/app/api/auth/logout/route';

const secret = randomBytes(32).toString('hex');
const passwords = Object.fromEntries(DEMO_ROLES.map((role) => [role, randomBytes(24).toString('base64url')]));
let hashes: string;
const origin = 'https://wastepay-demo.vercel.app';
const DEMO_TENANT_PRIMARY = 'tenant-pilot-upsheru';

function stubDemoEnv() {
  for (const [k, v] of Object.entries({
    VERCEL: '1',
    VERCEL_ENV: 'production',
    NODE_ENV: 'production',
    VERCEL_URL: 'wastepay-demo.vercel.app',
    WASTEPAY_APP_MODE: 'demo',
    WASTEPAY_DEMO_ORIGIN: origin,
    WASTEPAY_DEPLOYMENT_MODE: 'audit',
    NEXT_PUBLIC_APPLICATION_LOCKED: 'true',
    WASTEPAY_DEMO_SESSION_SECRET: secret,
    WASTEPAY_DEMO_PASSWORD_HASHES: hashes,
  })) {
    vi.stubEnv(k, v);
  }
}

function makeReq(path: string, opts: { method?: string; body?: unknown; cookie?: string } = {}) {
  const method = opts.method ?? 'GET';
  return new NextRequest(origin + path, {
    method,
    headers: {
      host: 'wastepay-demo.vercel.app',
      ...(method !== 'GET' ? { origin, 'content-type': 'application/json' } : {}),
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
}

async function loginCookie(role: (typeof DEMO_ROLES)[number]) {
  const res = await login(`demo.${role}`, passwords[role]);
  expect('token' in res && typeof res.token === 'string').toBe(true);
  if (!('token' in res) || !res.token) throw new Error('Demo login failed');
  return `${COOKIE_NAME}=${res.token}`;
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

describe('Phase 9.2 Task B: Strict allowlist SQL & synthetic-to-live client isolation', () => {
  it('routes all 5 Prisma role clients to synthetic store in demo mode and rejects non-allowlisted SQL', async () => {
    stubDemoEnv();
    for (const c of [runtimePrisma, corePrisma, workerPrisma, identityPrisma, identityAdminPrisma]) {
      const rec = c as unknown as Record<string, unknown>;
      expect(rec.$queryRawUnsafe).toBeUndefined();
      expect(rec.$executeRawUnsafe).toBeUndefined();
    }

    const q = runtimePrisma.$queryRaw.bind(runtimePrisma) as unknown as (
      strings: TemplateStringsArray,
      ...values: unknown[]
    ) => Promise<unknown>;

    // Even harmless/non-blacklisted arbitrary queries must fail closed because they are not allowlisted
    await expect(q(['SELECT 1'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(q(['SELECT id FROM "Pelanggan"'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(q(['SELECT count(*) FROM "User"'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(q(['WITH cte AS (SELECT 1) SELECT * FROM cte'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(q(['SELECT id FROM "User" WHERE id = 1 FOR UPDATE'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(q(['SELECT id FROM "House" WHERE id = 1 -- trailing comment\n FOR UPDATE'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);

    // Allowlisted row locks & narrow config read succeed cleanly
    await expect(q(['SELECT id FROM "House" WHERE id = ', ' AND "tenantId" = ', ' FOR UPDATE'] as unknown as TemplateStringsArray, 1, DEMO_TENANT_PRIMARY)).resolves.toEqual([]);
    await expect(q(['SELECT id FROM "Tenant" WHERE id = ', ' FOR UPDATE'] as unknown as TemplateStringsArray, DEMO_TENANT_PRIMARY)).resolves.toEqual([]);
  });

  it('rolls back synthetic $transaction atomically on thrown errors', async () => {
    stubDemoEnv();
    const beforeCount = await runtimePrisma.pelanggan.count();

    await expect(
      runtimePrisma.$transaction(async (tx) => {
        await tx.pelanggan.create({
          data: {
            tenantId: DEMO_TENANT_PRIMARY,
            nama: 'Rollback Target',
            noTelepon: '08000099111',
            kodePelanggan: 'RB-991',
            alamat: 'Blok Rollback 1',
            kategori: 'level_1',
            status: 'aktif',
          },
        });
        throw new Error('forced_rollback');
      })
    ).rejects.toThrow('forced_rollback');

    const afterCount = await runtimePrisma.pelanggan.count();
    expect(afterCount).toBe(beforeCount);
  });
});

describe('Phase 9.2 Task B: Atomic concurrency for estate houses, settlements, logout, and portal complaints', () => {
  it('prevents concurrent duplicate houseId assignment cleanly via atomic transaction serialization', async () => {
    stubDemoEnv();
    const adminCookie = await loginCookie('admin');

    const vacantHouse = await runtimePrisma.house.create({
      data: {
        tenantId: DEMO_TENANT_PRIMARY,
        estateId: 1,
        kode: 'RACE-01',
        alamat: 'Blok Race No. 1',
        status: 'aktif',
      },
    });

    const [resA, resB] = await Promise.all([
      pelangganPost(
        makeReq('/api/pelanggan', {
          method: 'POST',
          cookie: adminCookie,
          body: {
            nama: 'Penghuni Race A',
            noTelepon: '08000077001',
            alamat: 'Blok Race 1A',
            kategori: 'level_1',
            kelurahanId: 1,
            houseId: vacantHouse.id,
          },
        })
      ),
      pelangganPost(
        makeReq('/api/pelanggan', {
          method: 'POST',
          cookie: adminCookie,
          body: {
            nama: 'Penghuni Race B',
            noTelepon: '08000077002',
            alamat: 'Blok Race 1B',
            kategori: 'level_1',
            kelurahanId: 1,
            houseId: vacantHouse.id,
          },
        })
      ),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const activeOccupancies = await runtimePrisma.occupancy.findMany({
      where: { houseId: vacantHouse.id, selesai: null },
    });
    expect(activeOccupancies).toHaveLength(1);
  });

  it('prevents concurrent over-escrow requests and concurrent duplicate disbursements with zero external HTTP fetches', async () => {
    stubDemoEnv();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const adminCookie = await loginCookie('admin');
    const superCookie = await loginCookie('superadmin');

    const escrow = await computePartnerEscrowSummary(runtimePrisma as never, DEMO_TENANT_PRIMARY);
    const overHalf = Math.floor(escrow.availableForNewRequest * 0.65);
    expect(overHalf).toBeGreaterThan(10000);

    // Concurrent payout creation exceeding combined available escrow
    const [req1, req2] = await Promise.all([
      payoutsPost(
        makeReq('/api/core/payouts', {
          method: 'POST',
          cookie: adminCookie,
          body: {
            tenantId: DEMO_TENANT_PRIMARY,
            totalNominal: overHalf,
            idempotencyKey: 'race-req-1',
          },
        })
      ),
      payoutsPost(
        makeReq('/api/core/payouts', {
          method: 'POST',
          cookie: adminCookie,
          body: {
            tenantId: DEMO_TENANT_PRIMARY,
            totalNominal: overHalf + 1000,
            idempotencyKey: 'race-req-2',
          },
        })
      ),
    ]);

    expect([req1.status, req2.status].sort()).toEqual([201, 400]);
    const winningRes = req1.status === 201 ? req1 : req2;
    const winningData = await winningRes.json();
    const payoutId = winningData.payout.id;

    // Concurrent duplicate superadmin disbursements on the same payoutId
    const [app1, app2] = await Promise.all([
      payoutsPatch(
        makeReq('/api/core/payouts', {
          method: 'PATCH',
          cookie: superCookie,
          body: { payoutId, action: 'approve_disburse' },
        })
      ),
      payoutsPatch(
        makeReq('/api/core/payouts', {
          method: 'PATCH',
          cookie: superCookie,
          body: { payoutId, action: 'approve_disburse' },
        })
      ),
    ]);

    expect([app1.status, app2.status].sort()).toEqual([200, 409]);

    const payoutDebits = await runtimePrisma.tenantLedger.findMany({
      where: { tenantId: DEMO_TENANT_PRIMARY, tipe: 'DEBIT_PAYOUT' },
    });
    expect(payoutDebits).toHaveLength(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('supports portal complaints and clean cookie clearing on logout while isolating roles', async () => {
    stubDemoEnv();
    const portalCookie = await loginCookie('pelanggan');

    const getRes = await portalGet(makeReq('/api/portal/tagihan', { cookie: portalCookie }));
    expect(getRes.status).toBe(200);
    const portalRows = await getRes.json();
    expect(Array.isArray(portalRows)).toBe(true);

    const komplainRes = await portalPost(
      makeReq('/api/portal/tagihan', {
        method: 'POST',
        cookie: portalCookie,
        body: {
          action: 'create_complaint',
          jenis: 'tidak_diangkut',
          deskripsi: 'Armada belum melewati blok simulasi hari ini.',
        },
      })
    );
    expect(komplainRes.status).toBe(201);

    const logoutRes = await logoutPost(makeReq('/api/auth/logout', { method: 'POST', cookie: portalCookie }));
    expect(logoutRes.status).toBe(200);
    const setCookieHeader = logoutRes.headers.get('set-cookie') || '';
    expect(setCookieHeader).toContain('Max-Age=0');
  });
});
