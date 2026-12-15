import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as authLoginPost } from '../src/app/api/auth/login/route';
import { DEMO_ROLES } from '../src/lib/demo/config';
import { COOKIE_NAME } from '../src/lib/secret';
import { proxy } from '../src/proxy';
import { isChunkLoadError, attemptBoundedChunkReload, clearChunkReloadGuard } from '../src/lib/chunk-error';
import manifest from '../src/app/manifest';

const secret = randomBytes(32).toString('hex');
const passwords = Object.fromEntries(DEMO_ROLES.map((role) => [role, randomBytes(24).toString('base64url')]));
let hashes: string;
const origin = 'https://wastepay-demo.vercel.app';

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
});

describe('P0 Frontend Hotfix: authenticated static asset pass-through & error boundary safety', () => {
  it.each(DEMO_ROLES)(
    'serves _next/static chunks, CSS, images, and manifest without redirecting when authenticated as %s',
    async (role) => {
      stubDemoEnv();
      const loginRes = await authLoginPost(
        new NextRequest(origin + '/api/auth/login', {
          method: 'POST',
          headers: { host: 'wastepay-demo.vercel.app', origin, 'content-type': 'application/json' },
          body: JSON.stringify({ email: `demo.${role}`, password: passwords[role] }),
        })
      );
      expect(loginRes.status).toBe(200);
      const { token } = await loginRes.json();
      const cookie = `${COOKIE_NAME}=${token}`;

      for (const assetPath of [
        '/_next/static/chunks/platform-abc123.js',
        '/_next/static/css/app-xyz.css',
        '/images/wastepay-indonesia-logo.svg',
        '/manifest.webmanifest',
        '/favicon.ico',
      ]) {
        const res = await proxy(
          new NextRequest(origin + assetPath, {
            method: 'GET',
            headers: { host: 'wastepay-demo.vercel.app', cookie },
          })
        );
        expect(res.status).toBe(200);
        expect(res.headers.get('location')).toBeNull();
        expect(res.headers.get('x-middleware-next')).toBe('1');
        if (assetPath.startsWith('/_next/static/')) {
          expect(res.headers.get('cache-control')).not.toBe('private, no-store');
        }
      }
    }
  );

  it('rejects path traversal on static prefixes and preserves RBAC on page routes', async () => {
    stubDemoEnv();
    const loginRes = await authLoginPost(
      new NextRequest(origin + '/api/auth/login', {
        method: 'POST',
        headers: { host: 'wastepay-demo.vercel.app', origin, 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'demo.superadmin', password: passwords.superadmin }),
      })
    );
    const { token } = await loginRes.json();
    const cookie = `${COOKIE_NAME}=${token}`;

    // Traversal must not bypass proxy checks
    const travRes = await proxy(
      new NextRequest(origin + '/_next/static/%2e%2e/api/users', {
        method: 'GET',
        headers: { host: 'wastepay-demo.vercel.app', cookie },
      })
    );
    expect(travRes.status).toBe(307);

    // Superadmin remains blocked from tenant-only /mitra-dashboard
    const blockedDash = await proxy(
      new NextRequest(origin + '/mitra-dashboard', {
        method: 'GET',
        headers: { host: 'wastepay-demo.vercel.app', cookie },
      })
    );
    expect(blockedDash.status).toBe(403);
  });

  it('only classifies real chunk/dynamic-import errors as chunk errors and bounds auto-reload', () => {
    expect(isChunkLoadError(Object.assign(new Error('Loading chunk 123 failed'), { name: 'ChunkLoadError' }))).toBe(true);
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module /_next/static/chunks/x.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Load failed'))).toBe(false);
    expect(isChunkLoadError(new Error('Failed to load resource: the server responded with a status of 500'))).toBe(false);
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'totalTenants')"))).toBe(false);

    const store = new Map<string, string>();
    const reloadSpy = vi.fn();
    vi.stubGlobal('window', {
      location: { pathname: '/platform', reload: reloadSpy },
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });

    expect(attemptBoundedChunkReload('test_reload')).toBe(true);
    expect(attemptBoundedChunkReload('test_reload')).toBe(false);
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    clearChunkReloadGuard('test_reload');
    expect(attemptBoundedChunkReload('test_reload')).toBe(true);
    expect(reloadSpy).toHaveBeenCalledTimes(2);
  });

  it('removes obsolete UPS HERU branding from error boundaries, manifest, and proxy rejection messages', () => {
    for (const rel of [
      '../src/app/error.tsx',
      '../src/app/(admin)/error.tsx',
      '../src/app/global-error.tsx',
      '../src/app/not-found.tsx',
    ]) {
      const content = readFileSync(new URL(rel, import.meta.url), 'utf8');
      expect(content).not.toMatch(/UPS\s*HERU/i);
    }

    const m = manifest();
    expect(m.icons?.every((icon) => icon.src === '/images/wastepay-indonesia-logo.svg')).toBe(true);
  });
});
