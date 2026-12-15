import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AdminShell from "@/components/AdminShell";
import { getSession } from "@/lib/auth";
import { getBrandConfig } from "@/lib/brand";
import { configuredAppMode } from "@/lib/demo/config";
import { CORE_TENANT, resolveTenantByIdWithDbFallback, resolveTenantWithDbFallback } from "@/lib/tenant";
import type { AdminShellInitialContext } from "@/components/admin/AdminShellContext";

export async function generateMetadata(): Promise<Metadata> {
  const brand = getBrandConfig();
  return {
    title: brand.isCustomBrand
      ? `Admin Control Hub | ${brand.name}`
      : "Portal Operasional | WastePay Depok",
    robots: {
      index: false,
      follow: false,
      noarchive: true,
      nosnippet: true,
    },
  };
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const headersList = await headers();
  const host = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  const resolved = await resolveTenantWithDbFallback(host);
  const brand = getBrandConfig();

  // Mode Platform Tunggal WastePay:
  // Superadmin mengakses Control Tower pusat (`isCore: true`);
  // Mitra (`admin`/`kasir`/`petugas`) di host utama otomatis diarahkan ke konteks `session.tenantId` miliknya.
  const isDemo = configuredAppMode() === "demo";
  const isPlatformControl = (resolved.isCore || isDemo) && session.role === "superadmin";
  const mitraTenant =
    (resolved.isCore || isDemo) && session.role !== "superadmin" && session.tenantId
      ? await resolveTenantByIdWithDbFallback(session.tenantId)
      : null;
  const activeTenant = isPlatformControl
    ? CORE_TENANT
    : mitraTenant || (resolved.isValid ? resolved.tenant : null);

  const shellContext: AdminShellInitialContext = {
    initialUser: {
      id: session.id,
      email: session.email,
      nama: session.nama,
      role: session.role,
    },
    isCore: isPlatformControl,
    tenant: activeTenant,
    brandName: isPlatformControl
      ? "WastePay"
      : activeTenant?.branding.namaMitra || brand.name || "WastePay",
    brandTagline: isPlatformControl
      ? "Platform Pusat Depok"
      : activeTenant?.branding.kota || activeTenant?.branding.tagline || "Kota Depok",
    brandLogo: isPlatformControl
      ? "/images/wastepay-indonesia-logo.svg"
      : activeTenant?.branding.logoUrl || "/images/wastepay-indonesia-logo.svg",
  };

  return <AdminShell shellContext={shellContext}>{children}</AdminShell>;
}
