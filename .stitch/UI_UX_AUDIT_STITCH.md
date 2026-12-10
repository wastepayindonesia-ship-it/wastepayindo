# UI/UX Audit Report (Stitch Skills Baseline) — `wastepayindo`

**Tanggal Audit:** 2026-12-09  
**Metode:** Stitch `extract-design-md` (source token & layout extraction) + Stitch `taste-design` (anti-slop & typography/color calibration) + Stitch `site-md` (information architecture & sitemap) + static checks (`tsc`, `eslint`, `vitest`, `check:classes`).

---

## 1. Ringkasan Eksekutif

Project `wastepayindo` memiliki arsitektur fitur yang sangat kaya (**44** halaman admin, **17** halaman publik, **11** layar mobile APK `/m/*`, **165** API route, **60** model Prisma), dengan fondasi teknis yang sehat (`typecheck` 0 error, `eslint` 0 error, `check:classes` 0 error, **498/498** unit test project lolos).

Namun secara **UI & UX**, kode saat ini mengalami **fragmentasi lintas 4 era desain** akibat beberapa kali restyling parsial yang menumpuk di `globals.css` (1.568 baris) dan belum menyentuh seluruh halaman secara merata.

---

## 2. Temuan Audit Terverifikasi (Dari Source Code)

### A. Konflik 4 Sistem Desain Sekaligus (`globals.css` & Halaman Admin)
1. **Sisa Neo-Brutalist yang Dipatch `!important`:** [globals.css](file:///data/data/com.termux/files/home/wastepayindo/src/app/globals.css#L342-L642) masih memuat ~300 baris CSS override `!important` untuk melembutkan `.border-2.border-black`, `.bg-yellow-300.border-2.border-black`, dan `.shadow-[4px_4px_0_0_#000]`.
2. **Perpecahan Admin Shell ("Split-Brain" 6 vs 36 Halaman):**
   - `AdminMobileResponsiveShell`, `Sidebar`, dan hanya **6 halaman admin** (`dashboard`, `jadwal`, `pelanggan`, `pengaturan`, `survei`, `tagihan`) memakai sistem **Embrix** (`--em-bg: #f2f0ed`, `--em-side: #131211`, aksen oranye neon `#ff5b1f`).
   - **36 halaman admin lainnya** (`absensi`, `rekonsiliasi`, `komplain`, `rute`, `tenants`, `zona`, `users`, `pickup-insidental`, `ai-command`, `CoreSaaSDashboard`, dll.) memakai **Slate/Zinc + Emerald (`#047857`)** atau gradien `sky-*`/`purple-*`.
   - Dampaknya: berpindah menu dari `/tagihan` ke `/rekonsiliasi` terasa seperti berpindah ke aplikasi yang berbeda.
3. **Benturan Aksen Mobile & Public:** `MobileLayout` (`/m/*`) memakai bottom nav `#131211` dengan tab aktif **oranye `#ff5b1f`**, sedangkan komponen kontennya memakai `emerald-700`, `sky-50`, dan `rose-800`; `PublicLayout` memakai `emerald-900` & `slate-50`.

### B. Pelanggaran Standar Tipografi & Anti-Slop (`taste-design`)
1. **Penggunaan `Inter` & Tipografi Global Kaku:** [layout.tsx](file:///data/data/com.termux/files/home/wastepayindo/src/app/layout.tsx#L10-L27) dan [tailwind.config.ts](file:///data/data/com.termux/files/home/wastepayindo/tailwind.config.ts#L57-L62) masih memakai `Inter` sebagai font utama `font-sans`, sementara Embrix memakai `Urbanist`.
2. **Polusi Emoji OS (>500 Kemunculan di UI):**
   - `pelanggan/page.tsx` (75 baris), `bayar/page.tsx` (52 baris — `🏦`, `💳`, `💜`, `🔵`, `🟢`, `🟠`, `🕌` untuk metode bayar!), `GojekDriverCockpit.tsx` (42), `m/angkut/page.tsx` (42), `PetaMap.tsx` (41), `dashboard/page.tsx` (`🚛`, `🛺`, `🛞`).
   - Emoji rendering berbeda antar Android/iOS/Desktop dan menurunkan kredibilitas aplikasi finansial & operasional.
3. **Drift Identitas Brand (3 Nama Berbeda):**
   - `PublicLayout` menampilkan `"Bersihin"` saat `isCore`, `page.tsx` metadata menampilkan `"WastePay"` / `"UPS HERU"`, `AdminMobileResponsiveShell` fallback menyebut `"O2W HERO"`, dan `RootLayout` menempelkan `data-brand="o2whero"`.

### C. Masalah UX, Ergonomi & Arsitektur Komponen
1. **Tab Bar Terlalu Padat di Mobile Driver (`/m/*`):** [MobileLayout](file:///data/data/com.termux/files/home/wastepayindo/src/app/m/layout.tsx#L74-L111) merender hingga **6 tab sejajar** (`Beranda`, `Angkut`, `Report`, `Aduan`, `Klaim`, `Absen`) dalam lebar 360px–430px dengan teks `10px`.
2. **Tabrakan Elemen Bawah di Public Mobile:** `FloatingWhatsApp` + `MobileBottomNav` di `(public)/layout.tsx` bersaing di area kanan bawah layar ponsel.
3. **File Monolitik Sulit Dirawat (>1.000–3.495 Baris/File):**
   - `pelanggan/page.tsx` (3.495 baris), `tagihan/page.tsx` (2.934), `rute/page.tsx` (2.235), `bayar/page.tsx` (1.941), `tenants/page.tsx` (1.903), `pengaturan/page.tsx` (1.894), `zona/page.tsx` (1.562), `m/angkut/page.tsx` (1.556), `O2WHeroCorePortal.tsx` (1.455), `page.tsx` (1.050).
4. **Primitif UI Belum Seragam (`src/components/ui/`):** Hanya ada 7 komponen dasar (`badge`, `button`, `card`, `data-table`, `dialog`, `input`, `skeleton`); tidak ada `components.json` dan belum ada komponen terpadu untuk `tabs`, `select`, `sheet`, `empty-state`, dan `page-header`.
5. **Temuan Tooling (`vitest.config.mjs`):** `npm test` keluar dengan `exit 1` karena 15 file test di `.agents/skills/stitch-*/` ikut terdeteksi Vitest (padahal 53 file / 498 test project lulus semua).

---

## 3. Rencana Redesign Menyeluruh (5 Fase Terstruktur)

| Fase | Fokus | Output Utama |
|---|---|---|
| **Fase 1** | **Design System & Tooling Foundation** | Satukan token di `globals.css` & `tailwind.config.ts` (`Outfit` + `Plus Jakarta Sans` + `JetBrains Mono`, palet **Warm Alabaster + Obsidian + Civic Pine `#0E6B50`**), hapus override neo-brutalist, perbaiki `vitest.config.mjs` (`exclude **/.agents/**`), lengkapi primitif `src/components/ui/`. |
| **Fase 2** | **Unified Shells & Auth** | Redesign `PublicNavbar` + `PublicFooter` + `MobileBottomNav` + `FloatingWhatsApp`, redesign `AdminMobileResponsiveShell` + `Sidebar`, redesign `MobileLayout` (4 tab + drawer), dan redesign `/login`. |
| **Fase 3** | **Public Citizen & Partner Flows** | Redesign `/` (Landing Tenant & Hub Mitra), `/bayar` (wizard 3 langkah bersih tanpa emoji), `/daftar`, `/pickup`, `/lacak`, `/pengaduan`, `/coverage`, `/tarif`, `/marketplace`. |
| **Fase 4** | **44 Admin Modules (Modular & Seragam)** | Pecah file monolitik (`pelanggan`, `tagihan`, `rute`, `tenants`, `pengaturan`, `zona`, `dashboard`) menjadi subkomponen bersih, seragamkan semua 44 halaman ke satu bahasa visual, hapus seluruh emoji. |
| **Fase 5** | **Field Driver APK (`/m/*`), Print & QA** | Redesign `/m` cockpit, `/m/angkut`, `/m/survei`, `/m/klaim`, `/m/absen`, `/m/report`, `/m/pengaduan`; audit kontras & responsivitas 360px/1280px; verifikasi penuh `typecheck`, `lint`, `check:classes`, `vitest`. |
