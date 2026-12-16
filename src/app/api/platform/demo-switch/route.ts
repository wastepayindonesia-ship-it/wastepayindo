import { NextResponse } from 'next/server';
import { createSession, createDemoReturnTicket, getSession } from '@/lib/auth';
import { configuredAppMode, DEMO_SESSION_HOURS } from '@/lib/demo/config';
import { findDemoPreviewIdentity, findDemoIdentityById } from '@/lib/demo/security';
import {
  DEMO_PREVIEW_RETURN_COOKIE,
  DEMO_PREVIEW_TENANTS,
  DEMO_PREVIEW_WORKSPACES,
  isDemoPreviewRole,
  isDemoPreviewTenant,
} from '@/lib/demo/preview';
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

/** GET: daftar tenant & role preview yang tersedia (hanya superadmin Demo). */
export async function GET() {
  if (configuredAppMode() !== 'demo') return json({ error: 'Not Found' }, 404);
  const session = await getSession();
  if (!session || session.role !== 'superadmin') {
    return json({ error: 'Forbidden' }, 403);
  }
  return json({
    tenants: DEMO_PREVIEW_TENANTS,
    roles: Object.entries(DEMO_PREVIEW_WORKSPACES).map(([role, workspace]) => ({
      role,
      workspace,
    })),
  });
}

/** POST: buat sesi preview sintetis atas dasar sesi superadmin yang sah. */
export async function POST(request: Request) {
  if (configuredAppMode() !== 'demo') return json({ error: 'Not Found' }, 404);
  if (!isSameOrigin(request)) return json({ error: 'Forbidden: asal permintaan tidak dikenali' }, 403);

  const session = await getSession(request);
  if (!session || session.role !== 'superadmin') {
    return json({ error: 'Forbidden: hanya Superadmin Demo yang dapat membuka Test Dashboard' }, 403);
  }

  let body: { tenantId?: unknown; role?: unknown };
  try {
    body = (await request.json()) as { tenantId?: unknown; role?: unknown };
  } catch {
    return json({ error: 'Body JSON tidak valid' }, 400);
  }

  const tenantId = typeof body.tenantId === 'string' ? body.tenantId : '';
  const role = typeof body.role === 'string' ? body.role : '';
  if (!isDemoPreviewTenant(tenantId) || !isDemoPreviewRole(role)) {
    return json({ error: 'Tenant atau role preview tidak valid' }, 400);
  }

  const target = findDemoPreviewIdentity(tenantId, role);
  if (!target || !target.aktif) {
    return json({ error: 'Identitas preview tidak tersedia' }, 404);
  }

  const superadmin = findDemoIdentityById(session.id);
  if (!superadmin || superadmin.role !== 'superadmin') {
    return json({ error: 'Sesi superadmin tidak valid' }, 403);
  }

  const token = await createSession({
    id: target.id,
    email: target.email,
    nama: target.nama,
    role: target.role,
    tenantId: target.tenantId,
    ...(target.role === 'pelanggan' ? { customerId: target.customerId } : {}),
    tokenVersion: target.tokenVersion,
  });
  const returnTicket = await createDemoReturnTicket({
    id: superadmin.id,
    tokenVersion: superadmin.tokenVersion,
  });

  const isHttps =
    request.headers.get('x-forwarded-proto') === 'https' || request.url.startsWith('https://');

  const response = json({
    ok: true,
    tenantId: target.tenantId,
    role: target.role,
    workspace: DEMO_PREVIEW_WORKSPACES[target.role],
    nama: target.nama,
  });

  response.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    maxAge: DEMO_SESSION_HOURS * 60 * 60,
    path: '/',
  });
  response.cookies.set(DEMO_PREVIEW_RETURN_COOKIE, returnTicket, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    maxAge: 30 * 60,
    path: '/',
  });

  return response;
}

export async function DELETE(request: Request) {
  return POST(request);
}
