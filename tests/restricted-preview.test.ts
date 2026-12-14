import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { isRestrictedAuditDeployment, auditRequestDisposition } from '../src/lib/deployment-access';
const mocks = vi.hoisted(() => ({ auth: vi.fn(), pool: vi.fn() }));
vi.mock('@/lib/auth', () => ({ verifySessionToken: mocks.auth }));
vi.mock('pg', () => ({ Pool: mocks.pool }));
import { proxy, config } from '../src/proxy';
import { createPgPool } from '../src/lib/pg-pool';
import { GET as health } from '../src/app/api/health/route';
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe('sensitive existing database: restricted early Preview', () => {
  it('cannot be opted out on Vercel Preview and is portable to VPS', () => {
    vi.stubEnv('VERCEL_ENV', 'preview'); vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'normal');
    expect(isRestrictedAuditDeployment()).toBe(true);
    vi.stubEnv('VERCEL_ENV', 'production'); expect(isRestrictedAuditDeployment()).toBe(false);
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'audit'); expect(isRestrictedAuditDeployment()).toBe(true);
  });
  it.each(['/api/auth/login', '/api/auth/mobile-restore', '/api/pembayaran', '/api/duitku/callback', '/api/cron/reminder', '/preview-audit', '/login'])(
    'rejects mutations at %s before authentication or DB/provider access', async (path) => {
      vi.stubEnv('VERCEL_ENV', 'preview');
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
        const response = await proxy(new NextRequest(`https://branch.vercel.app${path}`, { method, headers: { 'next-action': 'forged-action', authorization: 'Bearer not-a-grant' } }));
        expect(response.status).toBe(503);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
      }
      expect(mocks.auth).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled();
    });
  it.each(['/api/pelanggan', '/api/cron/reminder', '/api/publik/live-report', '/api/publik/tv-peta', '/api/pembayaran/1/bukti', '/api/pelanggan/1/foto.svg', '/_next/image?url=https://example.invalid/private'])('denies even GET side effects/data on %s', async (path) => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    const response = await proxy(new NextRequest(`https://branch.vercel.app${path}`));
    expect(response.status).toBe(503); expect(mocks.auth).not.toHaveBeenCalled();
  });
  it.each(['/driver', '/operasional', '/portal', '/kasir', '/dashboard', '/kwitansi/1', '/uploads/sensitive.jpg', '/'])(
    'redirects non-audit page %s without running its loader', async (path) => {
      vi.stubEnv('VERCEL_ENV', 'preview');
      const response = await proxy(new NextRequest(`https://branch.vercel.app${path}`));
      expect(response.status).toBe(307); expect(response.headers.get('location')).toBe('https://branch.vercel.app/preview-audit');
    });
  it('allows only safe GET/HEAD surfaces and matches asset-suffixed APIs', () => {
    for (const path of ['/preview-audit', '/login', '/api/health', '/_next/static/chunk.js']) {
      expect(auditRequestDisposition(path, 'GET')).toBe('allow');
      expect(auditRequestDisposition(path, 'HEAD')).toBe('allow');
      expect(auditRequestDisposition(path, 'POST')).toBe('deny');
    }
    expect(config.matcher).toEqual(['/:path*']);
  });
  it('blocks pool construction even if invoked outside the proxy', () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(() => createPgPool('postgresql://localhost/example')).toThrow('Database access disabled');
    expect(mocks.pool).not.toHaveBeenCalled();
  });
  it('reports liveness, not invented database readiness', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    const response = await health();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, status: 'alive', access: 'restricted-audit', database: 'not-checked' });
    expect(mocks.pool).not.toHaveBeenCalled();
  });
});
