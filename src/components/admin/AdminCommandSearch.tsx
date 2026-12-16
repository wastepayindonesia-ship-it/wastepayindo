"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { getBrandConfig } from "@/lib/brand";
import {
  Search,
  QrCode,
  FileSpreadsheet,
  Tv,
  Sun,
  Moon,
  ArrowRight,
  Command,
  ClipboardCheck,
  Calendar,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { resolveTenantByHost } from "@/lib/tenant/config";
import type { TenantConfig } from "@/lib/tenant/types";
import { useUser } from "@/hooks/useUser";
import { useAdminShellContext } from "@/components/admin/AdminShellContext";
import {
  getAllowedNavKeys,
  getGroupedAdminMenus,
  type NavIconComponent,
} from "@/lib/admin-navigation";

type CommandItem = {
  id: string;
  title: string;
  desc?: string;
  category: string;
  keywords: string[];
  icon: NavIconComponent;
  href?: string;
  action?: () => void;
  badge?: string;
};

export default function AdminCommandSearch() {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const shellContext = useAdminShellContext();
  const [fallbackTenant, setFallbackTenant] = useState<{ isCore: boolean; tenant: TenantConfig | null } | null>(null);
  const { user: fetchedUser } = useUser();
  const user = fetchedUser || shellContext?.initialUser || null;
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    if (shellContext || typeof window === "undefined") return;
    const res = resolveTenantByHost(window.location.hostname);
    setFallbackTenant({
      isCore: res.isCore,
      tenant: res.isValid ? res.tenant : null,
    });
  }, [shellContext]);

  const isCore = shellContext ? shellContext.isCore : (fallbackTenant?.isCore ?? false);
  const activeTenant = shellContext ? shellContext.tenant : (fallbackTenant?.tenant ?? null);

  useEffect(() => {
    if (open) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [open]);

  const commandItems: CommandItem[] = useMemo(() => {
    const allowedSet = new Set(
      getAllowedNavKeys({ role: user?.role, isCore, tenant: activeTenant })
    );
    const groups = getGroupedAdminMenus({
      role: user?.role,
      isCore,
      tenant: activeTenant,
    });

    const navItems: CommandItem[] = groups.flatMap((group) =>
      group.items.map((item) => ({
        id: `nav-${item.key}`,
        title: item.label,
        desc: item.desc,
        category: group.label,
        keywords: item.keywords,
        icon: item.icon,
        href: item.href,
        badge: item.badge,
      }))
    );

    const quickActions: CommandItem[] = [];
    if (!isCore && allowedSet.has("pelanggan")) {
      quickActions.push(
        {
          id: "act-survei",
          title: "Verifikasi Survei Calon Warga",
          desc: "Tab approval pendaftaran calon warga di Pusat Pelanggan",
          category: "Aksi Cepat",
          keywords: ["survei", "calon", "approval", "verifikasi"],
          icon: ClipboardCheck,
          href: "/pelanggan?status=calon",
          badge: "Tahap 2",
        },
        {
          id: "act-sticker",
          title: "Cetak Stiker Barcode QR Warga",
          desc: "Tab stiker QR code di Pusat Pelanggan",
          category: "Aksi Cepat",
          keywords: ["stiker", "sticker", "barcode", "qr", "cetak"],
          icon: QrCode,
          href: "/pelanggan?tab=sticker",
          badge: "QR",
        }
      );
    }
    if (!isCore && allowedSet.has("rute")) {
      quickActions.push({
        id: "act-jadwal",
        title: "Jadwal Armada Pengangkutan",
        desc: "Tab jadwal penjemputan rutin pelanggan",
        category: "Aksi Cepat",
        keywords: ["jadwal", "armada", "rute", "hari"],
        icon: Calendar,
        href: "/rute?tab=jadwal",
        badge: "Tahap 3",
      });
    }
    if (!isCore && allowedSet.has("laporan")) {
      quickActions.push({
        id: "act-cetak-laporan",
        title: "Cetak Laporan Pembayaran",
        desc: "Buka halaman siap cetak PDF / print rekapitulasi",
        category: "Aksi Cepat",
        keywords: ["cetak", "print", "pdf", "laporan", "rekapitulasi"],
        icon: FileSpreadsheet,
        href: "/laporan-pembayaran-cetak",
        badge: "PDF",
      });
    }
    if (!isCore && allowedSet.has("peta")) {
      quickActions.push({
        id: "act-peta-tv",
        title: "Mode Monitor TV Kiosk",
        desc: "Buka layar monitor peta armada fullscreen",
        category: "Aksi Cepat",
        keywords: ["tv", "kiosk", "monitor", "layar", "display"],
        icon: Tv,
        href: "/peta/tv",
        badge: "Display",
      });
    }

    const systemActions: CommandItem[] = [
      {
        id: "theme-toggle",
        title: resolvedTheme === "dark" ? "Ganti ke Mode Terang (Light)" : "Ganti ke Mode Gelap (Dark)",
        desc: "Beralih palet tema tampilan antarmuka",
        category: "Sistem",
        keywords: ["theme", "tema", "dark", "light", "gelap", "terang", "mode"],
        icon: resolvedTheme === "dark" ? Sun : Moon,
        action: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
        badge: resolvedTheme === "dark" ? "Light" : "Dark",
      },
    ];

    return [...navItems, ...quickActions, ...systemActions];
  }, [user?.role, isCore, activeTenant, resolvedTheme, setTheme]);

  const filteredItems = useMemo(() => {
    if (!query.trim()) return commandItems;
    const q = query.toLowerCase().trim();
    return commandItems.filter((item) => {
      const matchTitle = item.title.toLowerCase().includes(q);
      const matchDesc = item.desc?.toLowerCase().includes(q);
      const matchKeywords = item.keywords.some((k) => k.toLowerCase().includes(q));
      const matchCategory = item.category.toLowerCase().includes(q);
      return matchTitle || matchDesc || matchKeywords || matchCategory;
    });
  }, [commandItems, query]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
      if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => {
        inputRef.current?.focus();
        setSelectedIndex(0);
      }, 50);
    } else {
      setQuery("");
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (listRef.current) {
      const activeEl = listRef.current.querySelector<HTMLElement>(`[data-index="${selectedIndex}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }, [selectedIndex]);

  const handleSelect = (item: CommandItem) => {
    setOpen(false);
    if (item.action) {
      item.action();
    } else if (item.href) {
      router.push(item.href);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1 < filteredItems.length ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 >= 0 ? prev - 1 : filteredItems.length - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const current = filteredItems[selectedIndex];
      if (current) handleSelect(current);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Cari menu atau tekan Ctrl+K"
        className="flex items-center gap-2.5 h-9 w-9 md:w-64 px-0 md:px-3.5 rounded-full border border-[var(--em-line-2)] bg-[var(--em-card-2)] hover:bg-[var(--em-well)] text-[var(--em-muted)] hover:text-[var(--em-ink)] transition-colors text-xs font-medium justify-center md:justify-between select-none shrink-0"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline truncate">Cari menu &amp; aksi...</span>
        </span>
        <kbd className="hidden md:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border border-[var(--em-line-2)] bg-[var(--em-card)] text-[10px] font-semibold text-[var(--em-muted)] font-mono">
          <Command className="w-2.5 h-2.5" />K
        </kbd>
      </button>

      {mounted && open && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pencarian Cepat Menu dan Aksi"
          className="fixed inset-0 z-[9999] flex items-start justify-center pt-[10vh] px-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-[var(--em-card)] rounded-2xl shadow-2xl border border-[var(--em-line-2)] overflow-hidden text-[var(--em-ink)] flex flex-col max-h-[75vh] animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--em-line)] bg-[var(--em-well)]">
              <Search className="w-5 h-5 text-[var(--em-muted)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Cari menu tahap operasional, aksi, atau halaman..."
                className="w-full bg-transparent text-sm font-medium text-[var(--em-ink)] placeholder:text-[var(--em-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup pencarian cepat"
                className="cursor-pointer text-xs font-semibold text-[var(--em-muted)] hover:text-[var(--em-ink)] px-2 py-0.5 rounded-md border border-[var(--em-line-2)] bg-[var(--em-card)] font-mono"
              >
                ESC
              </button>
            </div>

            <div
              ref={listRef}
              className="overflow-y-auto flex-1 p-2 space-y-1"
            >
              {filteredItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--em-muted)]">
                  <p className="font-semibold text-sm text-[var(--em-ink)]">
                    Tidak ditemukan hasil
                  </p>
                  <p className="mt-1">
                    Coba kata kunci lain seperti &quot;tagihan&quot;, &quot;warga&quot;, atau &quot;rute&quot;.
                  </p>
                </div>
              ) : (
                filteredItems.map((item, index) => {
                  const Icon = item.icon;
                  const isSelected = index === selectedIndex;

                  return (
                    <button
                      type="button"
                      key={item.id}
                      data-index={index}
                      onClick={() => handleSelect(item)}
                      onMouseEnter={() => setSelectedIndex(index)}
                      className={`w-full text-left flex items-center justify-between px-3 py-2.5 rounded-xl cursor-pointer transition-colors border ${
                        isSelected
                          ? "bg-[var(--em-accent-soft)] text-[var(--em-ink)] border-[var(--em-accent-text)]/30"
                          : "hover:bg-[var(--em-well)] text-[var(--em-ink-2)] border-transparent"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isSelected
                              ? "bg-[#ff5b1f] text-[#1a0d06]"
                              : "bg-[var(--em-card-2)] text-[var(--em-muted)] border border-[var(--em-line)]"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold truncate text-[var(--em-ink)]">
                              {item.title}
                            </span>
                            {item.badge && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[var(--em-card-2)] border border-[var(--em-line)] text-[var(--em-muted)]">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          {item.desc && (
                            <p className="text-xs text-[var(--em-muted)] truncate">
                              {item.desc}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 ml-3">
                        <span className="text-[11px] font-medium text-[var(--em-muted)]">
                          {item.category}
                        </span>
                        {isSelected && (
                          <ArrowRight className="w-3.5 h-3.5 text-[var(--em-accent-text)]" />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2.5 bg-[var(--em-well)] border-t border-[var(--em-line)] flex items-center justify-between text-xs text-[var(--em-muted)]">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-[var(--em-card)] border border-[var(--em-line)] font-mono text-[11px]">
                    ↑↓
                  </kbd>{" "}
                  Pilih
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-[var(--em-card)] border border-[var(--em-line)] font-mono text-[11px]">
                    ↵
                  </kbd>{" "}
                  Buka
                </span>
              </div>
              <span className="text-xs">
                {activeTenant?.branding?.namaMitra || (isCore ? "Bersihin" : getBrandConfig().name)}
              </span>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
