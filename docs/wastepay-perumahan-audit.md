# Audit WastePay Perumahan

**Tanggal:** 2026-12-10
**Repository:** `wastepayindonesia-ship-it/wastepayindo`
**Branch:** `main`
**HEAD saat audit:** `72349d2`
**Lingkup:** modul Perumahan sebagai jenis layanan di dalam platform WastePay yang sudah ada (bukan aplikasi/repo/brand baru).

---

## 1. Baseline tooling

| Perintah | Hasil |
|---|---|
| `node ./node_modules/typescript/bin/tsc --noEmit` (dengan `NODE_OPTIONS=--max-old-space-size=2048`) | exit 0, tanpa error |
| `npx eslint src --ext .ts,.tsx` | exit 0, tanpa error |
| `npm test` (`vitest run`) | 55 file, 506 test lulus |
| Node | v26.14.0 (Termux/aarch64) |
| `next build` | belum dijalankan di mesin Termux (risiko OOM); baseline build mengacu pada deployment Vercel `dpl_3JzdxjN1YbHVikpB` (READY, commit `72349d2`) |

Working tree saat audit bersih kecuali dua file prompt untracked (`WASTEPAY_MASTER_REFACTOR_PROMPT.md`, `WASTEPAY_PERUMAHAN_CLI_PROMPT.md`).

## 2. Arsitektur aktual (fakta kode)

- **Framework:** Next.js App Router + Prisma + PostgreSQL (Supabase). Runtime produksi: Vercel (project `wastepayindo`, auto-deploy `main`).
- **Ukuran:** 165 `route.ts` di `src/app/api`, 94 halaman (`page.tsx`), terdiri dari 44 halaman admin `(admin)`, 17 halaman publik `(public)`, 11 layar mobile `src/app/m`, plus halaman cetak/invoice.
- **Model Prisma:** 60 model.
- **Auth:** `src/lib/auth.ts` (`getSession`, JWT cookie). Role: `superadmin` 100, `admin` 50, `kasir` 20, `petugas` 10 (`src/lib/rbac.ts:3`).
- **Tenant context:** `src/lib/tenant/context-service.ts:139` `requireTenantContext(request, minRole)` — resolusi host, status tenant, sesi, membership, level role. Dipakai 44 route.
- **Isolasi query:** `src/lib/tenant/isolation.ts` — `buildTenantFilter`, `withTenantWhere`, `assertTenantOwnership`, `assertStrictTenantOwnership` (baris `tenantId` NULL ditolak, kecuali pilot).
- **Middleware:** `src/proxy.ts` — `API_ROLE_MAP` fail-closed (default deny untuk route tak terdaftar).
- **Konsentrasi handler lama:** `src/lib/server/wastepay-api-route-handlers.ts` (absensi, pengaturan, peta, fill, export, dll).

Model yang sudah membawa `tenantId` (34 model): `Pelanggan`, `Tagihan`, `Pembayaran`, `Pengangkutan`, `Komplain`, `Rute`, `Jadwal`, `Zona`, `Wilayah`, `Petugas`, `Kendaraan`, `Absensi`, `KlaimPetugas`, `Notifikasi`, `Pengaturan`, `Pengumuman`, `Pengeluaran`, `KategoriTarif`, `Paket`, `LiburSementara`, `Tpa`, `AuditLog`, `Rekonsiliasi`, `DuitkuTransaction`, `ChatPesan`, `Artikel`, `Produk`, `KategoriPickup`, `PesananPickup`, `TenantMembership`, `TenantDomain`, `TenantWhatsAppConfig`, `TenantPaymentConfig`, `TenantKecamatanAllocation`, dan lain-lain.

Model **tanpa** `tenantId`: `Kelurahan`, `KecamatanQuota`, `SellerProfile`, `Category`, `Product`, `ProductImage`, `Cart`, `CartItem`, `Order`, `SellerOrder`, `OrderItem`, `Payment`, `Shipment` (marketplace = domain terpisah, bukan perumahan).

## 3. Peta konsep Perumahan → kode aktual

| Konsep target | Model/kode existing | Status |
|---|---|---|
| Tenant/Partner | `Tenant`, `TenantDomain`, `TenantMembership` | ada |
| Perumahan (Estate) | tidak ada | **gap** |
| Area/Blok/RT | `Wilayah` (`nama` mis. "Blok A", `rt`, `rw`, `zonaId`) | ada, tanpa parent estate |
| Unit/Rumah | `Pelanggan` (`alamat`, `rtRw`, `kodePelanggan`, `latitude/longitude`, `fotoRumah`) | **tercampur dengan penghuni** |
| Penghuni/Penanggung jawab | `Pelanggan` (`nama`, `noTelepon`, `penanggungjawab`) | **tercampur dengan rumah; tanpa riwayat okupansi** |
| Membership + scope | `TenantMembership` (`userId`, `tenantId`, `role`) | ada, **tanpa scope estate/area** |
| Tarif/langganan | `KategoriTarif`, `Paket`, `Pelanggan.customTarif` | ada |
| Invoice | `Tagihan` (`@@unique([pelangganId, bulan, tahun])`, `status`, `jumlah` Float) | ada, idempotensi sudah di level pelanggan+periode |
| Payment/Allocation | `Pembayaran`, `DuitkuTransaction`, `Rekonsiliasi` | ada; tanpa status `partially_paid` |
| Vehicle/Route/Shift | `Kendaraan`, `Rute`, `Jadwal`, `TitikTransit`, `Absensi` | ada |
| Manifest/Stop | `Pengangkutan` (status per titik), `PesananPickup` (pickup insidental) | ada, bentuk belum manifest per shift |
| Control QR | `Pelanggan.kodePelanggan` (barcode), halaman `data-kontrol`, `/m/pickup/*` | ada; token = kode pelanggan (bukan opaque terpisah) |
| Ticket | `Komplain` (`status` string bebas) | ada; enum tidak konsisten (`proses` vs `diproses`) |
| Notifikasi | `Notifikasi`, `TenantWhatsAppConfig`, `src/lib/wa.ts` | ada, tenant-aware |
| Audit | `AuditLog` (`tenantId`) | ada |

## 4. Temuan dan risiko

### P0 — kebocoran lintas tenant (harus diperbaiki sebelum modul perumahan dibuka)

1. **`GET /api/data-kontrol` tidak ter-scope tenant.**
   **Diperbaiki**: route memakai `requireTenantContext('admin')`, menolak `isCore`, dan `getKontrolContacts(scope)` mewajibkan `tenantId`. Bukti lama: `src/app/api/data-kontrol/route.ts:17` memanggil `getKontrolContacts()`, dan `src/lib/data-kontrol-service.ts:162` menjalankan `prisma.pelanggan.findMany({ select: ... noTelepon, alamat, customTarif ... })` **tanpa filter tenant**. Admin mitra A dapat membaca nama, nomor WA, alamat, dan tarif seluruh pelanggan tenant B. Route juga memakai `getSession()` + `hasRole('admin')`, bukan `requireTenantContext`.
2. ~~**`POST /api/data-kontrol/blast`** (`route.ts:11`) memakai pola auth yang sama dan menerima `targets` bebas dari body tanpa validasi tenant.~~ **Diperbaiki**: route kini memakai `requireTenantContext('admin')`, menolak `isCore`, dan lookup "sudah terdaftar" memakai scope tenant.
3. **Unik global yang menabrak multi-tenant:**
   - `Pelanggan.noTelepon String @unique` (`prisma/schema.prisma:162`) — satu nomor WA tidak bisa terdaftar di dua tenant/perumahan.
   - `Pelanggan.kodePelanggan String @unique` (`schema.prisma:166`) — kode rumah unik lintas tenant, padahal seharusnya unik dalam scope tenant/perumahan.
4. **`Kelurahan` tanpa `tenantId`** — data referensi wilayah bersifat global. Untuk Depok ini masih masuk akal sebagai referensi administratif, tetapi tidak boleh menjadi dasar scope operasional perumahan (harus lewat estate/tenant).

### P1 — kesenjangan model untuk Perumahan

5. **Tidak ada entitas Perumahan/Estate.** Segmentasi saat ini hanya `Kelurahan` → `Wilayah` (RT/Blok) → `Pelanggan`. Tidak ada wadah untuk "perumahan" sebagai unit operasional (satu tenant, banyak perumahan).
6. **Rumah dan penghuni menyatu di `Pelanggan`.** Tidak ada identitas rumah stabil yang terpisah dari okupansi, sehingga riwayat tagihan ikut "pindah" saat penghuni berganti. Prompt mewajibkan pemisahan `House` dan `Occupancy`.
7. **`TenantMembership` tanpa scope estate/area.** Belum mungkin membatasi "pengelola perumahan A1 hanya A1" tanpa menambah kolom scope.
8. **Tidak ada manifest/shift eksplisit.** `Pengangkutan` mencatat hasil per titik; belum ada snapshot assignment per tanggal/shift, sehingga perubahan `Jadwal`/`Rute` dapat mengubah pembacaan riwayat.
9. **QR kontrol = `kodePelanggan`.** Kode ini dipakai untuk barcode/invoice dan tampil di dokumen; prompt meminta token QR opaque yang tidak mengandung data pribadi dan dapat dicabut.
10. **`Komplain.status` string bebas** dengan dua nilai bersaing (`baru`, `proses`/`diproses`, `selesai`, `ditolak`). Sudah dinormalisasi di lapisan baca/tulis (commit `538bbd0`), tetapi belum ada constraint.
11. **`Tagihan.jumlah` bertipe `Float`** (`schema.prisma`) — untuk uang sebaiknya integer rupiah atau Decimal.

### P2 — konsistensi dan operasional

12. **165 route, 55 tanpa penjagaan auth yang terdeteksi** oleh pola grep (`requireTenantContext|getSession|requireRole|getTenantFromRequest|resolveTenantByHost`). Sebagian memang publik (`/api/health`, `/api/publik/*`, `/api/auth/login`) atau memakai guard lain (`assertAuthorizedRole` di handler bersama), tetapi daftarnya perlu diaudit satu per satu sebelum modul baru ditambahkan.
13. **Dua jalur auth** (`getSession` di 47 route vs `requireTenantContext` di 44 route) memperbesar risiko drift; targetkan migrasi bertahap ke `requireTenantContext`.
14. **Dokumentasi lama** (`MULTITENANT_AUDIT.md`, `TENANT_SECURITY_MATRIX.md`, dll) adalah referensi historis, bukan bukti status saat ini.

## 5. Yang sudah benar dan harus dipertahankan

- `requireTenantContext` sudah menolak domain tak terdaftar (421), tenant suspend (403), sesi kosong (401), dan membatasi superadmin host core.
- `buildTenantFilter`/`withTenantWhere` default ketat; pilot (`upsheru`) boleh melihat baris `tenantId` NULL miliknya.
- Pembayaran (`/api/pembayaran/[id]`) memakai `assertStrictTenantOwnership` dan transaksi klaim invoice atomik (anti double-approve).
- `POST` tagihan/komplain/pengangkutan/absensi/rute sudah mengisi `tenantId` dari record induk dan menolak induk lintas tenant (commit `6d374eb`).
- `wa.ts` meneruskan `tenantId` ke `Notifikasi` dan fail-closed untuk device mitra non-pilot.
- `proxy.ts` fail-closed untuk route yang tidak terdaftar di `API_ROLE_MAP`.

## 6. Rencana fase (selaras prompt)

1. **Fase 1 — audit & baseline**: dokumen ini + `wastepay-perumahan-design.md`. **selesai**
2. **Fase 2 — fondasi scope & RBAC**: tutup kebocoran P0 (data-kontrol, blast), lalu model `Estate`/`Area`/`House`/`Occupancy` + scope membership. **dikerjakan sebagian** (P0 diperbaiki; model estate belum).
3. **Fase 3 — master data perumahan/rumah** + impor CSV bertahap, migrasi additive.
4. **Fase 4 — billing periodik** & rekonsiliasi (idempotensi, reversal, snapshot tarif).
5. **Fase 5 — manifest pickup, driver UI, kartu kontrol/QR opaque.**
6. **Fase 6 — portal warga, pengaduan, notifikasi, dashboard/reporting scoped.**
7. **Fase 7 — hardening, regression, dokumentasi implementasi.**

## 7. Backlog konkret (urut prioritas)

| # | Pekerjaan | Berkas kunci | Status |
|---|---|---|---|
| 1 | Scope tenant pada `/api/data-kontrol` + `/blast` | `src/lib/data-kontrol-service.ts`, `src/app/api/data-kontrol/**` | **selesai** (test: `tests/data-kontrol-tenant-isolation.test.ts`) |
| 2 | Migrasi additive `Estate`, `EstateArea`, `House`, `Occupancy` | `prisma/schema.prisma`, `prisma/migrations/*` | belum |
| 3 | `TenantMembership.estateId`/scope permission | schema + `requireTenantContext` | belum |
| 4 | Unique `(tenantId, noTelepon)` dan `(tenantId, kodePelanggan)` dengan transisi | schema + backfill | belum |
| 5 | Manifest/shift pickup + snapshot stop | schema + `/api/m/*` | belum |
| 6 | Token QR opaque per rumah + revokasi | schema + `data-kontrol` | belum |
| 7 | `Komplain.status` constraint + migrasi nilai | schema + `komplain` | belum |
| 8 | `Tagihan.jumlah` → integer/Decimal | schema + kalkulasi | belum |
| 9 | Migrasi route `getSession` → `requireTenantContext` | 47 route | belum |
| 10 | Test IDOR lintas tenant untuk seluruh endpoint export/bulk/file | `tests/*` | sebagian |

## 8. Catatan metodologi

- Semua klaim di atas berasal dari kode pada `HEAD 72349d2`; dokumen audit lama tidak dipakai sebagai bukti.
- Tidak ada rahasia yang dibaca atau dicetak selama audit; `.env` hanya diperiksa nama variabelnya.
- Tidak ada perubahan pada database produksi, tidak ada push/deploy dalam audit ini.
