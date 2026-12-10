# SITE.md — WastePay Comprehensive UI/UX Redesign Constitution

## 1. Core Identity
- **Project Name:** WastePay (`wastepayindo`)
- **Stitch Project ID:** `9710240558595817642` (`https://stitch.withgoogle.com/projects/9710240558595817642`)
- **Mission:** Unified Indonesian waste-management, digital QRIS billing, GPS fleet logistics, and multi-tenant Depok partner SaaS platform serving citizens, TPS3R/Mitra operators, field drivers, and platform superadmins.
- **Target Audience:**
  1. **Warga / Pelanggan (Public):** Pay monthly bills (`/bayar`), register new service (`/daftar`), track trucks (`/lacak`), request incidental pickup (`/pickup`), submit complaints (`/pengaduan`).
  2. **Mitra Admin & Kasir (Backoffice):** Manage 44 operational modules across customers, billing, cash reconciliation, fleet routes, claims, and analytics.
  3. **Petugas Lapangan (Mobile APK `/m/*`):** Execute daily pickups, GPS attendance, field surveys, expense claims, and offline-first sync.
  4. **Superadmin Pusat (`isCore`):** Manage Depok kecamatan quotas (1–5 partners), commission ledgers (5% / 10%), and tenant onboarding.
- **Voice:** Clear, civic-trustworthy, operational Indonesian — concise, action-oriented, zero jargon or AI clichés.

## 2. Visual Language
- **Primary Aesthetic:** Architectural Civic Operations
- **Secondary Aesthetic:** Warm Alabaster & Obsidian Contrast
- **Tertiary Aesthetic:** High-Legibility Outdoor Mobility (Mobile APK)
- **Single Source of Truth:** `.stitch/DESIGN.md`

## 3. Architecture & File Structure
- **Design Tokens:** `src/app/globals.css` (consolidated single token layer) + `tailwind.config.ts` (`Outfit`, `Plus Jakarta Sans`, `JetBrains Mono`)
- **Shared Primitives (`src/components/ui/`):** Standardized shadcn-compatible primitives (`button`, `card`, `badge`, `input`, `select`, `tabs`, `dialog`, `sheet`, `data-table`, `skeleton`, `empty-state`)
- **Shells:**
  - Public Shell: `src/app/(public)/layout.tsx` + `PublicNavbar` + `PublicFooter` + `MobileBottomNav` + `FloatingWhatsApp`
  - Auth Shell: `src/app/login/page.tsx`
  - Admin Shell: `src/components/AdminShell.tsx` + `AdminMobileResponsiveShell.tsx` + `Sidebar.tsx` + `ModuleHeader`
  - Mobile Driver Shell: `src/app/m/layout.tsx`
- **Navigation Strategy:** Unified Civic Pine (`#0E6B50`) active states, zero emoji navigation/badges, 4-tab mobile bottom bars on both Public and Driver APK.

## 4. Live Sitemap (Current vs Redesign Target)
- [ ] `/` — Unified Landing Portal (Tenant Citizen Portal & WastePay Core Partner Hub)
- [ ] `/login` — Unified Tenant-Aware Authentication Screen
- [ ] `/bayar` — Streamlined 3-Step Citizen Bill Lookup, QRIS/VA & Proof Upload
- [ ] `/daftar`, `/pickup`, `/lacak`, `/pengaduan`, `/tarif`, `/coverage`, `/marketplace`, `/artikel`, `/mitra`, `/unduh` — Public Citizen Flows
- [ ] `/dashboard` — Unified Operational & Core SaaS Command Center
- [ ] `/tagihan`, `/rekonsiliasi`, `/klaim`, `/revenue`, `/saas-billing`, `/subscriptions` — Finance & Billing Modules
- [ ] `/pelanggan`, `/registrasi`, `/survei`, `/komplain`, `/pickup-insidental`, `/data-kontrol` — Customer & Service Modules
- [ ] `/peta`, `/rute`, `/jadwal`, `/pengangkutan`, `/kendaraan`, `/petugas`, `/absensi`, `/zona`, `/tpa`, `/transit` — Fleet & Field Operations
- [ ] `/tenants`, `/platform-settings`, `/pengaturan`, `/users`, `/audit-log`, `/notifikasi`, `/chat`, `/ai-command` — Governance & Comms
- [ ] `/m`, `/m/angkut`, `/m/survei`, `/m/absen`, `/m/klaim`, `/m/report`, `/m/pengaduan`, `/m/lapor`, `/m/pickup`, `/m/chat`, `/m/notifikasi` — Field Driver Mobile APK
- [ ] `/invoice-tagihan`, `/kwitansi`, `/surat-jalan`, `/bayar-tagihan`, `/*-cetak` — Print-Isolated Documents

## 5. Phased Redesign Backlog

### High Priority (Phase 1 & 2 — Foundation + Core Entry)
1. **Design Token & CSS Cleanup:** Refactor `src/app/globals.css` (remove 300+ lines of neo-brutalist `!important` overrides, unify `--em-*` / `--wp-*` / `--primary` into one token system, eliminate `#ff5b1f` vs `#047857` split, switch fonts in `layout.tsx` & `tailwind.config.ts` from `Inter` to `Outfit` + `Plus Jakarta Sans` + `JetBrains Mono`).
2. **UI Primitives & Icon Hygiene:** Expand `src/components/ui/` with consistent shadcn-style primitives (`tabs`, `select`, `sheet`, `empty-state`, `page-header`) and remove raw OS emojis from shared components (`PelangganHealthMatrixPills`, `PanduanCaraBayarQris`, `GojekDriverCockpit`, `PetaMap`, `FormDaftar`).
3. **Shell Unification:**
   - Redesign `PublicNavbar`, `PublicFooter`, `MobileBottomNav`, and reposition `FloatingWhatsApp` so nothing overlaps on 360px mobile.
   - Redesign `AdminMobileResponsiveShell` + `Sidebar` on Civic Pine (`#0E6B50`) + Obsidian (`#141413`) + Warm Alabaster (`#F7F7F5`).
   - Redesign `MobileLayout` (`/m/*`) bottom nav from cramped 6 tabs to clean 4 primary tabs + overflow sheet.
   - Redesign `/login` to match the unified aesthetic and brand identity.

### Medium Priority (Phase 3 & 4 — High-Traffic Public & Admin Workflows)
4. **Public Core Flows:** Redesign `/` (`src/app/page.tsx` & `O2WHeroCorePortal.tsx`), `/bayar` (step-based lookup -> channel -> receipt without emojis), `/daftar`, `/pickup`, `/pengaduan`, `/lacak`, `/coverage`, `/tarif`, `/marketplace`.
5. **Admin Core Operations:** Unify all 44 admin pages onto the single design system (especially migrating the 36 non-Embrix pages so `/dashboard`, `/tagihan`, `/pelanggan`, `/rekonsiliasi`, `/tenants`, `/rute`, `/komplain`, `/pengaturan`, etc. feel like one seamless product) and decompose monolithic 1,500–3,495-line files into modular subcomponents.

### Low Priority (Phase 5 — Mobile APK Polish, Print & Verification)
6. **Mobile Driver APK (`/m/*`):** Redesign `/m` home cockpit, `/m/angkut`, `/m/survei`, `/m/klaim`, `/m/absen`, `/m/report`, `/m/pengaduan` for one-handed outdoor sunlight legibility and zero emojis.
7. **Print Documents & QA:** Standardize print-isolated receipts/invoices, fix `vitest.config.mjs` to exclude `**/.agents/**`, run full `typecheck`, `lint`, `check:classes`, `vitest`, and browser layout verification.
