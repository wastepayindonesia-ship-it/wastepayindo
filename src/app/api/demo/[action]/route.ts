import { NextRequest, NextResponse } from 'next/server';
import { demoRequestUrl, demoRouteAllowed, WORKSPACES } from '@/lib/demo/config';
import { authenticate, csrf, loadDemoKeys, makeChallenge, newSession, proofValid, readSession, same, SESSION_COOKIE, SESSION_SECONDS, STATE_COOKIE } from '@/lib/demo/security';
import { readState, signState } from '@/lib/demo/state';
import { acceptEvent } from '@/lib/demo/simulation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const cookie = { path: '/', secure: true, httpOnly: true, sameSite: 'strict' as const };
// Bound scrypt memory per warm instance, independent of application state persistence.
let verifying = 0;
const err = (status: number, error: string) => reply({ error }, status);
function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } });
}
function denied() { return err(401, 'Autentikasi demo tidak berhasil.'); }
async function boundedJson(request: NextRequest): Promise<Record<string, unknown> | null> {
  if (!request.headers.get('content-type')?.startsWith('application/json') || !request.body || Number(request.headers.get('content-length')) > 4096) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let len = 0;
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      len += part.value.length;
      if (len > 4096) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
    const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return result && typeof result === 'object' && !Array.isArray(result) ? result : null;
  } catch { return null; }
}
export async function GET(request: NextRequest) {
  if (!demoRouteAllowed(new URL(request.url), 'GET') || request.nextUrl.pathname !== '/api/demo/challenge') return err(404, 'Demo tidak tersedia.');
  const config = loadDemoKeys();
  return config ? reply({ challenge: makeChallenge(config.key) }) : err(503, 'Demo belum dikonfigurasi.');
}
export async function POST(request: NextRequest) {
  const url = demoRequestUrl(request.url, request.headers.get('host'));
  if (!demoRouteAllowed(url, 'POST')) return err(404, 'Demo tidak tersedia.');
  const config = loadDemoKeys();
  if (!config) return err(503, 'Demo belum dikonfigurasi.');
  const site = request.headers.get('sec-fetch-site');
  if (request.headers.get('origin') !== url.origin || site && site !== 'same-origin') return err(403, 'Origin ditolak.');
  const body = await boundedJson(request);
  if (!body) return err(400, 'Permintaan demo tidak sah.');
  if (url.pathname === '/api/demo/login') {
    const { username, password, challenge, work } = body;
    if (typeof username !== 'string' || username.length > 48 || typeof password !== 'string' || password.length > 128 ||
        typeof challenge !== 'string' || typeof work !== 'number' || !proofValid(config.key, challenge, username, password, work)) return denied();
    if (verifying >= 2) return err(429, 'Coba lagi dalam beberapa saat.');
    let role;
    verifying++;
    try { role = await authenticate(config, username, password); } catch { return err(503, 'Demo belum dapat masuk.'); }
    finally { verifying--; }
    if (!role) return denied();
    const r = reply({ path: `/${WORKSPACES[role]}` });
    r.cookies.set(SESSION_COOKIE, newSession(config.key, role), { ...cookie, maxAge: SESSION_SECONDS });
    r.cookies.set(STATE_COOKIE, '', { ...cookie, maxAge: 0 });
    return r;
  }
  const session = readSession(config.key, request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return denied();
  if (!same(csrf(config.key, session), request.headers.get('x-demo-csrf') ?? '')) return err(403, 'Token permintaan ditolak.');
  if (url.pathname === '/api/demo/logout') {
    const r = reply({ path: '/login' });
    r.cookies.set(SESSION_COOKIE, '', { ...cookie, maxAge: 0 });
    r.cookies.set(STATE_COOKIE, '', { ...cookie, maxAge: 0 });
    return r;
  }
  if (url.pathname === '/api/demo/reset') {
    const r = reply({ ok: true });
    r.cookies.set(STATE_COOKIE, '', { ...cookie, maxAge: 0 });
    return r;
  }
  const events = readState(config.key, session, request.cookies.get(STATE_COOKIE)?.value);
  const event = events && acceptEvent(session.role, events, body);
  if (!event || !events) return err(403, 'Aksi tidak diizinkan atau batas sesi tercapai.');
  const r = reply({ ok: true });
  r.cookies.set(STATE_COOKIE, signState(config.key, session, [...events, event]), { ...cookie, maxAge: Math.max(0, session.exp - Math.floor(Date.now() / 1000)) });
  return r;
}
