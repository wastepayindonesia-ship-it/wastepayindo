import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AdminShell from "@/components/AdminShell";
import CoreSaaSDashboard from "@/components/core/CoreSaaSDashboard";
import { getSession } from "@/lib/auth";
import { configuredAppMode } from "@/lib/demo/config";
import { CORE_TENANT, resolveTenantWithDbFallback } from "@/lib/tenant";
import { getCoreDashboardStats } from "@/lib/server/dashboard-stats";
import type { AdminShellInitialContext } from "@/components/admin/AdminShellContext";

export const dynamic = "force-dynamic";

export default async function PlatformWorkspacePage() {
  const session = await getSession();
  if (!session || session.role !== "superadmin") {
    redirect("/login?error=akses");
  }

  const headersList = await headers();
  const host = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  const resolved = await resolveTenantWithDbFallback(host);
  const isDemo = configuredAppMode() === "demo";
  if (!resolved.isValid || (!resolved.isCore && !isDemo)) {
    redirect("/login?error=akses");
  }

  const coreStats = await getCoreDashboardStats();

  const shellContext: AdminShellInitialContext = {
    initialUser: {
      id: session.id,
      email: session.email,
      nama: session.nama,
      role: session.role,
    },
    isCore: true,
    tenant: resolved.isCore ? resolved.tenant : CORE_TENANT,
    brandName: "WastePay",
    brandTagline: "Platform Pusat Depok",
    brandLogo: "/images/wastepay-indonesia-logo.svg",
  };

  return (
    <AdminShell shellContext={shellContext}>
      <CoreSaaSDashboard stats={coreStats} />
    </AdminShell>
  );
}
