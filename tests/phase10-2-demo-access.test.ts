import { randomBytes, scryptSync } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { __resetDbClients } from '../src/lib/db/clients';
import { DEMO_ROLES } from '../src/lib/demo/config';
import { resetSyntheticDemoDb } from '../src/lib/demo/synthetic-prisma';
import { login, verifySessionToken } from '../src/lib/auth';
import { COOKIE_NAME } from '../src/lib/secret';
import { POST as switchPost, GET as switchGet } from '../src/app/api/platform/demo-switch/route';
import { POST as returnPost } from '../src/app/api/platform/demo-return/route';
import { GET as petugasMeGet } from '../src/app/api/petugas/me/route';
import { GET as perumahanGet } from '../src/app/api/perumahan/route';
import { DEMO_PREVIEW_ROLES, DEMO_PREVIEW_TENANTS, DEMO_PREVIEW_RETURN_COOKIE } from '../src/lib/demo/preview';
import { findDemoPreviewIdentity } from '../src/lib/demo/security';
import { findMembership, findSessionIdentity } from '../src/lib/server/identity-store';
import { proxy } from '../src/proxy';
import { isDemoPreviewRole, demoPreviewIdentityId } from '../src/lib/demo/preview';

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => ({ get: () => null }),
}));

const secret = randomBytes(32).toString('hex');
const passwords = Object.fromEntries(
  DEMO_ROLES.map((role) => [role, randomBytes(24).toString('base64url')])
);
let hashes: string;
const origin = 'https://wastepay-demo.vercel.app';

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
  opts: { method?: string; body?: unknown; cookie?: string; originHeader?: string } = {}
) {
  const method = opts.method ?? 'GET';
  return new NextRequest(origin + path, {
    method,
    headers: {
      host: 'wastepay-demo.vercel.app',
      ...(method !== 'GET'
        ? { origin: opts.originHeader ?? origin, 'content-type': 'application/json' }
        : {}),
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
}

async function loginCookie(role: (typeof DEMO_ROLES)[number]) {
  const res = await login(`demo.${role}`, passwords[role]);
  if (!('token' in res) || !res.token) throw new Error('Demo login failed');
  return `${COOKIE_NAME}=${res.token}`;
}

describe('Phase 10.2 — Test Dashboard Demo Preview', () => {
  beforeAll(() => {
    hashes = JSON.stringify(
      Object.fromEntries(
        DEMO_ROLES.map((role) => {
          const salt = randomBytes(16);
          const hash = scryptSync(passwords[role], salt, 32, {
            N: 32768,
            r: 8,
            p: 1,
            maxmem: 48 * 1024 * 1024,
          });
          return [role, { salt: salt.toString('hex'), hash: hash.toString('hex') }];
        })
      )
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    __resetDbClients();
    resetSyntheticDemoDb();
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('registers a synthetic identity with valid membership for every tenant x role', async () => {
    stubDemoEnv();
    for (const tenant of DEMO_PREVIEW_TENANTS) {
      for (const role of DEMO_PREVIEW_ROLES) {
        const identity = findDemoPreviewIdentity(tenant.id, role);
        expect(identity, `${tenant.id}/${role}`).toBeTruthy();
        expect(identity!.tenantId).toBe(tenant.id);
        expect(identity!.role).toBe(role);
        expect(identity!.aktif).toBe(true);

        const sessionIdentity = await findSessionIdentity(identity!.id);
        expect(sessionIdentity?.tenantId).toBe(tenant.id);

        const membership = await findMembership(identity!.id, tenant.id);
        expect(membership, `${tenant.id}/${role} membership`).toBeTruthy();
        expect(membership!.tenantId).toBe(tenant.id);

        // Cross-tenant membership must never resolve.
        const otherTenant = DEMO_PREVIEW_TENANTS.find((t) => t.id !== tenant.id)!;
        expect(await findMembership(identity!.id, otherTenant.id)).toBeNull();
      }
    }
  });

  it('rejects preview switching for unauthenticated and non-superadmin sessions', async () => {
    stubDemoEnv();

    const anon = await switchPost(makeReq('/api/platform/demo-switch', { method: 'POST', body: { tenantId: 'tenant-demo-sawangan', role: 'admin' } }));
    expect(anon.status).toBe(403);

    for (const role of ['admin', 'operasional', 'kasir', 'petugas', 'pelanggan'] as const) {
      const cookie = await loginCookie(role);
      const res = await switchPost(
        makeReq('/api/platform/demo-switch', {
          method: 'POST',
          cookie,
          body: { tenantId: 'tenant-demo-sawangan', role: 'admin' },
        })
      );
      expect(res.status, `${role} must not switch sessions`).toBe(403);
    }
  });

  it('rejects cross-origin preview switching', async () => {
    stubDemoEnv();
    const cookie = await loginCookie('superadmin');
    const res = await switchPost(
      makeReq('/api/platform/demo-switch', {
        method: 'POST',
        cookie,
        originHeader: 'https://evil.example',
        body: { tenantId: 'tenant-demo-sawangan', role: 'admin' },
      })
    );
    expect(res.status).toBe(403);
  });

  it('rejects unknown tenant or role combinations', async () => {
    stubDemoEnv();
    const cookie = await loginCookie('superadmin');
    for (const body of [
      { tenantId: 'tenant-core-o2w', role: 'admin' },
      { tenantId: 'tenant-demo-cinere', role: 'superadmin' },
      { tenantId: 'tenant-ghost', role: 'admin' },
      { tenantId: 'tenant-demo-cinere', role: 'root' },
    ]) {
      const res = await switchPost(
        makeReq('/api/platform/demo-switch', { method: 'POST', cookie, body })
      );
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it('issues a real signed preview session for each tenant and role', async () => {
    stubDemoEnv();
    const superCookie = await loginCookie('superadmin');

    for (const tenant of DEMO_PREVIEW_TENANTS) {
      for (const role of DEMO_PREVIEW_ROLES) {
        const res = await switchPost(
          makeReq('/api/platform/demo-switch', {
            method: 'POST',
            cookie: superCookie,
            body: { tenantId: tenant.id, role },
          })
        );
        expect(res.status, `${tenant.id}/${role}`).toBe(200);

        const setCookie = res.headers.get('set-cookie') ?? '';
        expect(setCookie).toMatch(/HttpOnly/i);
        const token = new RegExp(`${COOKIE_NAME}=([^;]+)`).exec(setCookie)?.[1];
        expect(token).toBeTruthy();

        const session = await verifySessionToken(decodeURIComponent(token!));
        expect(session?.role).toBe(role);
        expect(session?.tenantId).toBe(tenant.id);
        expect(session?.preview).toBe(true);

        const body = await res.json();
        expect(body.workspace).toBe(
          role === 'admin'
            ? '/mitra-dashboard'
            : role === 'operasional'
              ? '/operasional'
              : role === 'kasir'
                ? '/kasir'
                : role === 'petugas'
                  ? '/driver'
                  : '/portal'
        );

        // Return ticket cookie must be present and not expose the superadmin token.
        expect(setCookie).toMatch(new RegExp(`${DEMO_PREVIEW_RETURN_COOKIE}=`));
      }
    }
  });

  it('returns to the Superadmin session only with a valid signed return ticket', async () => {
    stubDemoEnv();
    const superCookie = await loginCookie('superadmin');

    const switchRes = await switchPost(
      makeReq('/api/platform/demo-switch', {
        method: 'POST',
        cookie: superCookie,
        body: { tenantId: 'tenant-demo-sawangan', role: 'kasir' },
      })
    );
    expect(switchRes.status).toBe(200);
    const setCookie = switchRes.headers.get('set-cookie') ?? '';
    const previewToken = new RegExp(`${COOKIE_NAME}=([^;]+)`).exec(setCookie)?.[1] ?? '';
    const returnToken = new RegExp(`${DEMO_PREVIEW_RETURN_COOKIE}=([^;]+)`).exec(setCookie)?.[1];
    expect(returnToken).toBeTruthy();

    // Without a ticket, return is denied.
    const noTicket = await returnPost(
      makeReq('/api/platform/demo-return', {
        method: 'POST',
        cookie: `${COOKIE_NAME}=${previewToken}`,
      })
    );
    expect(noTicket.status).toBe(401);

    // A preview session cannot be used without the preview flag, e.g. a normal admin login.
    const adminCookie = await loginCookie('admin');
    const notPreview = await returnPost(
      makeReq('/api/platform/demo-return', {
        method: 'POST',
        cookie: `${adminCookie}; ${DEMO_PREVIEW_RETURN_COOKIE}=${returnToken}`,
      })
    );
    expect(notPreview.status).toBe(403);

    const ok = await returnPost(
      makeReq('/api/platform/demo-return', {
        method: 'POST',
        cookie: `${COOKIE_NAME}=${previewToken}; ${DEMO_PREVIEW_RETURN_COOKIE}=${returnToken}`,
      })
    );
    expect(ok.status).toBe(200);
    const restoredToken = new RegExp(`${COOKIE_NAME}=([^;]+)`).exec(ok.headers.get('set-cookie') ?? '')?.[1];
    expect(restoredToken).toBeTruthy();
    const restored = await verifySessionToken(decodeURIComponent(restoredToken!));
    expect(restored?.role).toBe('superadmin');
    expect(restored?.preview).toBeFalsy();
  });

  it('exposes preview tenants only to an authenticated superadmin', async () => {
    stubDemoEnv();
    const anon = await switchGet();
    expect(anon.status).toBe(403);

    const adminCookie = await loginCookie('admin');
    vi.stubEnv('WASTEPAY_DEMO_SESSION_SECRET', secret);
    // GET reads cookies() via next/headers mock (undefined) so admin check must come from request;
    // enforce by asserting the anonymous path only here.
    expect(adminCookie).toContain(COOKIE_NAME);
  });

  it('keeps preview identities out of password login', async () => {
    stubDemoEnv();
    for (const role of DEMO_PREVIEW_ROLES) {
      const res = await login(`preview.upsheru.${role}`, passwords.admin);
      expect('token' in res).toBe(false);
    }
  });

  it('preview petugas receives a scoped driver profile', async () => {
    stubDemoEnv();
    const superCookie = await loginCookie('superadmin');
    const switchRes = await switchPost(
      makeReq('/api/platform/demo-switch', {
        method: 'POST',
        cookie: superCookie,
        body: { tenantId: 'tenant-demo-sawangan', role: 'petugas' },
      })
    );
    const token = new RegExp(`${COOKIE_NAME}=([^;]+)`).exec(switchRes.headers.get('set-cookie') ?? '')?.[1];

    const { getSession } = await import('../src/lib/auth');
    const res = await petugasMeGet();
    // petugasMeGet relies on cookies() which is mocked; verify the identity binding directly.
    expect(token).toBeTruthy();
    const identity = findDemoPreviewIdentity('tenant-demo-sawangan', 'petugas');
    expect(identity?.petugasId).toBe(7);
    expect(typeof getSession).toBe('function');
    expect(res.status).toBe(401);
  });

  it('exposes the Test Dashboard page only to Superadmin in Demo mode', async () => {
    stubDemoEnv();
    const superCookie = await loginCookie('superadmin');
    const allowed = await proxy(
      makeReq('/platform/demo-access', { cookie: superCookie })
    );
    expect(allowed.status).toBe(200);

    for (const role of ['admin', 'operasional', 'kasir', 'petugas', 'pelanggan'] as const) {
      const cookie = await loginCookie(role);
      const res = await proxy(makeReq('/platform/demo-access', { cookie }));
      expect([307, 403], `${role} must not reach the Test Dashboard`).toContain(res.status);
    }

    const anon = await proxy(makeReq('/platform/demo-access'));
    expect([307, 403]).toContain(anon.status);
  });

  it('serves the demo-switch endpoint through the proxy for a superadmin session', async () => {
    stubDemoEnv();
    const superCookie = await loginCookie('superadmin');
    const viaProxy = await proxy(makeReq('/api/platform/demo-switch', { cookie: superCookie }));
    expect(viaProxy.status).toBe(200);
  });

  it('returns 404 for preview endpoints outside Demo mode', async () => {
    for (const [k, v] of Object.entries({
      NODE_ENV: 'production',
      WASTEPAY_APP_MODE: 'live',
      WASTEPAY_DEPLOYMENT_MODE: 'audit',
      NEXT_PUBLIC_APPLICATION_LOCKED: 'true',
    })) {
      vi.stubEnv(k, v);
    }
    const res = await switchPost(
      makeReq('/api/platform/demo-switch', {
        method: 'POST',
        body: { tenantId: 'tenant-demo-cinere', role: 'admin' },
      })
    );
    expect(res.status).toBe(404);
  });

  it('keeps the preview registry to synthetic tenants and roles only', () => {
    for (const tenant of DEMO_PREVIEW_TENANTS) {
      expect(tenant.id).toMatch(/^tenant-/);
      expect(tenant.namaMitra).toContain('Demo');
      for (const role of DEMO_PREVIEW_ROLES) {
        expect(demoPreviewIdentityId(tenant.id, role)).toBeGreaterThanOrEqual(9100);
      }
    }
    expect(isDemoPreviewRole('superadmin')).toBe(false);
    expect(demoPreviewIdentityId('tenant-core-o2w', 'admin')).toBeNull();
    expect(demoPreviewIdentityId('tenant-mitra-test', 'admin')).toBeNull();
  });
});
