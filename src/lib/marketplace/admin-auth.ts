import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import {
  isFeatureEnabled,
  resolveTenantWithDbFallback,
  verifyUserTenantMembership,
} from "@/lib/tenant";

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

/**
 * Guard administrasi katalog marketplace (Shopee affiliate).
 *
 * ## Model kepemilikan (SEC-19)
 *
 * Domain marketplace yang **aktif** di kode saat ini adalah
 * `ShopeeAffiliateProduct`, dengan `tenantId` NOT NULL. Setiap produk dimiliki
 * tepat satu tenant mitra. Model `Product`/`Order`/`SellerProfile`/
 * `SellerOrder`/`Shipment` ada di schema tetapi tidak dipakai oleh route mana pun
 * — lihat `docs/security/p0/MARKETPLACE_OWNERSHIP.md`.
 *
 * Karena itu aturannya sederhana dan tegas:
 *  - produk selalu dimiliki tenant aktif (`auth.tenantId`),
 *  - tidak ada produk "platform-owned" untuk domain affiliate,
 *  - `tenantId` tidak pernah diambil dari body/query.
 *
 * ## Perbaikan SEC-19
 *
 * Sebelumnya guard ini memakai `hasRole(user, "admin")` dengan `user.role` dari
 * klaim JWT **global** — bug kelas SEC-03. Admin mitra yang diturunkan menjadi
 * `petugas` tetap dapat mengelola katalog sampai tokennya kedaluwarsa
 * (7 hari web / 90 hari mobile). Kini:
 *  - role efektif diambil dari `TenantMembership` (otoritatif),
 *  - membership nonaktif / tidak ada → 403,
 *  - error lookup membership → fail-closed 503 (bukan menebak lewat role global).
 */
export async function requireMarketplaceAdmin(request: Request): Promise<
  | { ok: true; tenantId: string; role: string; user: NonNullable<Awaited<ReturnType<typeof getSession>>> }
  | { ok: false; response: NextResponse }
> {
  const user = await getSession(request);
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 }),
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

  // Tenant milik sesi harus sama dengan tenant host — mencegah superadmin
  // memakai host mitra untuk mengelola katalog tenant lain tanpa jejak.
  if (user.role !== "superadmin" && (!user.tenantId || user.tenantId !== tenantCtx.tenant.id)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Akses lintas tenant ditolak" },
        { status: 403 }
      ),
    };
  }

  // Role EFEKTIF dari membership, bukan role global sesi (SEC-03/SEC-19).
  const membership = await verifyUserTenantMembership(
    user.id,
    tenantCtx.tenant.id,
    user.role
  );

  if (!membership.isMember) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Keanggotaan tenant tidak aktif" },
        { status: 403 }
      ),
    };
  }

  if (!hasRole({ ...user, role: membership.role }, "admin")) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Forbidden — Hanya admin yang dapat mengelola katalog affiliate" },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    tenantId: tenantCtx.tenant.id,
    role: membership.role,
    user,
  };
}
