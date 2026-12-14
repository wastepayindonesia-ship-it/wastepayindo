"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { useState, useEffect, Suspense } from "react";
import { ROLE_LABELS } from "@/lib/rbac";
import { isCoreHostname } from "@/lib/tenant/url-helper";
import { resolveTenantByHost } from "@/lib/tenant/config";
import type { TenantConfig } from "@/lib/tenant/types";
import { getBrandConfig } from "@/lib/brand";
import { useUser } from "@/hooks/useUser";
import { useAdminShellContext } from "@/components/admin/AdminShellContext";
import { getGroupedAdminMenus, isNavHrefActive } from "@/lib/admin-navigation";
import { ChevronDown, LogOut, PanelLeftClose, PanelLeft, X } from "lucide-react";

function SidebarInner({
  className,
  isMobileDrawer = false,
  onClose,
}: {
  className?: string;
  isMobileDrawer?: boolean;
  onClose?: () => void;
} = {}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams ? searchParams.get("tab") : null;
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const shellContext = useAdminShellContext();
  const { user: fetchedUser } = useUser();
  const user = fetchedUser || shellContext?.initialUser || null;

  const isCollapsedEffective = isMobileDrawer ? false : collapsed;
  const defaultBrand = getBrandConfig();
  const [fallbackState, setFallbackState] = useState<{
    isCore: boolean;
    tenant: TenantConfig | null;
    brandName: string;
    brandTagline: string;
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
      brandName: core ? "WastePay" : validTenant?.branding.namaMitra || defaultBrand.name,
      brandTagline: core ? "Platform Pusat Depok" : validTenant?.branding.kota || validTenant?.branding.tagline || defaultBrand.city,
      brandLogo: core ? "/images/wastepay-indonesia-logo.svg" : validTenant?.branding.logoUrl || defaultBrand.logoUrl,
    });
  }, [shellContext, defaultBrand.city, defaultBrand.logoUrl, defaultBrand.name]);

  const isCore = shellContext ? shellContext.isCore : (fallbackState?.isCore ?? false);
  const activeTenant = shellContext ? shellContext.tenant : (fallbackState?.tenant ?? null);
  const brandName = shellContext ? shellContext.brandName : (fallbackState?.brandName ?? defaultBrand.name);
  const brandTagline = shellContext ? shellContext.brandTagline : (fallbackState?.brandTagline ?? defaultBrand.city);
  const brandLogo = shellContext ? shellContext.brandLogo : (fallbackState?.brandLogo ?? defaultBrand.logoUrl);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  function toggleGroup(groupKey: string) {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  }

  const groupedMenus = getGroupedAdminMenus({
    role: user?.role,
    isCore,
    tenant: activeTenant,
  });

  return (
    <aside
      className={cn(
        "bg-[#131211] dark:bg-[#0c0c0b] text-[#f3f2f1] flex flex-col transition-all duration-200 select-none font-sans",
        isMobileDrawer ? "w-full h-full" : isCollapsedEffective ? "w-[78px]" : "w-[248px]",
        className
      )}
    >
      {/* ── BRAND HEADER ── */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-[#363430]/70 shrink-0">
        {isCollapsedEffective ? (
          isCore ? (
            <div className="w-10 h-10 mx-auto flex items-center justify-center rounded-xl bg-emerald-700 text-white font-black text-sm shadow-sm">
              WP
            </div>
          ) : (
            <div className="w-10 h-10 mx-auto flex items-center justify-center rounded-xl bg-[#201f1d] border border-[#363430] p-1 text-xs font-bold text-[#f3f2f1]">
              {brandLogo ? (
                <img src={brandLogo} alt={brandName} className="w-full h-full object-contain rounded-lg" />
              ) : (
                brandName.charAt(0) || "W"
              )}
            </div>
          )
        ) : (
          <div className="flex items-center gap-2.5 min-w-0">
            {isCore ? (
              <div className="w-9 h-9 rounded-[10px] bg-emerald-700 text-white font-black text-xs flex items-center justify-center shrink-0">
                WP
              </div>
            ) : (
              <div className="w-9 h-9 rounded-[10px] bg-[#201f1d] border border-[#363430] flex items-center justify-center p-1 shrink-0 overflow-hidden text-xs font-bold text-[#f3f2f1]">
                {brandLogo ? (
                  <img src={brandLogo} alt={brandName} className="w-full h-full object-contain" />
                ) : (
                  brandName.charAt(0) || "W"
                )}
              </div>
            )}
            <div className="min-w-0 flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm tracking-tight text-[#f3f2f1] leading-none truncate max-w-[126px]">
                  {brandName}
                </span>
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0",
                    isCore
                      ? "bg-[#2a2825] text-emerald-400 border border-[#363430]"
                      : "bg-[#2a2825] text-[#6fd18d] border border-[#363430]"
                  )}
                >
                  {isCore ? "PUSAT" : "MITRA"}
                </span>
              </div>
              <span className="text-[11px] text-[#b7b3ae] font-normal truncate mt-0.5">
                {brandTagline}
              </span>
            </div>
          </div>
        )}

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup navigasi"
            className="text-[#b7b3ae] hover:text-[#f3f2f1] hover:bg-[#2a2825] rounded-lg p-1.5 transition-colors active:scale-95"
          >
            <X size={18} strokeWidth={2} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={isCollapsedEffective ? "Perluas menu" : "Ciutkan menu"}
            className="text-[#b7b3ae] hover:text-[#f3f2f1] hover:bg-[#2a2825] rounded-lg p-1.5 transition-colors"
          >
            {isCollapsedEffective ? (
              <PanelLeft size={16} strokeWidth={1.75} />
            ) : (
              <PanelLeftClose size={16} strokeWidth={1.75} />
            )}
          </button>
        )}
      </div>

      {/* ── CORE TENANT SWITCHER INDICATOR ── */}
      {isCore && !isCollapsedEffective && (
        <div className="px-4 py-2 bg-[#201f1d] border-b border-[#363430] flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[#3fb46a] shrink-0 animate-pulse" />
            <span className="text-[#b7b3ae] truncate">Tenant:</span>
            <span className="font-bold text-[#f3f2f1] truncate">
              {activeTenant?.namaMitra || defaultBrand.name}
            </span>
          </div>
          <Link
            href="/tenants"
            className="text-[11px] font-bold text-[#ff5b1f] hover:underline shrink-0"
          >
            Kelola
          </Link>
        </div>
      )}

      {/* ── USER PROFILE CHIP ── */}
      {user && !isCollapsedEffective && (
        <div className="px-3.5 pt-3.5 pb-1 shrink-0">
          <div className="px-3 py-2.5 rounded-xl bg-[#201f1d] border border-[#363430] flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-[#ff5b1f] text-[#1a0d06] font-bold flex items-center justify-center text-xs shrink-0">
              {user.nama.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#f3f2f1] truncate leading-tight">
                {user.nama}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3fb46a] shrink-0" />
                <span className="text-[11px] text-[#b7b3ae] capitalize truncate font-medium">
                  {ROLE_LABELS[user.role as keyof typeof ROLE_LABELS] || user.role}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── NAVIGATION LIST ── */}
      <nav className="flex-1 overflow-y-auto py-3 px-3 no-scrollbar space-y-4">
        {groupedMenus.map((group) => {
          const hasActiveChild = group.items.some((item) =>
            isNavHrefActive(pathname, item.href, currentTab)
          );
          const isGroupCollapsed = collapsedGroups[group.key] && !hasActiveChild;

          return (
            <div key={group.key} className="space-y-1">
              {!isCollapsedEffective && group.key !== "tahap_1" && group.key !== "core_overview" && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.key)}
                  aria-expanded={!isGroupCollapsed}
                  aria-controls={`menu-group-${group.key}`}
                  className="w-full flex items-center justify-between text-[11px] font-semibold tracking-[0.08em] text-[#b7b3ae]/80 hover:text-[#f3f2f1] px-3 py-1.5 uppercase rounded-md transition-colors min-h-[32px]"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    size={12}
                    strokeWidth={2}
                    className={cn(
                      "transition-transform duration-200 text-[#b7b3ae]/70",
                      isGroupCollapsed && "-rotate-90 text-[#b7b3ae]/50"
                    )}
                  />
                </button>
              )}

              {(!isGroupCollapsed || isCollapsedEffective) && (
                <div id={`menu-group-${group.key}`} className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = isNavHrefActive(pathname, item.href, currentTab);

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => {
                          if (isMobileDrawer && onClose) onClose();
                        }}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-3 px-3 h-[42px] text-[13.5px] rounded-xl transition-all duration-150 relative group",
                          isCollapsedEffective ? "justify-center px-0 h-11 w-11 mx-auto" : "",
                          isActive
                            ? "bg-[#2a2825] dark:bg-[#23221f] text-[#f3f2f1] font-semibold shadow-[inset_0_0_0_1px_#363430]"
                            : "text-[#b7b3ae] hover:text-[#f3f2f1] hover:bg-[#201f1d] font-medium"
                        )}
                        title={isCollapsedEffective ? item.label : undefined}
                      >
                        <Icon
                          size={19}
                          strokeWidth={isActive ? 2 : 1.65}
                          className={cn(
                            "shrink-0 transition-colors",
                            isActive ? "text-[#ff5b1f]" : "text-[#b7b3ae] group-hover:text-[#f3f2f1]"
                          )}
                        />

                        {!isCollapsedEffective && (
                          <span className="truncate tracking-normal">
                            {item.label}
                          </span>
                        )}
                        {isCollapsedEffective && isActive && (
                          <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#ff5b1f]" />
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* ── FOOTER / LOGOUT ── */}
      <div className="border-t border-[#363430]/70 p-3 shrink-0">
        <button
          type="button"
          onClick={async () => {
            if (isMobileDrawer && onClose) onClose();
            await handleLogout();
          }}
          aria-label="Keluar dari sistem"
          className={cn(
            "flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[#ff8f9c] hover:bg-[#2a2825] transition-colors w-full text-xs font-semibold active:scale-[0.98]",
            isCollapsedEffective && "justify-center px-0 h-10 w-10 mx-auto"
          )}
          title={isCollapsedEffective ? "Keluar Sistem" : undefined}
        >
          <LogOut size={16} strokeWidth={1.75} className="shrink-0" />
          {!isCollapsedEffective && <span>Keluar Sistem</span>}
        </button>
      </div>
    </aside>
  );
}

export default function Sidebar(props: {
  className?: string;
  isMobileDrawer?: boolean;
  onClose?: () => void;
} = {}) {
  return (
    <Suspense fallback={<aside className={cn("bg-[#131211] dark:bg-[#0c0c0b]", props.className)} />}>
      <SidebarInner {...props} />
    </Suspense>
  );
}
