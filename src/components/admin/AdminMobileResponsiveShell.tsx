"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import Sidebar from "@/components/Sidebar";
import StatusBar from "@/components/StatusBar";
import NotificationBell from "@/components/NotificationBell";
import AdminSyncIndicator from "@/components/admin/AdminSyncIndicator";
import AdminCommandSearch from "@/components/admin/AdminCommandSearch";
import ThemeToggle from "@/components/ThemeToggle";
import { DemoModeBadge } from "@/components/admin/DemoModeBadge";
import { DemoPreviewBanner } from "@/components/platform/DemoPreviewBanner";
import { cn } from "@/lib/utils";
import { Menu, X, ChevronRight, FileSpreadsheet } from "lucide-react";
import { isCoreHostname } from "@/lib/tenant/url-helper";
import { getBrandConfig } from "@/lib/brand";
import { resolveTenantByHost } from "@/lib/tenant/config";
import type { TenantConfig } from "@/lib/tenant/types";
import { useUser } from "@/hooks/useUser";
import { useAdminShellContext } from "@/components/admin/AdminShellContext";
import {
  getAllowedNavKeys,
  getGroupedAdminMenus,
  getMobilePrimaryTabs,
  isNavHrefActive,
} from "@/lib/admin-navigation";

export type AdminMobileResponsiveShellProps = {
  children?: React.ReactNode;
  renderMapSlot?: React.ReactNode;
  tenantName?: string;
  tenantLogo?: string;
};

export default function AdminMobileResponsiveShell({
  children,
  renderMapSlot,
  tenantName,
  tenantLogo,
}: AdminMobileResponsiveShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [prevPath, setPrevPath] = useState(pathname);
  const defaultBrand = getBrandConfig();
  const shellContext = useAdminShellContext();
  const { user: fetchedUser } = useUser();
  const user = fetchedUser || shellContext?.initialUser || null;

  const [fallbackState, setFallbackState] = useState<{
    isCore: boolean;
    tenant: TenantConfig | null;
    brandName: string;
    brandLogo: string;
  } | null>(null);

  useEffect(() => {
    if (shellContext || typeof window === "undefined") return;
    const core = isCoreHostname(window.location.hostname);
    const resolved = resolveTenantByHost(window.location.hostname);
    const validTenant = resolved.isValid ? resolved.tenant : null;
    setFallbackState({
      isCore: core,
      tenant: validTenant,
      brandName: tenantName || (core ? "WastePay.id" : validTenant?.branding.namaMitra || defaultBrand.name),
      brandLogo: tenantLogo || (core ? "" : validTenant?.branding.logoUrl || defaultBrand.logoUrl),
    });
  }, [shellContext, tenantName, tenantLogo, defaultBrand.logoUrl, defaultBrand.name]);

  const isCore = shellContext ? shellContext.isCore : (fallbackState?.isCore ?? false);
  const activeTenant = shellContext ? shellContext.tenant : (fallbackState?.tenant ?? null);
  const brandName = tenantName || (shellContext ? shellContext.brandName : fallbackState?.brandName) || defaultBrand.name;
  const brandLogo = tenantLogo || (shellContext ? shellContext.brandLogo : fallbackState?.brandLogo) || defaultBrand.logoUrl;

  const mobileTabs = useMemo(
    () => getMobilePrimaryTabs({ role: user?.role, isCore, tenant: activeTenant }),
    [user?.role, isCore, activeTenant]
  );

  const stageGroups = useMemo(
    () => getGroupedAdminMenus({ role: user?.role, isCore, tenant: activeTenant }),
    [user?.role, isCore, activeTenant]
  );

  const canExportLaporan = useMemo(() => {
    if (isCore) return false;
    return getAllowedNavKeys({ role: user?.role, isCore, tenant: activeTenant }).includes("laporan");
  }, [user?.role, isCore, activeTenant]);

  // Tutup drawer secara otomatis ketika rute berganti
  if (pathname !== prevPath) {
    setPrevPath(pathname);
    setDrawerOpen(false);
  }

  // Tangani tombol ESC untuk menutup drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Lock scroll body saat drawer slide-up terbuka
  useEffect(() => {
    if (drawerOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [drawerOpen]);

  const isMapRoute = pathname === "/peta" || pathname?.startsWith("/peta/");

  return (
    <div className="em-app flex h-screen bg-[#131211] dark:bg-[#0c0c0b] text-[var(--em-ink)] overflow-hidden">
      {/* ── DESKTOP PERSISTENT SIDEBAR (Layar >= md: 768px) ── */}
      <Sidebar className="hidden md:flex shrink-0" />

      {/* ── MAIN CONTENT CONTAINER (MOBILE HEADER + ROUNDED STAGE) ── */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative md:py-3 md:pr-3">
        <DemoPreviewBanner />
        {/* Mobile Dark Obsidian Header Bar */}
        <div className="md:hidden h-[60px] flex items-center justify-between gap-2 px-3 bg-[#131211] dark:bg-[#0c0c0b] text-[#f3f2f1] shrink-0 select-none">
          <div className="flex items-center gap-2 min-w-0 shrink">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka menu sekunder backoffice"
              aria-expanded={drawerOpen}
              className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-[#201f1d] border border-[#363430] text-[#f3f2f1] hover:bg-[#2a2825] transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span
              className={cn(
                "w-8 h-8 rounded-[10px] font-black flex items-center justify-center text-xs overflow-hidden shrink-0",
                isCore
                  ? "bg-[#ff5b1f] text-[#1a0d06]"
                  : "bg-[#201f1d] border border-[#363430] text-[#f3f2f1]"
              )}
            >
              {brandLogo ? (
                <img src={brandLogo} alt={brandName} className="w-full h-full object-contain p-0.5" />
              ) : (
                isCore ? "O2W" : (brandName.charAt(0) || "W")
              )}
            </span>
            <span className="font-semibold text-[14px] tracking-tight text-[#f3f2f1] truncate max-w-[100px] sm:max-w-[140px]">
              {brandName}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <DemoModeBadge compact />
            <AdminCommandSearch />
            <ThemeToggle />
            <NotificationBell />
          </div>
        </div>

        {/* Embrix Rounded Stage */}
        <div className="em-stage flex-1 flex flex-col min-w-0 overflow-hidden relative">
          {/* Desktop Topbar inside Stage */}
          <header className="hidden md:flex h-[64px] items-center justify-between px-6 bg-[var(--em-card)]/90 backdrop-blur-md border-b border-[var(--em-line)] shrink-0 select-none z-30">
            <div className="flex items-center gap-3 min-w-0">
              <AdminCommandSearch />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <DemoModeBadge />
              {!isCore && <AdminSyncIndicator />}
              <ThemeToggle />
              <NotificationBell />
              <StatusBar />
            </div>
          </header>

          {/* ── CONTENT SLOT ── */}
          {isMapRoute ? (
            <main id="main-content" tabIndex={-1} className="flex-1 overflow-hidden relative h-[calc(100dvh-60px-76px)] md:h-[calc(100vh-88px)] w-full touch-none select-none focus:outline-none">
              {renderMapSlot || children}
            </main>
          ) : (
            <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto w-full min-w-0 focus:outline-none">
              <div className="w-full min-w-0 pb-[calc(96px+env(safe-area-inset-bottom))] md:pb-0">
                {children}
              </div>
            </main>
          )}
        </div>

        {/* ── EMBRIX FLOATING PILL BOTTOM BAR (Layar < md: 768px) ── */}
        {mobileTabs.length > 0 && (
          <nav
            aria-label="Navigasi Utama Mobile"
            className="md:hidden em-tabbar select-none"
          >
            <div
              className="grid items-center"
              style={{ gridTemplateColumns: `repeat(${mobileTabs.length}, minmax(0, 1fr))` }}
            >
              {mobileTabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = tab.matcher(pathname);
                return (
                  <Link
                    key={tab.id}
                    href={tab.href}
                    className={cn(
                      "h-[56px] rounded-[20px] flex flex-col items-center justify-center gap-1 transition-all active:scale-95",
                      isActive
                        ? "bg-[#ff5b1f] text-[#1a0d06] font-bold shadow-sm"
                        : "text-[#b7b3ae] hover:text-[#f3f2f1] font-semibold"
                    )}
                  >
                    <Icon className={cn("w-[21px] h-[21px]", isActive ? "stroke-[2.2]" : "stroke-[1.7]")} />
                    <span className="text-[11px] tracking-tight leading-none truncate max-w-[64px]">
                      {tab.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </nav>
        )}

        {/* ── MOBILE SLIDE-UP DRAWER (TAHAPAN OPERASIONAL) ── */}
        <AnimatePresence>
          {drawerOpen && (
            <div
              className="fixed inset-0 z-50 md:hidden flex flex-col justify-end"
              role="dialog"
              aria-modal="true"
              aria-label="Menu Tahapan Operasional"
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={() => setDrawerOpen(false)}
                aria-hidden="true"
                className="absolute inset-0 bg-black/70 backdrop-blur-sm"
              />

              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 28, stiffness: 300 }}
                className="relative bg-[var(--em-card)] rounded-t-[22px] shadow-2xl border-t border-[var(--em-line-2)] max-h-[88dvh] flex flex-col overflow-hidden z-10 text-[var(--em-ink)]"
              >
                <div className="em-sheet-grip">
                  <i />
                </div>
                <div className="pb-3 px-5 border-b border-[var(--em-line)] flex items-center justify-between shrink-0">
                  <div>
                    <span className="text-base font-bold tracking-tight text-[var(--em-ink)]">
                      Alur Operasional
                    </span>
                    <p className="text-[11px] text-[var(--em-muted)] mt-0.5">
                      Menu disesuaikan dengan tahapan kerja &amp; hak akses Anda
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="p-1.5 text-[var(--em-muted)] hover:text-[var(--em-ink)] rounded-xl hover:bg-[var(--em-card-2)] transition"
                    aria-label="Tutup menu"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 pb-safe">
                  {stageGroups.map((section) => (
                    <div key={section.key} className="space-y-2">
                      <div className="flex items-baseline justify-between px-2">
                        <h4 className="text-[11px] font-bold text-[var(--em-muted)] uppercase tracking-[0.08em]">
                          {section.label}
                        </h4>
                        {section.subtitle && (
                          <span className="text-[11px] text-[var(--em-muted-2)]">
                            {section.subtitle}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-1.5">
                        {section.items.map((item) => {
                          const Icon = item.icon;
                          const isItemActive = isNavHrefActive(pathname, item.href);
                          return (
                            <Link
                              key={item.key}
                              href={item.href}
                              onClick={() => setDrawerOpen(false)}
                              className={cn(
                                "flex items-center justify-between p-3 rounded-2xl transition-all border",
                                isItemActive
                                  ? "bg-[var(--em-accent-soft)] border-[var(--em-accent-text)]/30 text-[var(--em-ink)]"
                                  : "bg-[var(--em-card-2)] hover:bg-[var(--em-well)] border-[var(--em-line)] text-[var(--em-ink)]"
                              )}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={cn(
                                    "w-9 h-9 rounded-xl flex items-center justify-center shrink-0",
                                    isItemActive
                                      ? "bg-[#ff5b1f] text-[#1a0d06]"
                                      : "bg-[var(--em-card)] text-[var(--em-ink-2)] border border-[var(--em-line)]"
                                  )}
                                >
                                  <Icon className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold truncate">
                                      {item.label}
                                    </span>
                                    {item.badge && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-[var(--em-card)] border border-[var(--em-line)] text-[var(--em-muted)] text-[10px] font-bold">
                                        {item.badge}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-[var(--em-muted)] truncate mt-0.5">
                                    {item.desc}
                                  </p>
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-[var(--em-muted)] shrink-0 ml-2" />
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  {canExportLaporan && (
                    <div className="pt-2 border-t border-[var(--em-line)]">
                      <Link
                        href="/laporan-pembayaran-cetak"
                        target="_blank"
                        className="flex items-center justify-between p-3 rounded-2xl bg-[#131211] text-[#f3f2f1] border border-[#363430] active:scale-[0.98] transition-all"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-[#201f1d] flex items-center justify-center text-[#ff5b1f]">
                            <FileSpreadsheet className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-bold">Cetak Laporan Pembayaran</div>
                            <div className="text-xs text-[#b7b3ae]">Rekapitulasi cetak formal &amp; export PDF</div>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-[#ff5b1f]">Buka ↗</span>
                      </Link>
                    </div>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
