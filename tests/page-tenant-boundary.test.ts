/**
 * Phase 7B Replacement Acceptance Suite for missing package.json test:mt-admin entry.
 * Authored strictly against current security/p0-preview-clean proxy, RBAC, and menu code
 * (original file never existed in git history; never weakens existing controls).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '../src/proxy';
import { getAllowedMenus } from '../src/lib/rbac';
import { CORE_ALLOWED_KEYS } from '../src/lib/admin-navigation';

describe('MT-ADMIN page-tenant-boundary contracts', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('enforces strict role-to-menu boundaries without privilege leakage', () => {
    expect(getAllowedMenus('petugas')).toEqual(['driver']);
    expect(getAllowedMenus('kasir')).toEqual(['kasir']);
    expect(getAllowedMenus('operasional')).toEqual(['operasional']);
    expect(getAllowedMenus('pelanggan')).toEqual(['portal']);

    const coreMenus = getAllowedMenus('superadmin');
    expect(coreMenus).toContain('tenants');
    expect(coreMenus).toContain('audit-log');
    expect(coreMenus).toContain('platform-settings');
    expect(coreMenus).not.toContain('pelanggan');
    expect(coreMenus).not.toContain('pengangkutan');

    for (const key of coreMenus) {
      expect(CORE_ALLOWED_KEYS).toContain(key);
    }

    const adminMenus = getAllowedMenus('admin');
    expect(adminMenus).toContain('pelanggan');
    expect(adminMenus).toContain('pengangkutan');
    expect(adminMenus).not.toContain('tenants');
    expect(adminMenus).not.toContain('platform-settings');
  });

  it('locks disallowed pages, unknown hosts, application-shell, and audit mode in proxy', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('VERCEL_ENV', undefined);
    vi.stubEnv('WASTEPAY_APP_MODE', 'live');
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-readonly');
    vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'managed-readonly-v3');
    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-managed-readonly-v3');

    for (const p of ['/dashboard', '/pelanggan', '/tenants', '/pengaturan']) {
      const res = await proxy(new NextRequest(`https://app.example.invalid${p}`, { method: 'GET' }));
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toContain('/login');
      expect(res.headers.get('cache-control')).toBe('private, no-store');
    }

    const unknownHostWorkspace = await proxy(
      new NextRequest('https://unknown-tenant.invalid/driver', {
        method: 'GET',
        headers: { host: 'unknown-tenant.invalid' },
      })
    );
    expect(unknownHostWorkspace.status).toBe(421);

    const writeApiRes = await proxy(new NextRequest('https://app.example.invalid/api/pembayaran', { method: 'POST' }));
    expect(writeApiRes.status).toBe(403);

    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-shell');
    const shellRes = await proxy(new NextRequest('https://app.example.invalid/dashboard', { method: 'GET' }));
    expect(shellRes.status).toBe(307);
    expect(shellRes.headers.get('location')).toContain('/login');

    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'audit');
    const auditRes = await proxy(new NextRequest('https://app.example.invalid/dashboard', { method: 'GET' }));
    expect(auditRes.status).toBe(307);
    expect(auditRes.headers.get('location')).toContain('/preview-audit');
  });
});
