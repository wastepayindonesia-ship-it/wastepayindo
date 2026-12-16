import { headers } from "next/headers";
import { configuredAppMode } from "@/lib/demo/config";
import { resolveTenantWithDbFallback, resolveTenantByIdWithDbFallback } from "@/lib/tenant";
import { applyDemoPreviewTenant } from "@/lib/tenant/demo-host";
import { getBrandConfig } from "@/lib/brand";
import { getSession } from "@/lib/auth";
import { getAllowedMenus } from "@/lib/rbac";
import { getMitraFeeSummary } from "@/lib/fee-dashboard";
import { MitraFeeDashboardCard } from "@/components/dashboard/MitraFeeDashboardCard";
import CoreSaaSDashboard from "@/components/core/CoreSaaSDashboard";
import { MitraDashboardScreen } from "@/components/dashboard/MitraDashboardScreen";
import { getCoreDashboardStats, getMitraDashboardStats } from "@/lib/server/dashboard-stats";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const headersList = await headers();
  const host = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  const rawTenantCtx = await resolveTenantWithDbFallback(host);
  const session = await getSession();

  const isDemo = configuredAppMode() === "demo";
  const tenantCtx = isDemo
    ? applyDemoPreviewTenant(rawTenantCtx, session)
    : rawTenantCtx;
  const isSuperadminControl = (tenantCtx.isCore || isDemo) && session?.role === "superadmin";
  if (isSuperadminControl) {
    const coreStats = await getCoreDashboardStats();
    return <CoreSaaSDashboard stats={coreStats} />;
  }

  let effectiveTenantId = tenantCtx.tenant.id;
  let effectiveIsPilot = tenantCtx.isPilot;
  let mitraBrandName = tenantCtx.tenant.branding?.namaMitra || getBrandConfig().name;

  if (tenantCtx.isCore && session?.tenantId && session.tenantId !== "tenant-core-o2w") {
    const mitraCfg = await resolveTenantByIdWithDbFallback(session.tenantId);
    effectiveTenantId = session.tenantId;
    effectiveIsPilot = mitraCfg?.slug === "upsheru";
    mitraBrandName = mitraCfg?.branding?.namaMitra || "Mitra WastePay";
  }

  const allowedSet = new Set(session ? getAllowedMenus(session.role) : []);
  const canAccess = (menuKey: string) => allowedSet.has(menuKey);
  const showFeeCard = canAccess("laporan") || canAccess("tagihan");

  const [stats, mitraFee] = await Promise.all([
    getMitraDashboardStats(effectiveTenantId, effectiveIsPilot),
    showFeeCard ? getMitraFeeSummary(effectiveTenantId, effectiveIsPilot) : Promise.resolve(null),
  ]);

  return (
    <MitraDashboardScreen
      stats={stats}
      mitraBrandName={mitraBrandName}
      allowedMenus={[...allowedSet]}
      feeCard={mitraFee ? <MitraFeeDashboardCard fee={mitraFee} mitraName={mitraBrandName} /> : undefined}
    />
  );
}
