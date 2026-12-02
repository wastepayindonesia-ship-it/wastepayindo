import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import { isFeatureEnabled, resolveTenantWithDbFallback } from "@/lib/tenant";

export function extractTrustedHost(headersObj: { get(name: string): string | null }): string {
  const hasProxyHeader = Boolean(headersObj.get("x-forwarded-for") || headersObj.get("x-real-ip"));
  const forwardedHost = headersObj.get("x-forwarded-host");
  const hostHeader = headersObj.get("host") || "";
  return (hasProxyHeader && forwardedHost) ? forwardedHost : (hostHeader || forwardedHost || "");
}

export async function resolvePublicMarketplaceTenant(headersObj: { get(name: string): string | null }) {
  const rawHost = extractTrustedHost(headersObj);
  const tenantCtx = await resolveTenantWithDbFallback(rawHost);

  if (!tenantCtx.isValid || tenantCtx.isCore) {
    return { ok: false as const, status: 403, error: "Marketplace tidak tersedia pada portal ini" };
  }

  if (!isFeatureEnabled(tenantCtx.tenant, "marketplace")) {
    return { ok: false as const, status: 403, error: "Fitur marketplace tidak diaktifkan untuk mitra ini" };
  }

  return { ok: true as const, tenantCtx };
}

export async function requireMarketplaceAdmin(request: Request): Promise<
  | { ok: true; tenantId: string; user: NonNullable<Awaited<ReturnType<typeof getSession>>> }
  | { ok: false; response: NextResponse }
> {
  const user = await getSession(request);
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 }),
    };
  }

  if (!hasRole(user, "admin")) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Forbidden — Hanya admin yang dapat mengelola katalog affiliate" },
        { status: 403 }
      ),
    };
  }

  const rawHost = extractTrustedHost(request.headers);
  const tenantCtx = await resolveTenantWithDbFallback(rawHost);

  if (!tenantCtx.isValid || tenantCtx.isCore) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Manajemen marketplace hanya tersedia pada portal mitra operasional aktif" },
        { status: 403 }
      ),
    };
  }

  if (!isFeatureEnabled(tenantCtx.tenant, "marketplace")) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Fitur marketplace belum diaktifkan untuk mitra ini" },
        { status: 403 }
      ),
    };
  }

  if (user.role !== "superadmin" && (!user.tenantId || user.tenantId !== tenantCtx.tenant.id)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Akses lintas tenant ditolak" },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    tenantId: tenantCtx.tenant.id,
    user,
  };
}
