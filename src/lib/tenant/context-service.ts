import { NextResponse } from "next/server";
import { identityPrisma as prisma } from "@/lib/db/clients";
import {
  findMembership,
  findTenantStatus,
  findTenantByDomain,
} from "@/lib/server/identity-store";
import { getSession } from "@/lib/auth";
import { configuredAppMode } from "@/lib/demo/config";
import { ROLE_HIERARCHY, hasRole, type Role } from "@/lib/rbac";
import {
  TenantConfig,
  TenantContext,
  TenantRequestContext,
  TenantMembershipInfo,
  EstateScope,
} from "./types";
import { normalizeHost, CORE_TENANT, KNOWN_TENANTS, registerDynamicTenant } from "./config";
import { resolveTenantWithDbFallback, dbTenantToConfig, TENANT_REGISTRY_SELECT } from "./server-resolver";
import { getTenantDb } from "./db-manager";
import { applyDemoPreviewTenant } from "./demo-host";

export type TenantContextResult =
  | {
      success: true;
      context: TenantRequestContext;
      db: ReturnType<typeof getTenantDb>;
    }
  | {
      success: false;
      response: NextResponse;
      error: string;
      status: number;
    };

/**
 * Resolusi Tenant Context dari Request Header secara ketat (Anti-Spoofing & Trusted Proxy Validation)
 */
export async function getTenantFromRequest(request?: Request | null): Promise<TenantContext> {
  if (!request) {
    return resolveTenantWithDbFallback(null);
  }

  // Trusted proxy validation: periksa header host & x-forwarded-host
  const xForwardedHost = request.headers.get("x-forwarded-host");
  const hostHeader = request.headers.get("host");
  
  // Anti-spoofing: sanitasi input host
  const rawHost = xForwardedHost || hostHeader || "";
  const cleanHost = normalizeHost(rawHost);

  const resolved = await resolveTenantWithDbFallback(cleanHost);

  // Mode Demo: satu host melayani beberapa tenant sintetis. Sesi preview yang
  // sudah tertandatangani menentukan tenant aktifnya; tenant tetap harus
  // terdaftar di registry preview sintetis (tidak ada data pelanggan asli).
  if (configuredAppMode() === "demo") {
    const session = await getSession(request as Request);
    return applyDemoPreviewTenant(resolved, session);
  }

  return resolved;
}

/**
 * Resolusi konfigurasi Tenant berdasarkan `tenantId` dari sesi user (untuk mode platform tunggal WastePay).
 */
export async function resolveTenantByIdWithDbFallback(
  tenantId?: string | null
): Promise<TenantConfig | null> {
  if (!tenantId || tenantId === CORE_TENANT.id) return null;
  const known = KNOWN_TENANTS.find((t) => t.id === tenantId);
  if (known) return known;
  try {
    const dbTenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: TENANT_REGISTRY_SELECT,
    });
    if (dbTenant) {
      const cfg = dbTenantToConfig(dbTenant);
      registerDynamicTenant(cfg);
      return cfg;
    }
  } catch {
    // Fallback
  }
  return null;
}

/**
 * Turunkan cakupan estate dari role efektif + estateId membership (SEC-06).
 *
 * Aturan:
 *  - `admin`/`superadmin` (level ≥ 50) → `tenant_all`.
 *  - `kasir`/`petugas` dengan `estateId` terisi → `single_estate`.
 *  - `kasir`/`petugas` tanpa `estateId` → `deny` untuk data estate.
 *
 * `estateId` NULL sengaja TIDAK diartikan sebagai "semua estate": itu akan
 * memberi petugas akses ke seluruh rumah di tenant hanya karena kolomnya kosong.
 */
function deriveEstateScope(role: string, membershipEstateId: number | null): EstateScope {
  const level = ROLE_HIERARCHY[role as Role] ?? 0;
  if (level >= ROLE_HIERARCHY.admin) return "tenant_all";
  if (membershipEstateId !== null && membershipEstateId !== undefined) return "single_estate";
  return "deny";
}

export type MembershipSource = "membership" | "superadmin";

export interface MembershipResult {
  isMember: boolean;
  /** Role efektif yang mengikat request ini (membership.role bila ada, bukan session.role). */
  role: string;
  membership?: TenantMembershipInfo;
  source?: MembershipSource;
}

/**
 * Validasi keanggotaan user dalam tenant (Mencegah Arbitrary Tenant Switching / Cross-Tenant Access).
 *
 * Fail-closed: baris `TenantMembership` yang ada tetapi `aktif = false` MENOLAK akses dan
 * TIDAK boleh jatuh ke fallback `User.tenantId` — jika tidak, admin yang sengaja dicabut
 * keanggotaannya tetap bisa masuk lewat kolom legacy.
 */
export async function verifyUserTenantMembership(
  userId: number,
  tenantId: string,
  userRole: string
): Promise<MembershipResult> {
  // Platform identity is not an implicit membership in every business tenant.
  if (userRole === "superadmin") {
    return tenantId === CORE_TENANT.id
      ? { isMember: true, role: "superadmin", source: "superadmin" }
      : { isMember: false, role: "" };
  }

  // 1. Tabel TenantMembership adalah sumber otoritatif bila barisnya ada.
  // D1: membership dibaca lewat identity store (identity role, tanpa akses data bisnis).
  let membershipRow: Awaited<ReturnType<typeof findMembership>> = null;
  try {
    membershipRow = await findMembership(userId, tenantId);
  } catch {
    return { isMember: false, role: "" };
  }

  if (membershipRow) {
    return {
      isMember: true,
      role: membershipRow.role,
      source: "membership",
      membership: {
        id: membershipRow.id,
        userId: membershipRow.userId,
        tenantId: membershipRow.tenantId,
        role: membershipRow.role,
        aktif: membershipRow.aktif,
        estateId: membershipRow.estateId ?? null,
      },
    };
  }

  // User.tenantId binds a session; it is never proof of active membership.

  return { isMember: false, role: "" };
}

/**
 * Centralized Tenant Context Service untuk API Route Handlers & Server Actions
 * Memastikan:
 * 1. Domain terdaftar dan sah (bukan domain liar).
 * 2. Tenant dalam status aktif (bukan suspended).
 * 3. User terautentikasi dan memiliki membership yang valid pada tenant bersangkutan.
 * 4. Role user memenuhi level minimum.
 * 5. Parameter `tenantId` dari client diabaikan sepenuhnya; tenantId selalu diambil dari server context.
 */
export async function requireTenantContext(
  request: Request,
  minRole: Role = "petugas"
): Promise<TenantContextResult> {
  // 1. Resolusi Tenant dari Domain/Host yang terverifikasi
  const tenantCtx = await getTenantFromRequest(request);

  if (!tenantCtx.isValid) {
    if (tenantCtx.isSuspended) {
      return {
        success: false,
        status: 403,
        error: "Tenant Suspended",
        response: NextResponse.json(
          {
            error: "Tenant Suspended",
            message: tenantCtx.rejectionReason || "Organisasi tenant ini telah ditangguhkan.",
          },
          { status: 403 }
        ),
      };
    }

    return {
      success: false,
      status: 421,
      error: "Misdirected Request",
      response: NextResponse.json(
        {
          error: "Misdirected Request",
          message: tenantCtx.rejectionReason || "Domain tidak terdaftar dalam platform WastePay.id.",
          host: tenantCtx.currentHost,
        },
        { status: 421 }
      ),
    };
  }

  // 2. Autentikasi Sesi User
  const session = await getSession(request);
  if (!session) {
    return {
      success: false,
      status: 401,
      error: "Unauthorized",
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  // 3. & 4. Resolusi Batasan Platform Pusat vs Mitra pada Domain WastePay Terpadu
  let activeTenant = tenantCtx.tenant;
  let effectiveIsCore = tenantCtx.isCore;
  let effectiveIsPilot = tenantCtx.isPilot;
  // Role efektif request. Untuk request tenant, role membership mengikat dan
  // menimpa role global pada sesi (mencegah eskalasi lewat role User.role).
  let effectiveRole: string = session.role;
  // Cakupan estate (SEC-06). Default aman: `deny` sampai membership membuktikan
  // sebaliknya. `estateId` pada membership yang NULL berarti "seluruh estate
  // tenant" HANYA untuk role yang memang berwenang penuh.
  let estateScope: EstateScope = "deny";
  let effectiveEstateId: number | null = null;

  if (tenantCtx.isCore && session.role !== "superadmin") {
    // Mode Platform Tunggal WastePay: Mitra dapat beroperasi di host utama WastePay,
    // namun dibatasi ketat ke `session.tenantId` miliknya sendiri.
    if (!session.tenantId || session.tenantId === CORE_TENANT.id) {
      return {
        success: false,
        status: 403,
        error: "Forbidden",
        response: NextResponse.json(
          { error: "Forbidden: Akun mitra harus terikat ke organisasi mitra aktif." },
          { status: 403 }
        ),
      };
    }

    const mitraTenant = await resolveTenantByIdWithDbFallback(session.tenantId);
    if (!mitraTenant || mitraTenant.status === "suspend") {
      return {
        success: false,
        status: 403,
        error: "Forbidden: Tenant Inactive",
        response: NextResponse.json(
          { error: "Forbidden: Akun organisasi mitra Anda sedang nonaktif atau ditangguhkan." },
          { status: 403 }
        ),
      };
    }

    const membershipCheck = await verifyUserTenantMembership(
      session.id,
      mitraTenant.id,
      session.role
    );
    if (!membershipCheck.isMember) {
      return {
        success: false,
        status: 403,
        error: "Forbidden: Tenant Mismatch",
        response: NextResponse.json(
          {
            error: "Forbidden",
            message: "Akun Anda tidak memiliki hak akses ke mitra ini.",
          },
          { status: 403 }
        ),
      };
    }

    activeTenant = mitraTenant;
    effectiveIsCore = false;
    effectiveIsPilot = mitraTenant.slug === "upsheru";
    effectiveRole = membershipCheck.role || "";
    estateScope = deriveEstateScope(effectiveRole, membershipCheck.membership?.estateId ?? null);
    effectiveEstateId = membershipCheck.membership?.estateId ?? null;
  } else if (!tenantCtx.isCore) {
    if (session.role !== "superadmin" && session.tenantId !== tenantCtx.tenant.id) {
      return {
        success: false, status: 403, error: "Forbidden: Tenant Mismatch",
        response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
      };
    }
    const membershipCheck = await verifyUserTenantMembership(
      session.id,
      tenantCtx.tenant.id,
      session.role
    );

    if (!membershipCheck.isMember) {
      return {
        success: false,
        status: 403,
        error: "Forbidden: Tenant Mismatch",
        response: NextResponse.json(
          {
            error: "Forbidden",
            message: "Akun Anda tidak memiliki hak akses atau keanggotaan pada tenant organisasi ini.",
          },
          { status: 403 }
        ),
      };
    }

    effectiveRole = membershipCheck.role || "";
    estateScope = deriveEstateScope(effectiveRole, membershipCheck.membership?.estateId ?? null);
    effectiveEstateId = membershipCheck.membership?.estateId ?? null;
  }

  // 5. Enforce Hierarki Role Minimum memakai role EFEKTIF (membership), bukan role sesi.
  //    Role yang tidak dikenal otomatis bernilai 0 sehingga ditolak.
  if (!hasRole({ ...session, role: effectiveRole }, minRole)) {
    return {
      success: false,
      status: 403,
      error: "Forbidden: Insufficient Role",
      response: NextResponse.json(
        { error: "Forbidden: Anda tidak memiliki wewenang untuk mengakses sumber daya ini." },
        { status: 403 }
      ),
    };
  }

  // 6. Dapatkan client database terisolasi (Dedicated DB jika Enterprise/Pilot, Shared DB jika Standard)
  const db = getTenantDb(activeTenant);

  const context: TenantRequestContext = {
    tenantId: activeTenant.id,
    tenantSlug: activeTenant.slug,
    tenant: activeTenant,
    isCore: effectiveIsCore,
    isPilot: effectiveIsPilot,
    isDedicatedDb: activeTenant.dbConfig.isDedicated,
    user: { ...session, role: effectiveRole },
    role: effectiveRole,
    estateScope,
    estateId: estateScope === "single_estate" ? effectiveEstateId : null,
  };

  return {
    success: true,
    context,
    db,
  };
}
