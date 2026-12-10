# Implementasi WastePay Perumahan

**Tanggal:** 2026-12-10
**Basis:** `docs/wastepay-perumahan-audit.md`, `docs/wastepay-perumahan-design.md`
**HEAD saat mulai:** `72349d2`
**Cakupan:** web saja. Aplikasi Android/APK (`android/`, `mobile_petugas/`, `capacitor.*`, route `/api/m/*`, workflow `build-apk.yml`) ditunda atas keputusan pemilik produk.

---

## 1. Status fase

| Fase | Status | Keterangan |
|---|---|---|
| 1. Audit & baseline | **selesai** | `docs/wastepay-perumahan-audit.md`, `docs/wastepay-perumahan-design.md` |
| 2. Fondasi scope & RBAC | **sebagian** | kebocoran P0 `data-kontrol` ditutup; schema `Estate`/`EstateArea`/`House`/`Occupancy` + kolom scope ditambahkan (migrasi belum dijalankan ke DB) |
| 3. Master data perumahan | **sebagian** | route API web `GET/POST /api/perumahan`, `GET/PUT /api/perumahan/[id]`, `GET/POST /api/perumahan/[id]/unit` selesai; UI admin belum |
| 4. Billing periodik | belum | — |
| 5. Manifest pickup & QR opaque | belum | — |
| 6. Portal warga & reporting | belum | — |
| 7. Hardening & docs | belum | — |

## 2. Perubahan pada fase 2

### 2.1 `/api/data-kontrol` dan `/api/data-kontrol/blast`

Kebocoran: rekap kontak (nama, nomor WA, alamat, tarif, data petugas) dibaca tanpa filter tenant, sehingga admin mitra dapat melihat data seluruh tenant. Route hanya memakai `getSession()` + `hasRole('admin')`.

Perubahan:

- `src/lib/data-kontrol-service.ts`
  - `getKontrolContacts` kini **wajib** menerima `KontrolScope { tenantId, isPilot? }`.
  - Query `pelanggan` dan `petugas` memakai filter tenant + `deletedAt: null`; query `user` memakai `tenantId`.
  - Pilot (`upsheru`) tetap menyertakan baris legacy `tenantId: null` melalui `scopeWhere`.
  - Pembacaan CSV kontak pribadi (`data/kontak-hp-admin-...`, `scratch/admin_phone_contacts.csv`) hanya dilakukan untuk tenant pilot.
  - `sendBlastWaWithRouting` menerima `scope` dan memakai scope tersebut saat mengecek nomor yang sudah terdaftar.
- `src/app/api/data-kontrol/route.ts`
  - `requireTenantContext(request, 'admin')`, menolak `context.isCore` (403), meneruskan scope tenant.
- `src/app/api/data-kontrol/blast/route.ts`
  - `requireTenantContext(request, 'admin')`, menolak `context.isCore`, meneruskan scope ke routing.

### 2.2 Schema perumahan (additive)

`prisma/schema.prisma`:

- Model baru: `Estate`, `EstateArea`, `House`, `Occupancy` (semua membawa `tenantId`; `House`/`Occupancy` juga `estateId`).
- Kolom nullable baru: `Pelanggan.houseId`, `Tagihan.houseId`, `TenantMembership.estateId`.
- Relasi balik: `Tenant.estates/estateAreas/houses/occupancies`, `Pelanggan.occupancies`, `Estate.*`, `House.*`.
- `House.qrToken` unik (nullable) untuk kartu kontrol opaque.
- Unique per tenant: `Estate(tenantId, kode)`, `House(tenantId, kode)`; `EstateArea(estateId, nama)`.

Migrasi SQL: `prisma/migrations/20261210180000_perumahan_foundation/migration.sql` (manual, idempoten dengan `IF NOT EXISTS`). **Belum dieksekusi ke database mana pun.**

Catatan tooling: `prisma migrate diff` dan `prisma migrate deploy` gagal di Termux (`Error: Error in Schema engine` karena Prisma mendeteksi OS `android`). `prisma validate` dan `prisma generate` berhasil. Migrasi harus dijalankan dari lingkungan dengan Prisma engine yang didukung (CI/VPS/mesin lokal), bukan dari Termux.

### 2.4 Route API perumahan (web)

| Route | Guard | Perilaku |
|---|---|---|
| `GET /api/perumahan` | `requireTenantContext('petugas')`, `isCore` 403 | daftar perumahan tenant + `_count` area/rumah, filter `?status=` |
| `POST /api/perumahan` | `requireTenantContext('admin')`, `isCore` 403 | buat perumahan; `kode` di-uppercase & divalidasi `^[A-Z0-9][A-Z0-9_-]{1,31}$`; P2002 → 409 |
| `GET /api/perumahan/[id]` | `petugas` + `assertTenantOwnership` | detail + area + jumlah rumah; tenant lain → 403 |
| `PUT /api/perumahan/[id]` | `admin` + `assertTenantOwnership` | ubah nama/alamat/kota/kecamatan/status/catatan (whitelist field) |
| `GET /api/perumahan/[id]/unit` | `petugas` + cek estate | daftar rumah + area + penghuni aktif (`?areaId=`, `?status=`) |
| `POST /api/perumahan/[id]/unit` | `admin` + cek estate | buat rumah; area wajib milik estate+tenant yang sama; P2002 → 409 |

`tenantId`/`estateId` selalu diambil dari context server, tidak pernah dari body. `proxy.ts` `API_ROLE_MAP` ditambah entri `GET/POST /api/perumahan` dan prefix `GET/PUT /api/perumahan/` (level 10 / 50) agar tidak ditolak fail-closed.

### 2.5 Test

| Berkas | Isi |
|---|---|
| `tests/data-kontrol-tenant-isolation.test.ts` (baru, 3 test) | non-pilot hanya membaca `tenantId` miliknya; pilot mencakup `tenantId: null`; tidak ada query tanpa scope |
| `tests/data-kontrol.test.ts` (diubah) | seluruh pemanggilan `getKontrolContacts`/`sendBlastWaWithRouting` memakai `scope` pilot |
| `tests/perumahan-api.test.ts` (baru, 7 test) | tenantId dari context bukan body; P2002 → 409; scope pilot pakai AND+OR; detail tenant lain 403; area lintas estate 404; `isCore` 403 |

## 3. Hasil verifikasi (faktual)

```
tsc --noEmit                              exit 0 (NODE_OPTIONS=--max-old-space-size=2048)
npx eslint src --ext .ts,.tsx             exit 0
npx prisma validate                       "The schema at prisma/schema.prisma is valid"
npx prisma generate                       exit 0 (client v7.9.0)
npx vitest run                            57 file / 516 test lulus
next build                                belum dijalankan di Termux (risiko OOM);
                                          build produksi terakhir: Vercel dpl_3JzdxjN1YbHVikpB (72349d2, READY)
```

Baseline sebelum pekerjaan: 55 file / 506 test lulus. Setelah Fase 2: 57 file / 516 test lulus (10 test baru).

## 4. Dampak dan kompatibilitas

- Kontrak API `/api/data-kontrol` tidak berubah bagi klien yang sah; hanya tenant context yang kini wajib.
- `getKontrolContacts` dan `sendBlastWaWithRouting` berubah signature (parameter `scope` wajib). Semua call-site di repo sudah diperbarui; tidak ada pemakai lain.
- Superadmin di host core kini mendapat 403 pada kedua endpoint (sebelumnya bisa melihat data semua tenant).
- Tidak ada perubahan schema database pada fase ini.

## 5. Sisa pekerjaan (butuh persetujuan)

1. **Eksekusi migrasi** `20261210180000_perumahan_foundation` dari mesin/CI dengan Prisma engine yang bekerja (`prisma migrate deploy`), lalu backfill `Estate`/`House`/`Occupancy` dari data `Pelanggan` pilot. Belum dijalankan; Termux tidak bisa menjalankan schema engine.
2. **UI admin perumahan**: halaman daftar/detail perumahan, form area/rumah, impor CSV bertahap (route API sudah ada).
3. **Unique constraint multi-tenant**: index `(tenantId, noTelepon)` dan `(tenantId, kodePelanggan)`, dengan deteksi duplikat lintas tenant lebih dulu. Tidak boleh menghapus data otomatis.
3. **Manifest/shift pickup** dan **QR opaque per rumah** (`House.qrToken`).
4. **Audit 55 route** yang tidak terdeteksi memakai guard auth oleh pola grep, untuk memisahkan route publik yang sah dari yang bocor.
5. **Migrasi bertahap** 47 route dari `getSession` ke `requireTenantContext`.

## 6. Tindakan eksternal

Tidak ada `push`, `merge`, `deploy`, migrasi produksi, atau perubahan DNS pada pekerjaan ini. Semua perubahan masih lokal dan belum di-commit.
