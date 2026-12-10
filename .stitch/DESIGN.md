---
name: WastePay Unified Civic & Operational Platform
colors:
  surface: '#F7F7F5'
  surface-dim: '#EAE8E3'
  surface-bright: '#FFFFFF'
  surface-container-lowest: '#FFFFFF'
  surface-container-low: '#F3F2EE'
  surface-container: '#ECEAE4'
  surface-container-high: '#E4E1DA'
  surface-container-highest: '#DAD6CD'
  on-surface: '#18181B'
  on-surface-variant: '#52525B'
  inverse-surface: '#141413'
  inverse-on-surface: '#F4F4F0'
  outline: '#71717A'
  outline-variant: '#D4D4D8'
  surface-tint: '#0E6B50'
  primary: '#0E6B50'
  on-primary: '#FFFFFF'
  primary-container: '#D9EFE7'
  on-primary-container: '#0A4B38'
  inverse-primary: '#6EE7B7'
  secondary: '#27272A'
  on-secondary: '#FFFFFF'
  secondary-container: '#E4E4E7'
  on-secondary-container: '#27272A'
  tertiary: '#0F3D3E'
  on-tertiary: '#FFFFFF'
  tertiary-container: '#D4ECE9'
  on-tertiary-container: '#0C3132'
  error: '#BE123C'
  on-error: '#FFFFFF'
  error-container: '#FFE4E6'
  on-error-container: '#881337'
  background: '#F7F7F5'
  on-background: '#18181B'
  surface-variant: '#ECEAE4'
typography:
  display-lg:
    fontFamily: Outfit
    fontSize: 44px
    fontWeight: '700'
    lineHeight: 50px
    letterSpacing: -0.025em
  headline-md:
    fontFamily: Outfit
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.02em
  body-base:
    fontFamily: Plus Jakarta Sans
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: '-0.006em'
  body-bold:
    fontFamily: Plus Jakarta Sans
    fontSize: 15px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: '-0.006em'
  label-caps:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 16px
    letterSpacing: 0.06em
  stat-lg:
    fontFamily: JetBrains Mono
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 34px
    letterSpacing: -0.02em
rounded:
  sm: 0.375rem
  DEFAULT: 0.625rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  gutter: 16px
  margin-mobile: 16px
  margin-desktop: 32px
---

# Design System: WastePay Unified Civic & Operational Platform

## 1. Visual Theme & Atmosphere

WastePay operates at the intersection of municipal civic trust, real-time fleet logistics, and multi-tenant financial reconciliation. The redesigned aesthetic replaces four conflicting legacy styles (neo-brutalist black borders, generic cool-slate emerald, bright safety-orange Embrix tiles, and multi-brand drift) with a **calm, architectural civic-operations studio** feel: warm alabaster paper surfaces paired with grounded obsidian navigation chrome and a single disciplined **Civic Pine** (`#0E6B50`) accent.

Density is calibrated per surface on a single shared token backbone: **airy asymmetric clarity (Density 5/10)** on Public Citizen & Partner landing pages, **balanced operational cockpit (Density 7/10)** across the Backoffice Admin stage with tabular monospace figures, and **outdoor high-contrast glove/sunlight ergonomics (48px+ targets)** on the Field Driver APK (`/m/*`).

---

## 2. Color Palette & Roles

### Primary Foundation
- **Warm Alabaster Canvas** (`#F7F7F5`) — Primary light-mode viewport background across Public, Auth, and Admin stages; softer than clinical `#F8FAFC` and avoids pure `#FFFFFF` glare.
- **Crisp Paper Surface** (`#FFFFFF`) — Elevated cards, invoice drawers, modal dialogs, and form surfaces.
- **Stone Container** (`#ECEAE4`) — Recessed wells, table headers, subtle grouped containers, and secondary chips.
- **Obsidian Charcoal** (`#141413`) — Persistent Admin sidebar rail, dark-mode canvas base, and driver cockpit header; replaces pure `#000000` everywhere.
- **Obsidian Card** (`#1E1E1C`) — Dark-mode elevated panels and driver dark sheets.

### Accent & Interactive (Single Accent Discipline, Saturation < 80%)
- **Civic Pine** (`#0E6B50`) — Singular primary brand accent (77% saturation, 6.5:1 contrast with white). Used exclusively for primary CTAs, active tabs, focus rings, and active route markers.
- **Deep Pine Hover** (`#0A533E`) — Hover/pressed state for primary buttons and interactive links.
- **Soft Pine Wash** (`#D9EFE7`) — Subtle container tint for active badges, verified states, and selected filters.
- **Forest Slate** (`#0F3D3E`) — Deep civic dark band surface for storytelling sections on public portals.

### Typography & Text Hierarchy
- **Charcoal Ink** (`#18181B`) — Primary headings, table cell titles, KPI values (Zinc-950 depth, never `#000000`).
- **Muted Slate-Zinc** (`#52525B`) — Secondary body copy, form helper descriptions, metadata labels.
- **Subtle Pewter** (`#71717A`) — Placeholders, timestamps, tertiary table subtitles.
- **Hairline Stone** (`rgba(24, 24, 27, 0.10)`) — Structural 1px borders and table dividers.

### Functional States (Status Indicators Only)
- **Verified Leaf** (`#1E7E48` / soft `#E6F4EC`) — Paid invoices, completed pickups, online GPS fleet.
- **Warm Ochre** (`#B45309` / soft `#FEF3C7`) — Pending manual verification, awaiting claims, delayed schedules.
- **Crimson Alert** (`#BE123C` / soft `#FFE4E6`) — Overdue bills, missed pickups, failed WhatsApp dispatches, destructive actions.
- **Civic Steel Blue** (`#1D5B9B` / soft `#E6F0FA`) — Informational notices, unread driver chat, scheduled route status.

---

## 3. Typography Rules

### Hierarchy & Font Stack
- **Display & Section Headlines (`Outfit`):** Tight tracking (`-0.025em`), controlled weights (`600`–`700`), confident hierarchy via weight and spacing rather than oversized banners. Headlines scale smoothly with `clamp()`.
- **UI & Body Copy (`Plus Jakarta Sans`):** Clean humanist-geometric balance tailored for Indonesian copy, labels, and multi-line forms. Relaxed `1.55` line-height, maximum `65ch` measure on narrative blocks. Banned: `Inter`, generic system defaults, and decorative serifs.
- **Data, Currency & Telemetry (`JetBrains Mono`):** Mandatory `tabular-nums` on all Rupiah amounts, invoice IDs, NIK/customer codes, timestamps, and GPS telemetry.

### Spacing Principles
- 4px base grid (`4, 8, 12, 16, 24, 32, 48, 64px`).
- Form labels sit cleanly above inputs (`gap-1.5`), never floating inside fields.
- Table numeric columns right-align with `tabular-nums` for instant vertical scanning.

---

## 4. Component Stylings

### Buttons
- **Primary:** Solid **Civic Pine** (`#0E6B50`) fill, `#FFFFFF` text, `10px` radius, no neon outer glow, subtle tactile `active:scale-[0.985]` push feedback. Minimum `44px` height on touch viewports (`40px` compact desktop).
- **Secondary / Outline:** `#ECEAE4` or `#FFFFFF` fill with `1px` Hairline Stone border and `#18181B` ink.
- **Destructive:** Solid `#BE123C` for confirmation modals; soft `#FFE4E6` ghost/outline in table row actions.
- **Banned:** Dual orange/emerald button clashes, brutalist black offset shadows (`shadow-[4px_4px_0_0_#000]`).

### Cards & Containers
- **Rounded Architectural Frames:** `16px` (`rounded-2xl`) on page cards, `14px` on dense admin widgets, `24px` (`rounded-3xl`) on hero/drawer sheets.
- **Elevation:** 1px Hairline Stone border (`rgba(24,24,27,0.09)`) + subtle top inner highlight + soft ambient shadow (`0 10px 26px -18px rgba(24,24,27,0.18)`). On dense tables/lists, prefer `border-t` dividers over nested card boxes.

### Navigation
- **Public Header:** Single-row sticky bar (`64px`), crisp wordmark + 3–4 top-level routes + single high-contrast CTA (`Cek & Bayar Tagihan`). Mobile uses clean bottom bar (`max 4` items) with `FloatingWhatsApp` docked *above* the bottom nav (`bottom-[76px] md:bottom-6`) so controls never collide.
- **Admin Shell:** Persistent Obsidian Charcoal (`#141413`) collapsible rail (`248px` / `78px`) framing a single rounded **Warm Alabaster** stage (`22px` radius). Every admin module renders a consistent `ModuleHeader` (breadcrumb stage, `Outfit` title, subtitle, primary action slot).
- **Mobile Driver (`/m/*`):** Outdoor high-contrast cockpit with **4 primary bottom tabs** (`Beranda`, `Angkut`, `Klaim`, `Lainnya` drawer for Report/Aduan/Absen/Chat) so 360px screens never cram 6 tiny tabs.

### Inputs, Loaders & Empty States
- **Inputs:** `16px` minimum font-size on mobile viewports (prevents iOS auto-zoom), `44px` min-height, `10px` radius, `2px` Civic Pine focus ring.
- **Loaders:** Dimension-matched `<Skeleton />` blocks instead of bare circular spinners on page transitions.
- **Empty & Error States:** Composed inline states with Lucide vector icons, clear Indonesian explanation, and one direct recovery CTA. Never raw emojis.

---

## 5. Layout Principles

- **Max-Width Containment:** `1200px` (`max-w-6xl`) on Public pages; `1560px` fluid workspace on Admin stage; `430px` centered device frame on desktop preview of `/m/*`.
- **Asymmetric Hero & Editorial Sections:** Split-screen 7/5 hero (action-first citizen lookup/status card paired with headline), 2-column zig-zag or bento feature grids instead of generic 3 equal cards.
- **Mobile-First Collapse:** Zero horizontal scroll at `360px`; multi-column KPI grids collapse cleanly to `1` or `2` columns; wide admin tables transform into structured key-value cards below `768px`.
- **Full-Height Safety:** Use `min-h-dvh` / `h-dvh` instead of `h-screen`.

---

## 6. Motion & Interaction

- **Physics:** Crisp cubic-bezier (`cubic-bezier(0.16, 1, 0.3, 1)`) or Framer Motion spring (`stiffness: 110, damping: 22`) for drawers, modals, and list transitions.
- **Hardware-Accelerated Only:** Animate strictly `transform` and `opacity`.
- **Accessibility:** Full `prefers-reduced-motion: reduce` support (`0.01ms` fallback).

---

## 7. Anti-Patterns (Banned)

- **Zero Raw OS Emojis in Production UI:** Replace all 500+ raw emojis (`🚛`, `🛺`, `💳`, `🏦`, `💜`, `🔵`, `🟢`, `🟠`, `🕌`) with crisp `lucide-react` icons or clean SVG bank/wallet badges.
- **No `Inter` Font:** Completely replace `Inter` with `Plus Jakarta Sans` + `Outfit` + `JetBrains Mono`.
- **No Pure Black (`#000000`) or Legacy Neo-Brutalist Overrides:** Remove all `border-black` / `shadow-[4px_4px_0_0_#000]` CSS patches from `globals.css`.
- **No Dual Accent War (`#ff5b1f` orange vs `#047857` emerald):** Consolidate Admin, Mobile, and Public onto **Civic Pine (`#0E6B50`)** + tenant custom `--brand-primary` override.
- **No Brand Identity Drift:** Unify copy and metadata consistently under tenant-aware WastePay / Mitra branding (eliminate stray `"O2W HERO"` / `"Bersihin"` / `"UPS HERU"` hardcodes).
- **No AI Clichés or Fake Metrics:** Never fabricate uptime percentages or fake statistics; always bind to real Prisma metrics or explicit empty labels.
