import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { Socket } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '../src/app/api/demo/[action]/route';
import { configuredAppMode, DEMO_ROLES, WORKSPACES, demoRouteAllowed, workspaceAllowed } from '../src/lib/demo/config';
import { complaints, customers, estates, fleet, invoices, marketplace, officers, partners, payments, pickups, processing, routes } from '../src/lib/demo/fixtures';
import { csrf, loadDemoKeys, makeChallenge, newSession, readSession, seal, SESSION_COOKIE, STATE_COOKIE } from '../src/lib/demo/security';
import { acceptEvent, replay, settlement, workspaceData } from '../src/lib/demo/simulation';
import { readState, signState } from '../src/lib/demo/state';
import { COOKIE_NAME, getJwtSecret } from '../src/lib/secret';
import { encryptCredential } from '../src/lib/credential-vault';
const mocks = vi.hoisted(() => ({ auth: vi.fn(), pool: vi.fn() }));
vi.mock('@/lib/auth', () => ({ verifySessionToken: mocks.auth }));
vi.mock('pg', () => ({ Pool: mocks.pool }));
import { proxy } from '../src/proxy';

const secret = randomBytes(32).toString('hex');
const passwords = Object.fromEntries(DEMO_ROLES.map(role => [role, randomBytes(24).toString('base64url')]));
let hashes: string;
const origin = 'https://demo-test.vercel.app';
const base = { VERCEL: '1', VERCEL_ENV: 'production', NODE_ENV: 'production', VERCEL_URL: 'demo-test.vercel.app',
  WASTEPAY_APP_MODE: 'demo', WASTEPAY_DEMO_ORIGIN: origin, WASTEPAY_DEPLOYMENT_MODE: 'audit', NEXT_PUBLIC_APPLICATION_LOCKED: 'true' } as const;
function env() { for (const [k, v] of Object.entries({ ...base, WASTEPAY_DEMO_SESSION_SECRET: secret, WASTEPAY_DEMO_PASSWORD_HASHES: hashes })) vi.stubEnv(k, v); }
function req(path: string, body: unknown, c = '', header?: string, referer = origin) {
  return new NextRequest(origin + path, { method: 'POST', headers: { origin: referer, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', cookie: c, ...(header ? { 'x-demo-csrf': header } : {}) }, body: JSON.stringify(body) });
}
function proof(challenge: string, u: string, p: string) {
  for (let i = 0; i < 2000000; i++) {
    const b = createHash('sha256').update(JSON.stringify([challenge, u, p, i])).digest();
    if (b[0] === 0 && (b[1] & 0xfe) === 0) return i;
  }
  throw new Error('test proof not found');
}
beforeAll(() => {
  hashes = JSON.stringify(Object.fromEntries(DEMO_ROLES.map(role => {
    const salt = randomBytes(16), hash = scryptSync(passwords[role], salt, 32, { N: 32768, r: 8, p: 1, maxmem: 48 * 1024 * 1024 });
    return [role, { salt: salt.toString('hex'), hash: hash.toString('hex') }];
  })));
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.clearAllMocks(); });
afterAll(() => vi.unstubAllEnvs());

describe('demo environment and server boundary', () => {
  it('admits only explicit locked demo mode, on the correct origin in Production and Preview', () => {
    const url = new URL(origin + '/login');
    expect(demoRouteAllowed(url, 'GET', base)).toBe(true);
    expect(demoRouteAllowed(url, 'GET', { ...base, VERCEL_ENV: 'preview', WASTEPAY_DEMO_ORIGIN: undefined })).toBe(true);
    const platform = {
      VERCEL_DEPLOYMENT_USE_REDIS_PUB_SUB_FOR_ALIAS_EVENT: '1',
      VERCEL_FUNCTION_VSM_ENV_S3_ONLY: '1', VERCEL_FUNCTION_VSM_S3_WRITE: '1',
    };
    expect(demoRouteAllowed(url, 'GET', { ...base, ...platform })).toBe(true);
    expect(demoRouteAllowed(url, 'GET', { ...base, ...platform, VERCEL_REDIS_URL: 'fixture' })).toBe(false);
    expect(demoRouteAllowed(url, 'GET', { ...base, ...platform, VERCEL_S3_ACCESS_KEY: 'fixture' })).toBe(false);
    for (const patch of [{ WASTEPAY_APP_MODE: undefined }, { WASTEPAY_APP_MODE: 'DEMO' }, { WASTEPAY_APP_MODE: 'live' },
      { WASTEPAY_DEMO_ENABLED: 'true' }, { WASTEPAY_DEMO_ORIGIN: undefined }, { WASTEPAY_DEMO_ORIGIN: `${origin}/login` },
      { WASTEPAY_DEPLOYMENT_MODE: 'application-readonly' }, { NEXT_PUBLIC_APPLICATION_LOCKED: 'false' }, { VERCEL: undefined },
      { DATABASE_URL: '' }, { WASTEPAYINDO_SUPABASE_URL: '' }, { CRON_SECRET: '' }, { WA_API_KEY: '' }]) {
      expect(demoRouteAllowed(url, 'GET', { ...base, ...patch })).toBe(false);
    }
    expect(demoRouteAllowed(new URL('https://other.vercel.app/login'), 'GET', base)).toBe(false);
    expect(demoRouteAllowed(new URL(origin + '/api/demo/payments'), 'POST', base)).toBe(false);
    expect(demoRouteAllowed(url, 'POST', base)).toBe(false);
    const local = { ...base, VERCEL: undefined, VERCEL_ENV: undefined, WASTEPAY_DEMO_ORIGIN: undefined, NODE_ENV: 'test', WASTEPAY_DEMO_LOCAL_ONLY: 'true' } as const;
    expect(demoRouteAllowed(new URL('http://localhost/login'), 'GET', local)).toBe(true);
    expect(demoRouteAllowed(new URL('http://localhost/login'), 'GET', { ...local, NODE_ENV: 'production' })).toBe(false);
    expect(configuredAppMode({ WASTEPAY_APP_MODE: 'live' })).toBe('live');
    expect(configuredAppMode({ WASTEPAY_APP_MODE: 'live', VERCEL_ENV: 'production' })).toBeNull();
    expect(configuredAppMode({ WASTEPAY_APP_MODE: 'live', WASTEPAY_DEMO_SESSION_SECRET: '' })).toBeNull();
    expect(configuredAppMode({ WASTEPAY_APP_MODE: 'live', NODE_ENV: 'production' })).toBeNull();
    expect(configuredAppMode({ WASTEPAY_APP_MODE: 'live', WASTEPAY_DEPLOYMENT_MODE: 'invalid' })).toBeNull();
  });
  it('admits canonical demo pages and does not expose the internal paths', async () => {
    env();
    for (const path of ['/login', ...Object.values(WORKSPACES).map(w => `/${w}`)]) {
      const r = await proxy(new NextRequest(origin + path));
      expect(r.headers.get('x-middleware-next')).toBe('1');
      expect((await proxy(new NextRequest(`${origin}/demo${path}`))).status).toBe(404);
    }
    expect((await proxy(new NextRequest(`${origin}/api/health`))).status).toBe(200);
    vi.stubEnv('WASTEPAY_APP_MODE', undefined);
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'normal');
    expect((await proxy(new NextRequest(`${origin}/login`))).status).toBe(503);
    vi.stubEnv('WASTEPAY_APP_MODE', 'demo');
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'audit');
    vi.stubEnv('DATABASE_URL', 'unconfigured');
    expect((await proxy(new NextRequest(`${origin}/login`))).status).toBe(503);
    expect(mocks.auth).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled();
  });
  it('does not load the live JWT or vault key at import time but refuses live signing in demo', () => {
    env();
    vi.stubEnv('JWT_SECRET', undefined);
    vi.stubEnv('NEXT_PHASE', undefined);
    expect(COOKIE_NAME).toBe('session');
    expect(() => getJwtSecret()).toThrow('disabled in demo');
    expect(() => encryptCredential('synthetic input')).toThrow('disabled in demo');
    vi.stubEnv('WASTEPAY_APP_MODE', 'live');
    expect(() => getJwtSecret()).toThrow('JWT_SECRET');
  });
  it('rejects missing server-only configuration', async () => {
    env(); vi.stubEnv('WASTEPAY_DEMO_SESSION_SECRET', '');
    expect((await GET(new NextRequest(origin + '/api/demo/challenge'))).status).toBe(503);
    vi.stubEnv('WASTEPAY_DEMO_SESSION_SECRET', secret); vi.stubEnv('WASTEPAY_DEMO_PASSWORD_HASHES', '{}');
    expect((await GET(new NextRequest(origin + '/api/demo/challenge'))).status).toBe(503);
  });
  it('keeps live APIs behind the audit fence with a valid demo cookie', async () => {
    env(); const token = newSession(loadDemoKeys()!.key, 'superadmin');
    for (const path of ['/api/auth/login', '/api/pembayaran', '/api/cron/billing', '/api/pelanggan']) {
      const r = await proxy(req(path, {}, `${SESSION_COOKIE}=${token}`)); expect(r.status).toBe(503);
    }
    expect(mocks.auth).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled();
  });
});

describe('demo credentials and signed session', () => {
  it.each(DEMO_ROLES)('authenticates %s to its one permitted workspace without egress', async role => {
    env(); const network = vi.spyOn(Socket.prototype, 'connect').mockImplementation(() => { throw new Error('unexpected socket'); });
    const outbound = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected fetch'));
    const c = await GET(new NextRequest(origin + '/api/demo/challenge'));
    const challenge = (await c.json()).challenge, username = `demo.${role}`, password = passwords[role];
    const r = await POST(req('/api/demo/login', { challenge, username, password, work: proof(challenge, username, password) }));
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ path: `/${WORKSPACES[role]}` });
    const s = r.cookies.get(SESSION_COOKIE)!;
    expect(s).toMatchObject({ httpOnly: true, secure: true, sameSite: 'strict', path: '/' });
    expect(readSession(loadDemoKeys()!.key, s.value)?.role).toBe(role);
    for (const other of DEMO_ROLES) expect(workspaceAllowed(role, WORKSPACES[other])).toBe(other === role);
    expect(network).not.toHaveBeenCalled(); expect(outbound).not.toHaveBeenCalled();
  });
  it.each([['demo.kasir', 'wrong'], ['unknown', 'wrong']])('denies invalid credential %s after proof', async (username, password) => {
    env(); const challenge = makeChallenge(loadDemoKeys()!.key);
    const r = await POST(req('/api/demo/login', { challenge, username, password, work: proof(challenge, username, password) }));
    expect(r.status).toBe(401); expect(await r.json()).toEqual({ error: 'Autentikasi demo tidak berhasil.' });
  });
  it('rejects missing, expired or wrong-purpose work and cross-site login', async () => {
    env(); const key = loadDemoKeys()!.key;
    const expired = seal(key, 'challenge', { aud: 'wp-demo-login-v1', exp: 1, nonce: 'old' });
    for (const challenge of ['', expired, newSession(key, 'kasir')]) {
      expect((await POST(req('/api/demo/login', { username: 'demo.kasir', password: passwords.kasir, work: 0, challenge }))).status).toBe(401);
    }
    expect((await POST(req('/api/demo/login', {}, '', undefined, 'https://wrong.invalid'))).status).toBe(403);
  });
  it('rejects expired, tampered and wrong-audience session and requires CSRF', async () => {
    env(); const key = loadDemoKeys()!.key;
    const token = newSession(key, 'kasir'), s = readSession(key, token)!;
    for (const bad of [token + 'x', seal(key, 'session', { ...s, exp: 1 }), seal(key, 'session', { ...s, aud: 'live' }), 'ordinary-auth-token']) {
      expect((await POST(req('/api/demo/mutate', {}, `${SESSION_COOKIE}=${bad}`, 'wrong'))).status).toBe(401);
    }
    expect((await POST(req('/api/demo/reset', {}, `${SESSION_COOKIE}=${token}`))).status).toBe(403);
    expect((await POST(req('/api/demo/logout', {}, `${SESSION_COOKIE}=${token}`, csrf(key, s)))).cookies.get(SESSION_COOKIE)?.maxAge).toBe(0);
  });
});

describe('synthetic scope and server-validated simulations', () => {
  it('seed has required sizes and only reserved emails', () => {
    expect([partners.length, estates.length, routes.length, customers.length, fleet.length, officers.length, invoices.length, payments.length, pickups.length, complaints.length]).toEqual([3, 5, 20, 150, 5, 8, 300, 100, 200, 30]);
    expect(marketplace.length + processing.length).toBeGreaterThan(0);
    expect(customers.every(c => c.email.endsWith(['example', 'com'].join('.')))).toBe(true);
  });
  it('enforces the six-role read matrix and avoids contact data in driver DTOs', () => {
    for (const role of DEMO_ROLES) {
      const s = workspaceData(role, []);
      expect(s.length).toBeGreaterThan(1);
      expect(s.some(x => x.key === 'mitra')).toBe(role === 'superadmin');
      expect(s.some(x => x.key === 'pelanggan')).toBe(role === 'admin');
      expect(s.some(x => x.key === 'tagihan')).toBe(['superadmin', 'admin', 'kasir', 'pelanggan'].includes(role));
      expect(JSON.stringify(s)).not.toContain('@');
    }
    const driverRows = workspaceData('petugas', []).find(s => s.key === 'angkut')!.rows;
    expect(driverRows.length).toBeGreaterThan(0); expect(driverRows.every(r => pickups.find(j => j.id === r.id)?.officer === 'd-001')).toBe(true);
    const customerInvoices = workspaceData('pelanggan', []).find(s => s.key === 'tagihan')!.rows;
    expect(customerInvoices.map(r => r.id)).toEqual(invoices.filter(i => i.customer === 'c-001').map(i => i.id));
  });
  it.each(DEMO_ROLES)('runs an offered synthetic workflow and resets it for %s', async role => {
    env();
    const key = loadDemoKeys()!.key, token = newSession(key, role), session = readSession(key, token)!;
    const offered = workspaceData(role, []).flatMap(section => section.rows).find(row => row.actions?.length)!;
    const event = { a: offered.actions![0].a, id: offered.id };
    const cookie = `${SESSION_COOKIE}=${token}`, proof = csrf(key, session);
    const result = await POST(req('/api/demo/mutate', event, cookie, proof));
    expect(result.status).toBe(200);
    const state = result.cookies.get(STATE_COOKIE)?.value;
    expect(readState(key, session, state)).toEqual([event]);
    expect(workspaceData(role, [event])).not.toEqual(workspaceData(role, []));
    const reset = await POST(req('/api/demo/reset', {}, `${cookie}; ${STATE_COOKIE}=${state}`, proof));
    expect(reset.cookies.get(STATE_COOKIE)?.maxAge).toBe(0);
  });
  it('denies cross-tenant, cross-customer and unassigned-driver writes and role injection', () => {
    expect(acceptEvent('admin', [], { a: 'review', id: 'c-002' })).toBeNull();
    expect(acceptEvent('pelanggan', [], { a: 'pay', id: 'i-152', role: 'superadmin' })).toBeNull();
    expect(acceptEvent('petugas', [], { a: 'complete', id: pickups.find(j => j.officer !== 'd-001' && j.status === 'Ditugaskan')!.id })).toBeNull();
    expect(acceptEvent('kasir', [], { a: 'onboard', id: 'm-003' })).toBeNull();
  });
  it('supports payment, verification and reversal with integer commissions', () => {
    expect(settlement(12345, 'MITRA')).toEqual({ paid: 12345, fee: 617, net: 11728 });
    expect(settlement(12345, 'WASTEPAY')).toEqual({ paid: 12345, fee: 1235, net: 11110 });
    const id = 'i-151', trail = [{ a: 'pay', id }, { a: 'verify', id }, { a: 'reverse', id }];
    expect(replay('kasir', trail)).toEqual(trail); expect(replay('pelanggan', trail)).toBeNull();
    expect(replay('kasir', [trail[0], trail[0]])).toBeNull();
  });
  it('binds pickup/complaint changes and state to the current session; reset clears state', async () => {
    env(); const key = loadDemoKeys()!.key, tok = newSession(key, 'petugas'), s = readSession(key, tok)!;
    const job = pickups.find(j => j.officer === 'd-001' && j.status === 'Ditugaskan')!;
    const trail = replay('petugas', [{ a: 'complete', id: job.id }, { a: 'photo', id: job.id }])!;
    const signed = signState(key, s, trail);
    expect(readState(key, s, signed)).toEqual(trail);
    expect(readState(key, readSession(key, newSession(key, 'petugas'))!, signed)).toBeNull();
    expect(replay('pelanggan', [{ a: 'complain', id: 'c-001' }])).toHaveLength(1);
    const saved = await POST(req('/api/demo/mutate', { a: 'complete', id: job.id }, `${SESSION_COOKIE}=${tok}`, csrf(key, s)));
    expect(saved.status).toBe(200);
    expect(readState(key, s, saved.cookies.get(STATE_COOKIE)?.value)).toEqual([{ a: 'complete', id: job.id }]);
    const foreign = pickups.find(j => j.officer !== 'd-001' && j.status === 'Ditugaskan')!;
    expect((await POST(req('/api/demo/mutate', { a: 'complete', id: foreign.id }, `${SESSION_COOKIE}=${tok}`, csrf(key, s)))).status).toBe(403);
    const r = await POST(req('/api/demo/reset', {}, `${SESSION_COOKIE}=${tok}; ${STATE_COOKIE}=${signed}`, csrf(key, s)));
    expect(r.status).toBe(200); expect(r.cookies.get(STATE_COOKIE)?.maxAge).toBe(0); expect(readState(key, s)).toEqual([]);
  });
});
