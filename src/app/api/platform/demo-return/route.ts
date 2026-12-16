import { NextResponse } from 'next/server';
import { createSession, getSession, verifyDemoReturnTicket } from '@/lib/auth';
import { configuredAppMode, DEMO_SESSION_HOURS } from '@/lib/demo/config';
import { findDemoIdentityById } from '@/lib/demo/security';
import { DEMO_PREVIEW_RETURN_COOKIE } from '@/lib/demo/preview';
import { COOKIE_NAME } from '@/lib/secret';

export const dynamic = 'force-dynamic';

const NO_STORE = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * Kembali ke Superadmin dengan verifikasi sesi yang aman:
 *  1. hanya aktif di mode demo;
 *  2. wajib sesi preview yang masih valid;
 *  3. tiket kembali (HttpOnly, 30 menit) harus bertanda tangan sah dan
 *     terikat ke identitas superadmin yang menerbitkannya;
 *  4. tidak pernah menerbitkan sesi untuk environment live.
 */
export async function POST(request: Request) {
  if (configuredAppMode() !== 'demo') return json({ error: 'Not Found' }, 404);
  if (!isSameOrigin(request)) return json({ error: 'Forbidden: asal permintaan tidak dikenali' }, 403);

  const previewSession = await getSession(request);
  if (!previewSession || !previewSession.preview) {
    return json({ error: 'Bukan sesi Demo Preview' }, 403);
  }

  const ticketToken = request.headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${DEMO_PREVIEW_RETURN_COOKIE}=`))
    ?.slice(DEMO_PREVIEW_RETURN_COOKIE.length + 1);

  if (!ticketToken) {
    return json({ error: 'Tiket kembali tidak ditemukan' }, 401);
  }

  const ticket = await verifyDemoReturnTicket(decodeURIComponent(ticketToken));
  if (!ticket) {
    return json({ error: 'Tiket kembali tidak valid atau kedaluwarsa' }, 401);
  }

  const superadmin = findDemoIdentityById(ticket.id);
  if (!superadmin || superadmin.role !== 'superadmin' || !superadmin.aktif) {
    return json({ error: 'Identitas Superadmin tidak valid' }, 403);
  }
  if (superadmin.tokenVersion !== ticket.tokenVersion) {
    return json({ error: 'Sesi Superadmin sudah berubah' }, 401);
  }

  const token = await createSession({
    id: superadmin.id,
    email: superadmin.email,
    nama: superadmin.nama,
    role: superadmin.role,
    tenantId: superadmin.tenantId,
    tokenVersion: superadmin.tokenVersion,
  });

  const isHttps =
    request.headers.get('x-forwarded-proto') === 'https' || request.url.startsWith('https://');

  const response = json({ ok: true, workspace: '/platform/demo-access' });
  response.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    maxAge: DEMO_SESSION_HOURS * 60 * 60,
    path: '/',
  });
  response.cookies.set(DEMO_PREVIEW_RETURN_COOKIE, '', {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    maxAge: 0,
    path: '/',
  });
  return response;
}
