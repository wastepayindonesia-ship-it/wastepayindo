import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { auditRequestDisposition, isRestrictedAuditDeployment, isApprovedReadOnlyDeployment, readOnlyRequestAllowed } from '@/lib/deployment-access';
afterEach(()=>vi.unstubAllEnvs());
describe('actual source publication and approved read-only admission',()=>{
  it('publishes actual workspaces without granting database or mutation access',()=>{
    vi.stubEnv('VERCEL_ENV','preview');vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE','application-shell');
    expect(isRestrictedAuditDeployment()).toBe(true);
    for(const p of ['/driver','/operasional','/portal','/kasir','/mitra-dashboard','/platform'])expect(auditRequestDisposition(p,'GET')).toBe('allow');
    expect(auditRequestDisposition('/api/auth/login','POST')).toBe('deny');
    expect(auditRequestDisposition('/api/pelanggan','GET')).toBe('deny');
  });
  it('does not turn a normal/partial environment flag into a Preview opt-out',()=>{
    vi.stubEnv('VERCEL_ENV','preview');vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE','normal');expect(isRestrictedAuditDeployment()).toBe(true);
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE','application-readonly');vi.stubEnv('WASTEPAY_DB_POLICY_VERSION','readonly-v1');vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT','');
    expect(isApprovedReadOnlyDeployment()).toBe(false);expect(isRestrictedAuditDeployment()).toBe(true);
  });
  it('requires all approval-contract flags, with role/receipt verification still enforced in the pool',()=>{
    vi.stubEnv('VERCEL_ENV','preview');vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE','application-readonly');vi.stubEnv('WASTEPAY_DB_POLICY_VERSION','readonly-v1');vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT','p0-readonly-v1');
    expect(isApprovedReadOnlyDeployment()).toBe(true);expect(isRestrictedAuditDeployment()).toBe(false);
    const pool=readFileSync('src/lib/pg-pool.ts','utf8');expect(pool).toContain('config.verify');expect(pool).toContain('READONLY_ATTESTATION_SQL');expect(pool).toContain('default_transaction_read_only=on');
  });
  it('keeps provider execution, exports, jobs, raw media and business mutations closed even after cutover',()=>{
    for(const p of ['/api/pembayaran','/api/cron/billing','/api/duitku/create','/api/whatsapp/send','/api/pelanggan/export','/api/pelanggan/1/foto','/api/auth/mobile-restore'])for(const m of ['GET','POST','PATCH','DELETE'])expect(readOnlyRequestAllowed(p,m)).toBe(false);
    expect(readOnlyRequestAllowed('/api/auth/login','POST')).toBe(true);expect(readOnlyRequestAllowed('/api/auth/logout','POST')).toBe(true);
    expect(readOnlyRequestAllowed('/kasir','POST')).toBe(false);
  });
  it('never persists browser/WebView bearer tokens in the login or user hook',()=>{
    for(const p of ['src/app/login/page.tsx','src/hooks/useUser.ts'])expect(readFileSync(p,'utf8')).not.toMatch(/setItem\(["']wp_mobile_token/);
  });
  it('retired hosted account seeding cannot create an account',()=>{
    const code=readFileSync('src/app/api/seed/admin/route.ts','utf8');expect(code).toContain('status: 410');expect(code).not.toContain('.create(');
  });
});
