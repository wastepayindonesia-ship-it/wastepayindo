import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AdminShell from "@/components/AdminShell";
import { MitraDashboardScreen } from "@/components/dashboard/MitraDashboardScreen";
import { MitraFeeDashboardCard } from "@/components/dashboard/MitraFeeDashboardCard";
import { getSession } from "@/lib/auth";
import { getBrandConfig } from "@/lib/brand";
import { getAllowedMenus } from "@/lib/rbac";
import { getMitraFeeSummary } from "@/lib/fee-dashboard";
import { resolveTenantByIdWithDbFallback, resolveTenantWithDbFallback } from "@/lib/tenant";
import { applyDemoPreviewTenant } from "@/lib/tenant/demo-host";
import { getMitraDashboardStats } from "@/lib/server/dashboard-stats";
import type { AdminShellInitialContext } from "@/components/admin/AdminShellContext";

export const dynamic = "force-dynamic";

export default async function MitraDashboardPage() {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    redirect("/login?error=akses");
  }

  const headersList = await headers();
  const host = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  const resolved = applyDemoPreviewTenant(await resolveTenantWithDbFallback(host), session);
  const brand = getBrandConfig();

  const mitraTenant =
    resolved.isCore && session.tenantId
      ? await resolveTenantByIdWithDbFallback(session.tenantId)
      : null;
  const activeTenant = mitraTenant || (resolved.isValid && !resolved.isCore ? resolved.tenant : null);
  if (!activeTenant || activeTenant.id === "tenant-core-o2w") {
    redirect("/login?error=tenant_mismatch");
  }

  const effectiveIsPilot = activeTenant.slug === "upsheru";
  const mitraBrandName = activeTenant.branding?.namaMitra || brand.name || "WastePay";

  const allowedSet = new Set(getAllowedMenus(session.role));
  const [stats, mitraFee] = await Promise.all([
    getMitraDashboardStats(activeTenant.id, effectiveIsPilot),
    getMitraFeeSummary(activeTenant.id, effectiveIsPilot),
  ]);

  const shellContext: AdminShellInitialContext = {
    initialUser: {
      id: session.id,
      email: session.email,
      nama: session.nama,
      role: session.role,
    },
    isCore: false,
    tenant: activeTenant,
    brandName: mitraBrandName,
    brandTagline: activeTenant.branding?.kota || activeTenant.branding?.tagline || "Kota Depok",
    brandLogo: activeTenant.branding?.logoUrl || "/images/wastepay-indonesia-logo.svg",
  };

  return (
    <AdminShell shellContext={shellContext}>
      <MitraDashboardScreen
        stats={stats}
        mitraBrandName={mitraBrandName}
        allowedMenus={[...allowedSet]}
        feeCard={<MitraFeeDashboardCard fee={mitraFee} mitraName={mitraBrandName} />}
      />
    </AdminShell>
  );
}
