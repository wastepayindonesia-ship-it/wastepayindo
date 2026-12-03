export type Role = "superadmin" | "admin" | "kasir" | "petugas";

export const ROLE_HIERARCHY: Record<Role, number> = {
  superadmin: 100,
  admin: 50,
  kasir: 20,
  petugas: 10,
};

export const ROLE_LABELS: Record<Role, string> = {
  superadmin: "Super Admin",
  admin: "Admin",
  kasir: "Kasir",
  petugas: "Petugas Lapangan",
};

export type SessionUser = {
  id: number;
  email: string;
  nama: string;
  role: string;
  tenantId?: string | null;
};

/**
 * Check if user has sufficient role level
 */
export function hasRole(user: SessionUser, minRole: Role): boolean {
  const userLevel = ROLE_HIERARCHY[user.role as Role] ?? 0;
  const requiredLevel = ROLE_HIERARCHY[minRole];
  return userLevel >= requiredLevel;
}

/**
 * Get allowed menu items based on role
 */
export function getAllowedMenus(role: string): string[] {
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
      ...allMenus,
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
    ];
  if (role === "admin") return allMenus;
  if (role === "kasir") return ["dashboard", "peta", "tagihan", "pickup-insidental", "laporan", "notifikasi"];
  if (role === "petugas")
    return ["peta", "survei", "pengangkutan", "tagihan", "jadwal", "komplain", "absensi", "klaim"];

  return [];
}
