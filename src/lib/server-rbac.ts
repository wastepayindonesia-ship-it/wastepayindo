import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "./auth";
import { configuredAppMode } from "@/lib/demo/config";
import { applyDemoPreviewTenant } from "@/lib/tenant/demo-host";
import { hasRole, type SessionUser, type Role } from "./rbac";
import {
  buildTenantFilter,
  resolveTenantByIdWithDbFallback,
  resolveTenantWithDbFallback,
  verifyUserTenantMembership,
  type TenantContext,
  type TenantScope,
} from "./tenant";

/** Server-side page guard; standalone print routes must not rely on proxy alone. */
export async function requirePageRole(minRole: Role): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!hasRole(user, minRole)) {
    redirect(user.role === "petugas" ? "/driver?error=akses" : user.role === 'operasional' ? '/operasional?error=akses' : user.role === 'pelanggan' ? '/portal?error=akses' : user.role === 'kasir' ? '/kasir?error=akses' : "/dashboard?error=akses");
  }
  return user;
}

/**
 * Guard gabungan RBAC + Tenant Context untuk halaman server operasional & dokumen cetak.
 * Mendukung mode platform tunggal WastePay (mitra mengakses via host utama terikat `session.tenantId`)
 * maupun domain kustom mitra, sambil memblokir cross-tenant & Core control plane.
 */
export async function requirePageTenantRole(minRole: Role): Promise<{
  session: SessionUser;
  host: string;
  tenantCtx: TenantContext;
  tenantScope: TenantScope;
  tenantFilter: ReturnType<typeof buildTenantFilter>;
}> {
  const session = await requirePageRole(minRole);
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "";
  const rawTenantCtx = await resolveTenantWithDbFallback(host);

  if (!rawTenantCtx.isValid) {
    redirect("/login?error=sesi");
  }

  let effectiveCtx =
    configuredAppMode() === "demo"
      ? applyDemoPreviewTenant(rawTenantCtx, session)
      : rawTenantCtx;

  if (effectiveCtx.isCore) {
    if (session.role === "superadmin") {
      redirect("/dashboard?notice=tenant_scope_only");
    }
    if (!session.tenantId || session.tenantId === "tenant-core-o2w") {
      redirect("/login?error=tenant_mismatch");
    }
    const mitraCfg = await resolveTenantByIdWithDbFallback(session.tenantId);
    if (!mitraCfg || mitraCfg.status === "suspend") {
      redirect("/login?error=tenant_mismatch");
    }
    effectiveCtx = {
      ...rawTenantCtx,
      tenant: mitraCfg,
      isCore: false,
      isPilot: mitraCfg.slug === "upsheru",
    };
  } else if (
    session.role !== "superadmin" &&
    (!session.tenantId || session.tenantId !== effectiveCtx.tenant.id)
  ) {
    redirect("/login?error=tenant_mismatch");
  }

  // This legacy page helper returns a tenant-wide filter, not an estate,
  // assignment or customer filter. Never hand it to a narrower principal.
  // Platform access to tenant documents needs a separate explicit audit scope.
  if (session.role === "superadmin") redirect("/dashboard?notice=tenant_scope_only");
  const membership = await verifyUserTenantMembership(session.id, effectiveCtx.tenant.id, session.role);
  if (!membership.isMember || membership.role !== "admin" || session.role !== "admin") {
    redirect("/login?error=akses");
  }
  const tenantScope: TenantScope = {
    tenantId: effectiveCtx.tenant.id,
    isPilot: false, // Null-owned historical rows cannot be authorized by host.
  };
  return {
    session: { ...session, role: membership.role },
    host,
    tenantCtx: effectiveCtx,
    tenantScope,
    tenantFilter: buildTenantFilter(tenantScope.tenantId, Boolean(tenantScope.isPilot)),
  };
}

/**
 * Middleware to require a minimum role for API routes
 * Server-only: uses getSession() which imports next/headers
 */
export async function requireRole(
  request?: Request,
  minRole: Role = "admin"
): Promise<{ user: SessionUser } | NextResponse> {
  const user = await getSession(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasRole(user, minRole)) {
    return NextResponse.json(
      { error: "Forbidden: Anda tidak memiliki akses ke fitur ini" },
      { status: 403 }
    );
  }
  return { user };
}
