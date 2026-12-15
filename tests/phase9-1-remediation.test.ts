import { randomBytes, scryptSync } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { __resetDbClients, runtimePrisma } from '../src/lib/db/clients';
import { DEMO_ROLES } from '../src/lib/demo/config';
import { resetSyntheticDemoDb } from '../src/lib/demo/synthetic-prisma';
import { createSession, login } from '../src/lib/auth';
import { COOKIE_NAME } from '../src/lib/secret';
import { calculateFeeSplit, officialRateForNewCommission } from '../src/lib/commission';
import { computePartnerEscrowSummary } from '../src/lib/server/partner-settlement';
import * as identityStore from '../src/lib/server/identity-store';
import { GET as usersGet, POST as usersPost, PUT as usersPut } from '../src/app/api/users/route';
import { POST as pelangganPost } from '../src/app/api/pelanggan/route';
import { PUT as pelangganPut } from '../src/app/api/pelanggan/[id]/route';
import { GET as payoutsGet, POST as payoutsPost, PATCH as payoutsPatch } from '../src/app/api/core/payouts/route';
import { proxy } from '../src/proxy';

const secret = randomBytes(32).toString('hex');
const passwords = Object.fromEntries(DEMO_ROLES.map((role) => [role, randomBytes(24).toString('base64url')]));
let hashes: string;
const origin = 'https://wastepay-demo.vercel.app';
const DEMO_TENANT_PRIMARY = 'tenant-pilot-upsheru';
const DEMO_TENANT_SECONDARY = 'tenant-demo-sawangan';

const baseDemoEnv = {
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
    ...baseDemoEnv,
    WASTEPAY_DEMO_SESSION_SECRET: secret,
    WASTEPAY_DEMO_PASSWORD_HASHES: hashes,
  })) {
    vi.stubEnv(k, v);
  }
}

function makeReq(
  path: string,
  opts: { method?: string; body?: unknown; cookie?: string; host?: string; originHeader?: string } = {}
) {
  const method = opts.method ?? 'GET';
  const host = opts.host ?? 'wastepay-demo.vercel.app';
  const baseUrl = `https://${host}`;
  return new NextRequest(baseUrl + path, {
    method,
    headers: {
      host,
      ...(method !== 'GET' ? { origin: opts.originHeader ?? baseUrl, 'content-type': 'application/json' } : {}),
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

describe('Phase 9.1 Task A: Fail-closed demo SQL & zero unsafe raw interfaces', () => {
  it('omits $queryRawUnsafe and $executeRawUnsafe from runtimePrisma in demo mode', () => {
    stubDemoEnv();
    const db = runtimePrisma as unknown as Record<string, unknown>;
    expect(db.$queryRawUnsafe).toBeUndefined();
    expect(db.$executeRawUnsafe).toBeUndefined();
  });

  it('rejects arbitrary SQL payloads fail-closed on $queryRaw and $executeRaw', async () => {
    stubDemoEnv();
    const queryRaw = runtimePrisma.$queryRaw.bind(runtimePrisma) as unknown as (
      strings: TemplateStringsArray,
      ...values: unknown[]
    ) => Promise<unknown>;
    const executeRaw = runtimePrisma.$executeRaw.bind(runtimePrisma) as unknown as (
      strings: TemplateStringsArray,
      ...values: unknown[]
    ) => Promise<unknown>;

    await expect(queryRaw(['SELECT * FROM pg_shadow'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(queryRaw(['SELECT id FROM "User" UNION SELECT id FROM "Tenant"'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(queryRaw(['DROP TABLE "Pelanggan"; SELECT 1'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(executeRaw(['DELETE FROM "Tagihan" WHERE 1=1'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(executeRaw(['ALTER TABLE "User" ADD COLUMN pwn text'] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
    await expect(executeRaw(['UPDATE "Tagihan" SET status = \'lunas\''] as unknown as TemplateStringsArray)).rejects.toThrow(/prohibited in demo mode/);
  });
});

describe('Phase 9.1 Task B: Superadmin user management authorization & tenant boundaries', () => {
  it('allows demo.superadmin to list users and selectable tenants via GET /api/users without membership failure', async () => {
    stubDemoEnv();
    const superCookie = await loginCookie('superadmin');
    const res = await usersGet(makeReq('/api/users?meta=1', { cookie: superCookie }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.users)).toBe(true);
    expect(body.users.length).toBeGreaterThanOrEqual(6);
    expect(Array.isArray(body.tenants)).toBe(true);
    expect(body.tenants.some((t: { id: string }) => t.id === DEMO_TENANT_PRIMARY)).toBe(true);
  });

  it('denies non-admin demo roles on /api/users and prevents tenant admin from cross-tenant or superadmin escalation', async () => {
    stubDemoEnv();
    for (const deniedRole of ['kasir', 'petugas', 'pelanggan', 'operasional'] as const) {
      const cookie = await loginCookie(deniedRole);
      const res = await usersGet(makeReq('/api/users', { cookie }));
      expect(res.status).toBe(403);
    }

    const adminCookie = await loginCookie('admin');
    const adminListRes = await usersGet(makeReq('/api/users', { cookie: adminCookie }));
    expect(adminListRes.status).toBe(200);
    const adminList = await adminListRes.json();
    expect(Array.isArray(adminList)).toBe(true);
    for (const u of adminList) {
      expect(u.tenantId).toBe(DEMO_TENANT_PRIMARY);
    }

    // Tenant admin cannot create superadmin or user in another tenant
    const escalateRes = await usersPost(
      makeReq('/api/users', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          nama: 'Rogue Superadmin',
          email: 'rogue-superadmin@demo.invalid',
          password: randomBytes(12).toString('base64url'),
          role: 'superadmin',
        },
      })
    );
    expect(escalateRes.status).toBe(403);

    // Tenant admin cannot create a user inside another tenant (server forces actor.tenantId)
    // and cannot modify a user belonging to another tenant (403)
    const crossTenantCreateRes = await usersPost(
      makeReq('/api/users', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          nama: 'Cross Tenant Ignored Staff',
          email: 'cross-user@demo.invalid',
          password: randomBytes(12).toString('base64url'),
          role: 'kasir',
          tenantId: DEMO_TENANT_SECONDARY,
        },
      })
    );
    expect(crossTenantCreateRes.status).toBe(201);
    const createdStaff = await crossTenantCreateRes.json();
    expect(createdStaff.tenantId).toBe(DEMO_TENANT_PRIMARY);

    // Sawangan user created by superadmin cannot be modified by upsheru admin (403)
    const superCookie = await loginCookie('superadmin');
    const sawanganCreateRes = await usersPost(
      makeReq('/api/users', {
        method: 'POST',
        cookie: superCookie,
        body: {
          nama: 'Sawangan Staff',
          email: 'sawangan-staff@demo.invalid',
          password: randomBytes(12).toString('base64url'),
          role: 'kasir',
          tenantId: DEMO_TENANT_SECONDARY,
        },
      })
    );
    expect(sawanganCreateRes.status).toBe(201);
    const sawanganStaff = await sawanganCreateRes.json();
    expect(sawanganStaff.tenantId).toBe(DEMO_TENANT_SECONDARY);

    const crossTenantEditRes = await usersPut(
      makeReq('/api/users', {
        method: 'PUT',
        cookie: adminCookie,
        body: { id: sawanganStaff.id, nama: 'Tampered' },
      })
    );
    expect(crossTenantEditRes.status).toBe(403);
  });

  it('preserves strict live-mode denial for superadmin on non-core tenant hosts', async () => {
    vi.stubEnv('WASTEPAY_APP_MODE', 'live');
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('JWT_SECRET', secret);

    vi.spyOn(identityStore, 'findSessionIdentity').mockResolvedValue({
      id: 1,
      nama: 'Platform Superadmin',
      email: 'platform-admin@demo.invalid',
      role: 'superadmin',
      tenantId: 'tenant-core-o2w',
      aktif: true,
      tokenVersion: 0,
      customerId: null,
    });

    const liveSuperToken = await createSession({
      id: 1,
      nama: 'Platform Superadmin',
      email: 'platform-admin@demo.invalid',
      role: 'superadmin',
      tenantId: 'tenant-core-o2w',
      tokenVersion: 0,
    });
    const req = makeReq('/api/users', {
      host: 'upsheru.com',
      cookie: `${COOKIE_NAME}=${liveSuperToken}`,
    });
    const proxyRes = await proxy(req);
    expect(proxyRes.status).toBe(403);

    const handlerRes = await usersGet(req);
    expect(handlerRes.status).toBe(403);
  });
});

describe('Phase 9.1 Task C: Residential estate houseId integration & tenant scope', () => {
  it('supports houseId assignment on POST /api/pelanggan, reassignment/unassignment on PUT /api/pelanggan/[id], and rejects invalid or cross-tenant houseId', async () => {
    stubDemoEnv();
    const adminCookie = await loginCookie('admin');

    // Seed two vacant units inside tenant-pilot-upsheru (estate 1); house 21 belongs to tenant-demo-sawangan
    const unitA = await runtimePrisma.house.create({
      data: {
        tenantId: DEMO_TENANT_PRIMARY,
        estateId: 1,
        kode: 'VAC-01',
        alamat: 'Blok Test Vacant 1',
        status: 'aktif',
      },
    });
    const unitB = await runtimePrisma.house.create({
      data: {
        tenantId: DEMO_TENANT_PRIMARY,
        estateId: 1,
        kode: 'VAC-02',
        alamat: 'Blok Test Vacant 2',
        status: 'aktif',
      },
    });
    const vacantHouseId = unitA.id;
    const secondaryHouseId = unitB.id;
    // Houses 1..30 belong to tenant-pilot-upsheru; Houses 31..40 belong to tenant-demo-sawangan
    const crossTenantHouseId = 31;

    // 1. Register customer linked to valid vacant houseId
    const createRes = await pelangganPost(
      makeReq('/api/pelanggan', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          nama: 'Warga Estate Uji',
          noTelepon: '08000088101',
          alamat: 'Blok Test No. 3',
          kategori: 'level_1',
          kelurahanId: 1,
          zonaId: 1,
          houseId: vacantHouseId,
        },
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.houseId).toBe(vacantHouseId);

    const activeOccAfterCreate = await runtimePrisma.occupancy.findFirst({
      where: { houseId: vacantHouseId, selesai: null },
    });
    expect(activeOccAfterCreate?.pelangganId).toBe(created.id);

    // 2. Duplicate house assignment must return 409
    const dupRes = await pelangganPost(
      makeReq('/api/pelanggan', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          nama: 'Warga Duplikat Unit',
          noTelepon: '08000088102',
          alamat: 'Blok Test No. 3B',
          kategori: 'level_1',
          kelurahanId: 1,
          zonaId: 1,
          houseId: vacantHouseId,
        },
      })
    );
    expect(dupRes.status).toBe(409);

    // 3. Reassign to another vacant unit in same tenant -> updates occupancy
    const reassignRes = await pelangganPut(
      makeReq(`/api/pelanggan/${created.id}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: { houseId: secondaryHouseId },
      }),
      { params: Promise.resolve({ id: String(created.id) }) }
    );
    expect(reassignRes.status).toBe(200);
    const reassigned = await reassignRes.json();
    expect(reassigned.houseId).toBe(secondaryHouseId);

    const oldOcc = await runtimePrisma.occupancy.findFirst({
      where: { houseId: vacantHouseId, pelangganId: created.id },
    });
    expect(oldOcc?.selesai).not.toBeNull();
    const newOcc = await runtimePrisma.occupancy.findFirst({
      where: { houseId: secondaryHouseId, pelangganId: created.id, selesai: null },
    });
    expect(newOcc).not.toBeNull();

    // 4. Invalid houseId format and non-existent houseId rejected
    const badFormatRes = await pelangganPut(
      makeReq(`/api/pelanggan/${created.id}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: { houseId: 'invalid-unit' },
      }),
      { params: Promise.resolve({ id: String(created.id) }) }
    );
    expect(badFormatRes.status).toBe(400);

    const missingHouseRes = await pelangganPut(
      makeReq(`/api/pelanggan/${created.id}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: { houseId: 999999 },
      }),
      { params: Promise.resolve({ id: String(created.id) }) }
    );
    expect(missingHouseRes.status).toBe(404);

    // 5. Cross-tenant houseId denial (403)
    const crossTenantRes = await pelangganPut(
      makeReq(`/api/pelanggan/${created.id}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: { houseId: crossTenantHouseId },
      }),
      { params: Promise.resolve({ id: String(created.id) }) }
    );
    expect(crossTenantRes.status).toBe(403);

    // 6. Unassign houseId -> null
    const unassignRes = await pelangganPut(
      makeReq(`/api/pelanggan/${created.id}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: { houseId: null },
      }),
      { params: Promise.resolve({ id: String(created.id) }) }
    );
    expect(unassignRes.status).toBe(200);
    const unassigned = await unassignRes.json();
    expect(unassigned.houseId).toBeNull();
  });
});

describe('Phase 9.1 Task D: Synthetic partner settlement & commission preservation', () => {
  it('preserves MITRA 5% and WASTEPAY 10% commission split rules', () => {
    expect(officialRateForNewCommission('MITRA')).toEqual({ sumberAkuisisi: 'MITRA', ratePersen: 5 });
    expect(officialRateForNewCommission('WASTEPAY')).toEqual({ sumberAkuisisi: 'WASTEPAY', ratePersen: 10 });

    const mitraOnline = calculateFeeSplit({
      tarif: 50000,
      sumberAkuisisi: 'MITRA',
      isOnlinePoolPayment: true,
    });
    expect(mitraOnline.feeWastePay).toBe(2500);
    expect(mitraOnline.hakBersihMitra).toBe(47500);

    const wastepayOnline = calculateFeeSplit({
      tarif: 50000,
      sumberAkuisisi: 'WASTEPAY',
      isOnlinePoolPayment: true,
    });
    expect(wastepayOnline.feeWastePay).toBe(5000);
    expect(wastepayOnline.hakBersihMitra).toBe(45000);
  });

  it('executes full simulated TenantPayout settlement lifecycle with authorization, duplicate guard, integer math, and audit trail', async () => {
    stubDemoEnv();
    const superCookie = await loginCookie('superadmin');
    const adminCookie = await loginCookie('admin');
    const kasirCookie = await loginCookie('kasir');

    // Kasir must be denied
    const kasirRes = await payoutsGet(makeReq('/api/core/payouts', { cookie: kasirCookie }));
    expect(kasirRes.status).toBe(403);

    const beforeEscrow = await computePartnerEscrowSummary(runtimePrisma as never, DEMO_TENANT_PRIMARY);
    expect(beforeEscrow.availableForNewRequest).toBeGreaterThan(50000);

    // Reject fractional currency (non-integer Rupiah)
    const floatRes = await payoutsPost(
      makeReq('/api/core/payouts', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          tenantId: DEMO_TENANT_PRIMARY,
          totalNominal: 10000.5,
        },
      })
    );
    expect(floatRes.status).toBe(400);

    // Reject cross-tenant request from tenant admin
    const crossPostRes = await payoutsPost(
      makeReq('/api/core/payouts', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          tenantId: DEMO_TENANT_SECONDARY,
          totalNominal: 25000,
        },
      })
    );
    expect(crossPostRes.status).toBe(403);

    // Valid integer settlement request created by admin for own tenant
    const reqAmount = 50000;
    const idemKey = 'settlement-phase91-001';
    const createRes = await payoutsPost(
      makeReq('/api/core/payouts', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          tenantId: DEMO_TENANT_PRIMARY,
          totalNominal: reqAmount,
          biayaTransfer: 0,
          catatan: 'Uji settlement simulasi',
          idempotencyKey: idemKey,
        },
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    expect(createdBody.payout.status).toBe('proses');
    expect(createdBody.payout.totalNominal).toBe(reqAmount);
    expect(createdBody.payout.nominalDiterima).toBe(reqAmount);

    // Duplicate idempotency key or duplicate pending amount must be blocked (409)
    const dupIdemRes = await payoutsPost(
      makeReq('/api/core/payouts', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          tenantId: DEMO_TENANT_PRIMARY,
          totalNominal: 60000,
          idempotencyKey: idemKey,
        },
      })
    );
    expect(dupIdemRes.status).toBe(409);

    // Tenant admin cannot approve or disburse their own payout (403)
    const adminApproveRes = await payoutsPatch(
      makeReq('/api/core/payouts', {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          payoutId: createdBody.payout.id,
          action: 'approve_disburse',
        },
      })
    );
    expect(adminApproveRes.status).toBe(403);

    // Superadmin approves & runs simulated disbursement
    const approveRes = await payoutsPatch(
      makeReq('/api/core/payouts', {
        method: 'PATCH',
        cookie: superCookie,
        body: {
          payoutId: createdBody.payout.id,
          action: 'approve_disburse',
        },
      })
    );
    expect(approveRes.status).toBe(200);
    const approveBody = await approveRes.json();
    expect(approveBody.payout.status).toBe('berhasil');
    expect(approveBody.payout.buktiTransfer).toMatch(/^SIMULASI-DISBURSE-/);
    expect(approveBody.ledger.tipe).toBe('DEBIT_PAYOUT');
    expect(approveBody.ledger.nominalNet).toBe(-reqAmount);

    // Re-approving an already settled payout fails cleanly (409)
    const replayApproveRes = await payoutsPatch(
      makeReq('/api/core/payouts', {
        method: 'PATCH',
        cookie: superCookie,
        body: {
          payoutId: createdBody.payout.id,
          action: 'approve_disburse',
        },
      })
    );
    expect(replayApproveRes.status).toBe(409);

    // Audit trail created for both request and simulated disbursement
    const logs = await runtimePrisma.auditLog.findMany({
      where: { entitas: 'TenantPayout', entitasId: createdBody.payout.id },
    });
    expect(logs.length).toBeGreaterThanOrEqual(2);
  });
});
