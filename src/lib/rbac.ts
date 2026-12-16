export type Role = "superadmin" | "admin" | "operasional" | "kasir" | "petugas" | "pelanggan";

export function isTenantStaffRole(role: string): role is Exclude<Role, 'superadmin' | 'pelanggan'> {
  return role === 'admin' || role === 'operasional' || role === 'kasir' || role === 'petugas';
}

export function isTenantMemberRole(role: string): role is Exclude<Role, 'superadmin'> {
  return isTenantStaffRole(role) || role === 'pelanggan';
}

export function canAssumeMembershipRole(identityRole: string, membershipRole: string): boolean {
  if (!isTenantMemberRole(identityRole) || !isTenantMemberRole(membershipRole)) return false;
  if (identityRole === 'pelanggan' || membershipRole === 'pelanggan') return identityRole === membershipRole;
  if (identityRole === 'operasional' || membershipRole === 'operasional') return identityRole === membershipRole || identityRole === 'admin';
  return (ROLE_HIERARCHY[identityRole] ?? 0) >= (ROLE_HIERARCHY[membershipRole] ?? 0);
}

export const ROLE_HIERARCHY: Record<Role, number> = {
  superadmin: 100,
  admin: 50,
  // No rank inheritance: these principals need explicit endpoint capabilities.
  operasional: 0,
  pelanggan: 0,
  kasir: 20,
  petugas: 10,
};

export const ROLE_LABELS: Record<Role, string> = {
  superadmin: "Super Admin",
  admin: "Admin Mitra",
  operasional: "Admin Operasional",
  pelanggan: "Pelanggan",
  kasir: "Kasir",
  petugas: "Petugas Lapangan",
};

export type SessionUser = {
  id: number;
  email: string;
  nama: string;
  role: string;
  tenantId?: string | null;
  customerId?: number | null;
};

/**
 * Check if user has sufficient role level
 */
export function hasRole(user: SessionUser, minRole: Role): boolean {
  if (minRole === 'pelanggan') return user.role === 'pelanggan';
  if (minRole === 'operasional') return user.role === 'operasional' || user.role === 'admin';
  if (user.role === 'operasional' || user.role === 'pelanggan') return false;
  const userLevel = ROLE_HIERARCHY[user.role as Role] ?? 0;
  const requiredLevel = ROLE_HIERARCHY[minRole];
  return typeof userLevel === 'number' && typeof requiredLevel === 'number' && requiredLevel > 0 && userLevel >= requiredLevel;
}

/**
 * Get allowed menu items based on role
 */
export function getAllowedMenus(role: string): string[] {
  if (role === 'operasional') return ['operasional'];
  if (role === 'pelanggan') return ['portal'];
  const allMenus = [
    "dashboard",
    "daftar",
    "survei",
    "pelanggan",
    "peta",
    "zona",
    "tarif",
    "tagihan",
    "petugas",
    "rute",
    "jadwal",
    "pengangkutan",
    "komplain",
    "chat",
    "kendaraan",
    "transit",
    "sticker",
    "pengeluaran",
    "laporan",
    "pengumuman",
    "artikel",
    "notifikasi",
    "rekonsiliasi",
    "absensi",
    "klaim",
    "tpa",
    "pengaturan",
    "data-kontrol",
    "pickup-insidental",
    "manajemen-marketplace",
    "ai-command",
  ];

  if (role === "superadmin")
    return [
      'dashboard',
      'ai-command',
      "users",
      "audit-log",
      "tenants",
      "ecosystem-map",
      "notifikasi-saas",
      "subscriptions",
      "saas-billing",
      "revenue",
      "tenant-roi",
      "crm-prospek",
      "environmental-impact",
      "platform-settings",
      "demo-access",
    ];
  if (role === "admin") return allMenus;
  if (role === "kasir") return ['kasir'];
  if (role === "petugas") return ['driver'];

  return [];
}
