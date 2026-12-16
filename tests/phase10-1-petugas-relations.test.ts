import { randomBytes, scryptSync } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { __resetDbClients } from '../src/lib/db/clients';
import { DEMO_ROLES } from '../src/lib/demo/config';
import { resetSyntheticDemoDb } from '../src/lib/demo/synthetic-prisma';
import { GET as petugasMeGet } from '../src/app/api/petugas/me/route';
import { GET as lokasiPetugasGet } from '../src/app/api/petugas/lokasi/route';

let mockSessionToken: string | undefined;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'session' && mockSessionToken ? { value: mockSessionToken } : undefined,
  }),
  headers: async () => ({ get: () => null }),
}));

const secret = randomBytes(32).toString('hex');
const passwords = Object.fromEntries(
  DEMO_ROLES.map((role) => [role, randomBytes(24).toString('base64url')])
);
let hashes: string;

const baseDemoEnv = {
  VERCEL: '1',
  VERCEL_ENV: 'production',
  NODE_ENV: 'production',
  VERCEL_URL: 'wastepay-demo.vercel.app',
  WASTEPAY_APP_MODE: 'demo',
  WASTEPAY_DEMO_ORIGIN: 'https://wastepay-demo.vercel.app',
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

describe('Phase 10.1 — Petugas relations in synthetic demo client', () => {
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
    mockSessionToken = undefined;
    vi.unstubAllEnvs();
    __resetDbClients();
    resetSyntheticDemoDb();
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('demo synthetic client resolves Petugas.lokasi and Petugas.kelurahan', async () => {
    stubDemoEnv();
    __resetDbClients();
    const { runtimePrisma } = await import('../src/lib/db/clients');

    const profil = await runtimePrisma.petugas.findUnique({
      where: { userId: 9005 },
      select: {
        id: true,
        nama: true,
        jabatan: true,
        wilayahId: true,
        kelurahanId: true,
        kelurahan: { select: { nama: true, kecamatan: true } },
        aktif: true,
        lokasi: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { latitude: true, longitude: true, akurasi: true, createdAt: true },
        },
      },
    });

    expect(profil).toBeTruthy();
    expect(profil!.id).toBe(1);
    expect(profil!.nama).toContain('Budi Santoso');
    expect(profil!.kelurahan).toBeTruthy();
    expect(Array.isArray(profil!.lokasi)).toBe(true);
  });

  it('GET /api/petugas/me returns the linked driver profile for demo.petugas', async () => {
    stubDemoEnv();
    const { NextRequest } = await import('next/server');
    const { login } = await import('../src/lib/auth');
    const { COOKIE_NAME } = await import('../src/lib/secret');

    const result = await login('demo.petugas', passwords.petugas);
    expect('token' in result).toBe(true);
    const token = (result as { token: string }).token;

    mockSessionToken = token;

    const res = await petugasMeGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe(1);
    expect(body.nama).toContain('Budi Santoso');
    expect(body.kelurahan).toBeTruthy();
    expect(body.lokasiTerakhir).toBeNull();
  });

  it('GET /api/petugas/me denies an unauthenticated request with 401', async () => {
    stubDemoEnv();
    const res = await petugasMeGet();
    expect(res.status).toBe(401);
  });

  it('GET /api/petugas/lokasi does not throw for a driver session', async () => {
    stubDemoEnv();
    const { NextRequest } = await import('next/server');
    const { login } = await import('../src/lib/auth');
    const { COOKIE_NAME } = await import('../src/lib/secret');

    const result = await login('demo.petugas', passwords.petugas);
    const token = (result as { token: string }).token;

    mockSessionToken = token;

    const req = new NextRequest('https://wastepay-demo.vercel.app/api/petugas/lokasi', {
      headers: { host: 'wastepay-demo.vercel.app', cookie: `${COOKIE_NAME}=${token}` },
    });
    const res = await lokasiPetugasGet(req);
    expect([200, 403]).toContain(res.status);
  });
});
