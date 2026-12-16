import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { getJwtSecret, getDemoJwtSecret, COOKIE_NAME } from "./secret";
import { configuredAppMode, DEMO_SESSION_HOURS } from "./demo/config";
import {
  authenticateDemo,
  findDemoIdentityById,
  isDemoPreviewIdentityId,
  loadDemoKeys,
} from "./demo/security";
import { isTenantMemberRole, canAssumeMembershipRole } from './rbac';
import { CORE_TENANT } from "./tenant/config";
import { isValidPhoneIdentifier, phoneVariants } from "./phone";
import {
  findLoginIdentities,
  findSessionIdentity,
  findMembership,
  revokeUserSessions,
} from "./server/identity-store";

export type SessionUser = {
  id: number;
  email: string;
  nama: string;
  role: string;
  tenantId?: string | null;
  customerId?: number | null;
  /** true bila sesi ini adalah sesi Preview dari Test Dashboard (mode Demo). */
  preview?: boolean;
};

const DEMO_RETURN_AUDIENCE = "wastepay-demo-return-v1";

/**
 * Tiket kembali ke Superadmin untuk sesi Demo Preview.
 * Ditandatangani dengan kunci Demo; hanya berisi id + tokenVersion superadmin.
 */
export async function createDemoReturnTicket(user: {
  id: number;
  tokenVersion: number;
}): Promise<string> {
  if (configuredAppMode() !== "demo") {
    throw new Error("Demo return tickets are only available in demo mode.");
  }
  return new SignJWT({ id: user.id, v: user.tokenVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(DEMO_RETURN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("30m")
    .sign(getDemoJwtSecret());
}

export async function verifyDemoReturnTicket(token: string): Promise<{
  id: number;
  tokenVersion: number;
} | null> {
  if (configuredAppMode() !== "demo") return null;
  try {
    const { payload } = await jwtVerify(token, getDemoJwtSecret(), {
      algorithms: ["HS256"],
      audience: DEMO_RETURN_AUDIENCE,
    });
    if (!Number.isInteger(payload.id) || Number(payload.id) <= 0) return null;
    if (!Number.isInteger(payload.v)) return null;
    return { id: Number(payload.id), tokenVersion: Number(payload.v) };
  } catch {
    return null;
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSession(user: SessionUser & { tokenVersion: number }): Promise<string> {
  const isDemo = configuredAppMode() === "demo";
  const signingKey = isDemo ? getDemoJwtSecret() : getJwtSecret();
  const token = await new SignJWT({
    ...(user.role === 'pelanggan' ? { customerId: user.customerId } : {}),
    id: user.id,
    email: user.email,
    nama: user.nama,
    role: user.role,
    tenantId: user.tenantId ?? null,
    v: user.tokenVersion,
    mode: isDemo ? "demo" : "live",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(isDemo ? "wastepay-demo-v1" : "wastepay-live-v1")
    .setIssuedAt()
    .setExpirationTime(isDemo ? `${DEMO_SESSION_HOURS}h` : "7d")
    .sign(signingKey);

  return token;
}

export async function createMobileSession(user: SessionUser & { tokenVersion: number }): Promise<string> {
  if (configuredAppMode() === "demo") {
    throw new Error("Mobile long-lived session signing is disabled in demo mode.");
  }
  const token = await new SignJWT({
    ...(user.role === 'pelanggan' ? { customerId: user.customerId } : {}),
    id: user.id,
    email: user.email,
    nama: user.nama,
    role: user.role,
    tenantId: user.tenantId ?? null,
    v: user.tokenVersion,
    mode: "live",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("wastepay-live-v1")
    .setIssuedAt()
    .setExpirationTime("90d")
    .sign(getJwtSecret());

  return token;
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const isDemo = configuredAppMode() === "demo";
    if (isDemo) {
      const { payload } = await jwtVerify(token, getDemoJwtSecret(), {
        algorithms: ["HS256"],
        audience: "wastepay-demo-v1",
      });
      if (payload.mode !== "demo" || !Number.isInteger(payload.id) || Number(payload.id) <= 0 || !Number.isInteger(payload.v)) {
        return null;
      }
      const demoUser = findDemoIdentityById(Number(payload.id));
      if (!demoUser || !demoUser.aktif || demoUser.tokenVersion !== payload.v) return null;
      if (payload.tenantId !== demoUser.tenantId || payload.role !== demoUser.role) return null;
      if (demoUser.role === "pelanggan" && (!Number.isSafeInteger(demoUser.customerId) || payload.customerId !== demoUser.customerId)) {
        return null;
      }
      return {
        id: demoUser.id,
        email: demoUser.email,
        nama: demoUser.nama,
        role: demoUser.role,
        tenantId: demoUser.tenantId,
        ...(demoUser.role === "pelanggan" ? { customerId: demoUser.customerId } : {}),
        ...(isDemoPreviewIdentityId(demoUser.id) ? { preview: true } : {}),
      };
    }

    const { payload } = await jwtVerify(token, getJwtSecret(), { algorithms: ["HS256"] });
    if (payload.mode === "demo" || payload.aud === "wastepay-demo-v1") {
      return null;
    }
    if (!Number.isInteger(payload.id) || Number(payload.id) <= 0 || !Number.isInteger(payload.v)) {
      return null;
    }

    // D1: akses identitas lewat identity store (role database terpisah),
    // bukan client runtime yang tunduk RLS.
    const user = await findSessionIdentity(Number(payload.id));
    if (!user || !user.aktif || user.tokenVersion !== payload.v) return null;

    // An existing web/mobile session cannot follow an account to another
    // tenant or acquire a new role, even if tokenVersion was not incremented.
    const tenantId = user.tenantId || (user.role === "superadmin" ? CORE_TENANT.id : null);
    if (!tenantId || payload.tenantId !== tenantId || payload.role !== user.role) return null;
    if (user.role === 'superadmin' ? tenantId !== CORE_TENANT.id : !isTenantMemberRole(user.role) || tenantId === CORE_TENANT.id) return null;
    if (user.role === 'pelanggan' && (!Number.isSafeInteger(user.customerId) || user.customerId! <= 0 || payload.customerId !== user.customerId)) return null;
    let role = user.role;
    if (role !== 'superadmin') {
      const membership = await findMembership(user.id, tenantId);
      if (!membership || !canAssumeMembershipRole(user.role, membership.role)) return null;
      role = membership.role;
    }
    const res: SessionUser = {
      id: user.id,
      email: user.email,
      nama: user.nama,
      role,
      tenantId,
      ...(role === 'pelanggan' ? { customerId: user.customerId } : {}),
    };
    return res;
  } catch {
    return null;
  }
}

export async function getSession(request?: Request): Promise<SessionUser | null> {
  try {
    let token: string | undefined;
    if (request) {
      const authHeader = request.headers.get("authorization");
      if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
        token = authHeader.slice(7).trim();
      }
      if (!token) {
        const cookieHeader = request.headers.get("cookie");
        if (cookieHeader) {
          const match = cookieHeader.match(/(?:^|;\s*)(?:session|__Host-session)\s*=\s*([^;]+)/);
          if (match) token = match[1];
        }
      }
    }

    if (!token) {
      try {
        const cookieStore = await cookies();
        token = cookieStore.get(COOKIE_NAME)?.value || cookieStore.get("__Host-session")?.value || cookieStore.get("session")?.value;
      } catch {
        // cookies() might be unavailable
      }
    }
    if (!token) {
      try {
        const headerStore = await headers();
        const authHeader = headerStore.get("authorization");
        if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
          token = authHeader.slice(7).trim();
        }
      } catch {
        // headers() might be unavailable in non-request context
      }
    }
    if (!token) return null;

    return await verifySessionToken(token);
  } catch {
    return null;
  }
}

const LOGIN_FAILED = { error: "Email/No. HP atau password salah" } as const;

export async function login(
  identifier: string,
  password: string
): Promise<{ user: SessionUser; token: string } | { error: string }> {
  if (configuredAppMode() === "demo") {
    const keys = loadDemoKeys();
    if (!keys) {
      return { error: "Autentikasi demo belum dikonfigurasi." };
    }
    const demoUser = await authenticateDemo(keys, identifier, password);
    if (!demoUser || !demoUser.aktif) return LOGIN_FAILED;

    const sessionUser: SessionUser = {
      id: demoUser.id,
      email: demoUser.email,
      nama: demoUser.nama,
      role: demoUser.role,
      tenantId: demoUser.tenantId,
      ...(demoUser.role === "pelanggan" ? { customerId: demoUser.customerId } : {}),
    };
    const token = await createSession({ ...sessionUser, tokenVersion: demoUser.tokenVersion });
    return { user: sessionUser, token };
  }

  const cleanId = identifier.trim();
  const digits = cleanId.replace(/\D/g, "");

  // SEC-09: exact match, bukan `contains`.
  // Nomor dicari lewat varian penulisan yang terbatas (62…, 0…, +62…, …),
  // sehingga tidak ada lagi pencocokan sebagian yang bisa memilih akun salah.
  const phoneCandidates = isValidPhoneIdentifier(digits) ? phoneVariants(digits) : [];

  // D1: lookup identitas lewat identity store (identity role, grant minimum).
  const matches = await findLoginIdentities(cleanId, phoneCandidates);

  // Ambigu: identifier cocok dengan lebih dari satu akun → tolak, jangan pilih
  // yang pertama. Ini mencegah pengambilalihan akun lewat nomor yang mirip.
  if (matches.length > 1) {
    return {
      error:
        "Identifier cocok dengan lebih dari satu akun. Gunakan email atau hubungi admin untuk penyeragaman nomor.",
    };
  }

  const user = matches[0];
  if (!user || !user.aktif) return LOGIN_FAILED;

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return LOGIN_FAILED;

  // Penentuan tenant sesi. Fail-closed: akun operasional tanpa tenantId tidak
  // boleh lagi otomatis dilempar ke tenant pilot. Fallback ke pilot membuat akun
  // yang tenant-nya dicabut tetap mendapat akses ke data mitra percontohan.
  // Superadmin tetap dipetakan ke tenant core karena ia beroperasi di Control Hub.
  if (user.role === "superadmin") {
    if (user.tenantId && user.tenantId !== CORE_TENANT.id) return LOGIN_FAILED;
    const sessionUser: SessionUser = {
      id: user.id,
      email: user.email,
      nama: user.nama,
      role: user.role,
      tenantId: user.tenantId || CORE_TENANT.id,
    };
    const token = await createSession({ ...sessionUser, tokenVersion: user.tokenVersion });
    return { user: sessionUser, token };
  }

  if (!user.tenantId) {
    return {
      error:
        "Akun ini belum terhubung ke organisasi mitra mana pun. Hubungi admin WastePay untuk penautan tenant.",
    };
  }

  if (!isTenantMemberRole(user.role) || user.tenantId === CORE_TENANT.id) return LOGIN_FAILED;
  if (user.role === 'pelanggan' && (!Number.isSafeInteger(user.customerId) || user.customerId! <= 0)) return LOGIN_FAILED;
  const membership = await findMembership(user.id, user.tenantId).catch(() => null);
  if (!membership || !canAssumeMembershipRole(user.role, membership.role)) return LOGIN_FAILED;
  const sessionUser: SessionUser = {
    id: user.id,
    email: user.email,
    nama: user.nama,
    role: membership.role,
    tenantId: user.tenantId,
    ...(membership.role === 'pelanggan' ? { customerId: user.customerId } : {}),
  };

  // JWT binds the identity role; request verification re-reads the effective membership.
  const token = await createSession({ ...sessionUser, role: user.role, tokenVersion: user.tokenVersion });
  return { user: sessionUser, token };
}

/**
 * Cabut seluruh sesi user (logout paksa / reset password).
 *
 * Menambah `tokenVersion` sehingga token lama gagal pada `verifySessionToken`.
 * Berjalan lewat identity role, bukan client runtime.
 */
export async function revokeSessions(userId: number): Promise<boolean> {
  return revokeUserSessions(userId);
}
