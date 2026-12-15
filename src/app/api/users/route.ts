import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, hashPassword } from "@/lib/auth";
import { configuredAppMode } from "@/lib/demo/config";
import { CORE_TENANT, getTenantFromRequest, requireTenantContext } from "@/lib/tenant";
import {
  UserAdminError,
  createUser,
  deleteUser,
  listSelectableTenants,
  listUsers,
  updateUser,
  type AdminActor,
} from "@/lib/server/user-admin";

/**
 * Manajemen akun staf.
 *
 * ## Riwayat perbaikan
 *
 * SEC-18: handler memakai `getSession()` + `hasRole(session, "admin")` dan enam
 * fallback `tenant-pilot-upsheru`. Otorisasi kini memakai `requireTenantContext`
 * sehingga role efektif berasal dari membership aktif.
 *
 * D3.1 (batch ini): route **tidak lagi** memakai `prisma` (client runtime).
 * Setelah role dipisah, runtime tidak memiliki akses ke `User`; administrasi
 * akun adalah operasi privileged tersendiri. Seluruh logika dipindahkan ke
 * `src/lib/server/user-admin.ts` yang memakai client `wastepay_admin` dan
 * menegakkan batas otorisasi sendiri (bukan hanya mengandalkan route).
 */

/** Pesan error seragam untuk kegagalan otorisasi/validasi user-admin. */
function userAdminResponse(err: unknown): NextResponse | null {
  if (err instanceof UserAdminError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  return null;
}

function toActor(context: {
  user: { id: number };
  role: string;
  tenantId: string;
}): AdminActor {
  return {
    userId: context.user.id,
    role: context.role,
    tenantId: context.tenantId,
    isSuperadmin: context.role === "superadmin",
  };
}

/**
 * Resolve user-administration context.
 * In live mode (and for all tenant roles in demo mode), delegates strictly to
 * `requireTenantContext(request, "admin")`. In Demo Mode only, the unified demo
 * host serves both platform and pilot routes; allow verified `demo.superadmin`
 * bound to `tenant-core-o2w` to administer synthetic platform/demo users without
 * weakening tenant membership checks anywhere else.
 */
async function resolveUserAdminActor(
  request: Request
): Promise<
  | { success: true; actor: AdminActor; userId: number }
  | { success: false; response: NextResponse }
> {
  if (configuredAppMode() === "demo") {
    const session = await getSession(request);
    if (session && session.role === "superadmin" && session.tenantId === CORE_TENANT.id) {
      const tenantCtx = await getTenantFromRequest(request);
      if (!tenantCtx.isValid) {
        return {
          success: false,
          response: NextResponse.json({ error: "Misdirected Request" }, { status: 421 }),
        };
      }
      return {
        success: true,
        userId: session.id,
        actor: {
          userId: session.id,
          role: "superadmin",
          tenantId: CORE_TENANT.id,
          isSuperadmin: true,
        },
      };
    }
  }

  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return { success: false, response: ctxResult.response };
  return {
    success: true,
    userId: ctxResult.context.user.id,
    actor: toActor(ctxResult.context),
  };
}

export async function GET(request: Request) {
  const resolved = await resolveUserAdminActor(request);
  if (!resolved.success) return resolved.response;
  const { actor } = resolved;

  try {
    const { searchParams } = new URL(request.url);
    const includeMeta = searchParams.get("meta") === "1";

    const users = await listUsers(actor, {
      scope: searchParams.get("scope"),
      tenantIdParam: searchParams.get("tenantId"),
      roleParam: searchParams.get("role"),
      search: searchParams.get("search"),
    });

    if (!includeMeta) return NextResponse.json(users);

    const tenants = await listSelectableTenants(actor);
    return NextResponse.json({ users, tenants });
  } catch (err: unknown) {
    const handled = userAdminResponse(err);
    if (handled) return handled;
    console.error("Users GET error:", err);
    return NextResponse.json({ error: "Gagal memuat data user" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const resolved = await resolveUserAdminActor(request);
  if (!resolved.success) return resolved.response;
  const { actor, userId } = resolved;

  try {
    const body = await request.json();
    const { email, password, nama, role, noTelepon, tenantId } = body;

    if (!email || !password || !nama || !role) {
      return NextResponse.json(
        { error: "Email, password, nama, dan role harus diisi" },
        { status: 400 }
      );
    }

    const created = await createUser(actor, {
      email,
      passwordHash: await hashPassword(password),
      nama,
      role,
      noTelepon: noTelepon ?? null,
      requestedTenantId: tenantId ?? null,
    });

    await prisma.auditLog.create({
      data: {
        aksi: "create",
        entitas: "User",
        entitasId: created.id,
        dataBaru: JSON.stringify(created),
        userId,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err: unknown) {
    const handled = userAdminResponse(err);
    if (handled) return handled;
    console.error("Users POST error:", err);
    return NextResponse.json({ error: "Gagal membuat user" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const resolved = await resolveUserAdminActor(request);
  if (!resolved.success) return resolved.response;
  const { actor, userId } = resolved;

  try {
    const body = await request.json();
    const { id, aktif, password, nama, email, role, noTelepon } = body;

    if (!id) return NextResponse.json({ error: "ID User diperlukan" }, { status: 400 });

    if (aktif !== undefined && typeof aktif !== "boolean") {
      return NextResponse.json({ error: "Status aktif harus boolean" }, { status: 400 });
    }

    const updated = await updateUser(actor, {
      id: Number(id),
      aktif,
      passwordHash: password ? await hashPassword(password) : undefined,
      nama,
      email,
      role,
      noTelepon,
    });

    await prisma.auditLog.create({
      data: {
        aksi: "update",
        entitas: "User",
        entitasId: Number(id),
        dataBaru: JSON.stringify({ id: Number(id), role, aktif }),
        userId,
      },
    });

    return NextResponse.json(updated);
  } catch (err: unknown) {
    const handled = userAdminResponse(err);
    if (handled) return handled;
    console.error("Users PUT error:", err);
    return NextResponse.json({ error: "Gagal mengupdate user" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const resolved = await resolveUserAdminActor(request);
  if (!resolved.success) return resolved.response;
  const { actor, userId } = resolved;

  try {
    const body = await request.json();
    const { id } = body;

    if (!id) return NextResponse.json({ error: "ID User diperlukan" }, { status: 400 });

    await deleteUser(actor, Number(id));

    await prisma.auditLog.create({
      data: {
        aksi: "delete",
        entitas: "User",
        entitasId: Number(id),
        userId,
      },
    });

    return NextResponse.json({ message: "User dihapus" });
  } catch (err: unknown) {
    const handled = userAdminResponse(err);
    if (handled) return handled;
    console.error("Users DELETE error:", err);
    return NextResponse.json({ error: "Gagal menghapus user" }, { status: 500 });
  }
}
