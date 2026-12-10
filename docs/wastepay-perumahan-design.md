# Desain WastePay Perumahan

**Tanggal:** 2026-12-10
**Basis:** audit `docs/wastepay-perumahan-audit.md` pada `HEAD 72349d2`
**Prinsip:** satu platform, satu basis kode, multi-tenant, multi-role. Perumahan adalah **jenis layanan** di dalam tenant, bukan aplikasi/brand terpisah.

---

## 1. Boundary

```
Platform (WastePay)
└── Tenant (mitra pengelola: TPS3R / bank sampah / pengelola perumahan)
    └── Estate / Perumahan          ← unit operasional baru
        └── Area (blok / cluster / RT-RW opsional)
            └── House / Unit (identitas rumah stabil)
                └── Occupancy (penghuni/penanggung jawab per periode)
```

Aturan:

- Semua tabel operasional membawa `tenantId`; tabel baru perumahan juga membawa `estateId`.
- `House` adalah identitas fisik (kode rumah, alamat, koordinat). `Occupancy` memisahkan siapa yang bertanggung jawab pada rentang tanggal tertentu.
- `Tagihan`/`Pembayaran` tetap merujuk ke **pelanggan aktif** (occupancy) tetapi mencatat `houseId` agar riwayat tetap terbaca setelah penghuni berganti.
- RT/RW **opsional**; perumahan modern cukup blok/cluster + nomor rumah.
- Akses lintas tenant (mis. pengangkut berbeda tenant) tidak dibuka lewat query langsung; gunakan assignment eksplisit + proyeksi DTO minimal. MVP: armada milik tenant sendiri.

## 2. Matriks akses

| Aktor | Boleh | Dilarang |
|---|---|---|
| Superadmin | Kelola tenant, status layanan, audit platform, kuota kecamatan | PII/secret tanpa kebutuhan; operasional tenant tanpa audit |
| Admin mitra | CRUD perumahan, area, rumah, pelanggan, tarif, tagihan, jadwal, petugas, laporan | Data tenant lain |
| Pengelola perumahan (estate-scoped) | CRUD unit & laporan pada estate yang di-assign | Estate lain, secret vendor, data di luar scope |
| Kasir | Tagihan, pembayaran, kuitansi, rekonsiliasi dalam scope | Ubah assignment petugas / konfigurasi keamanan |
| Petugas/driver | Assignment aktif miliknya, status pickup, kartu kontrol | Nama/WA pelanggan di luar tugas, tagihan, tarif, tunggakan, riwayat pembayaran, ekspor pelanggan |
| Warga | Data layanan, tagihan, pembayaran, pengaduan miliknya | Data tetangga, dashboard admin |

Enforcement di server (`requireTenantContext` + `assertEstateScope`), bukan di UI. Default deny; 401 unauthenticated, 403/404 untuk akses tidak sah.

## 3. Alur utama

```mermaid
flowchart LR
  A[Admin mitra] -->|buat| B[Estate / Perumahan]
  B -->|buat area| C[Blok / Cluster]
  C -->|buat unit| D[House]
  D -->|assign penghuni| E[Occupancy]
  E -->|tarif + periode| F[Tagihan bulanan]
  F -->|bayar| G[Pembayaran / Duitku]
  B -->|rute + jadwal| H[Manifest shift]
  H -->|assignment| I[Petugas]
  I -->|status titik| J[Pengangkutan / Pickup event]
  J -->|kartu kontrol| K[QR opaque]
  E -->|portal| L[Warga]
  L -->|pengaduan| M[Komplain]
  G --> N[Rekonsiliasi]
  J --> O[Rekap shift]
```

## 4. Model data usulan (additive)

Nama tabel baru mengikuti konvensi PascalCase existing.

```prisma
model Estate {
  id        Int      @id @default(autoincrement())
  tenantId  String
  tenant    Tenant   @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  kode      String                       // unik per tenant
  nama      String
  alamat    String?
  kota      String?
  status    String   @default("aktif")   // aktif | nonaktif | prospek
  catatan   String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  areas     EstateArea[]
  houses    House[]
  @@unique([tenantId, kode])
  @@index([tenantId, status])
}

model EstateArea {
  id        Int      @id @default(autoincrement())
  tenantId  String
  estateId  Int
  estate    Estate   @relation(fields: [estateId], references: [id], onDelete: Cascade)
  tipe      String   @default("blok")    // blok | cluster | rt | rw | gang
  nama      String
  urutan    Int      @default(0)
  houses    House[]
  @@index([tenantId, estateId])
  @@unique([estateId, nama])
}

model House {
  id           Int      @id @default(autoincrement())
  tenantId     String
  estateId     Int
  areaId       Int?
  estate       Estate   @relation(fields: [estateId], references: [id], onDelete: Cascade)
  area         EstateArea? @relation(fields: [areaId], references: [id])
  kode         String                    // unik per tenant, mis. "A-12"
  alamat       String?
  latitude     Float?
  longitude    Float?
  status       String   @default("aktif")// aktif | kosong | nonaktif
  qrToken      String?  @unique          // opaque, dapat dicabut
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  occupancies  Occupancy[]
  tagihan      Tagihan[]
  @@unique([tenantId, kode])
  @@index([tenantId, estateId, status])
}

model Occupancy {
  id          Int       @id @default(autoincrement())
  tenantId    String
  houseId     Int
  house       House     @relation(fields: [houseId], references: [id], onDelete: Cascade)
  pelangganId Int
  pelanggan   Pelanggan @relation(fields: [pelangganId], references: [id])
  mulai       DateTime  @default(now())
  selesai     DateTime?
  status      String    @default("aktif") // aktif | selesai
  @@index([tenantId, houseId, status])
  @@index([pelangganId])
}
```

Penambahan kolom nullable (tanpa memutus kompatibilitas):

```prisma
model TenantMembership {
  estateId Int?    // null = seluruh tenant
}

model Tagihan {
  houseId  Int?    // snapshot rumah untuk riwayat lintas penghuni
}

model Pelanggan {
  houseId  Int?    // rumah aktif saat ini
}
```

### Strategi migrasi & backfill

1. Tambah tabel/kolom nullable → `prisma migrate dev` di lokal, `migrate deploy` di CI/produksi (additive, tanpa drop).
2. Backfill bertahap, idempoten, dan dapat dijalankan ulang:
   - Buat satu `Estate` per tenant pilot dengan kode `DEFAULT`.
   - `House` dibuat dari `Pelanggan` aktif: `kode = kodePelanggan`, alamat/koordinat disalin, `qrToken` digenerate.
   - `Occupancy` aktif menghubungkan `House` ke `Pelanggan` yang sama.
   - `Pelanggan.houseId` dan `Tagihan.houseId` diisi untuk data lama.
3. Baris ambigu (mis. `tenantId` NULL legacy) **tidak** ditebak; dilaporkan untuk review manual.
4. Rollback: kolom/tabel baru nullable dan belum dipakai jalur baca lama, sehingga rollback cukup mengabaikan kolom (atau drop tabel baru bila belum ada data produksi). Tidak ada kolom lama yang dihapus pada fase ini.

### Unique constraint multi-tenant

`Pelanggan.noTelepon` dan `kodePelanggan` saat ini `@unique` global. Rencana transisi:

1. Tambah index unik `(tenantId, noTelepon)` dan `(tenantId, kodePelanggan)`.
2. Longgarkan unique global setelah semua jalur tulis memakai scope tenant (butuh verifikasi data duplikat lintas tenant terlebih dahulu).
3. Backfill: deteksi nomor yang muncul di lebih dari satu tenant dan laporkan; jangan hapus otomatis.

## 5. Kontrak API (fase 3)

| Method | Route | Guard | Catatan |
|---|---|---|---|
| GET | `/api/perumahan` | `requireTenantContext('kasir')` | list estate tenant, filter `status` |
| POST | `/api/perumahan` | `requireTenantContext('admin')` | buat estate, `kode` unik per tenant |
| GET | `/api/perumahan/[id]` | `requireTenantContext('kasir')` + `assertEstateScope` | detail + jumlah unit |
| PUT | `/api/perumahan/[id]` | `requireTenantContext('admin')` | ubah data/status |
| GET/POST | `/api/perumahan/[id]/unit` | `requireTenantContext('kasir'/'admin')` | unit/rumah, dukung `?areaId=` |
| POST | `/api/perumahan/[id]/unit/import` | `requireTenantContext('admin')` | CSV: preview, validasi per baris, deteksi duplikat dalam scope |

Semua route memakai `withTenantWhere`/`buildTenantFilter` dan menolak `isCore` untuk operasi tulis.

## 6. Keputusan desain

| Keputusan | Alasan |
|---|---|
| Perumahan sebagai tabel baru, bukan `Wilayah` | `Wilayah` sudah dipakai sebagai RT/Blok operasional existing dan tidak punya hierarki estate |
| `Occupancy` terpisah | Menjaga riwayat tagihan saat penghuni berganti |
| `qrToken` opaque di `House` | Prompt: QR tidak boleh memuat PII dan harus dapat dicabut |
| Scope estate di `TenantMembership` | Backward-compatible (`null` = seluruh tenant) |
| Tidak membuat auth/portal baru | Portal warga memakai sesi existing |

## 7. Kriteria penerimaan (per fase)

- Admin tenant A tidak dapat membaca/mengubah/mengekspor data tenant B lewat URL, query, body, ID, file, cache, atau API.
- Pengelola estate A1 tidak dapat mengakses A2 tanpa membership.
- Driver hanya menerima stop yang di-assign; DTO tidak memuat field finansial/PII (termasuk nested).
- Warga hanya melihat tagihan/pembayaran/tiket miliknya; diuji untuk kasus pergantian penghuni.
- Generate tagihan dua kali/paralel tidak menghasilkan duplikat; perubahan tarif tidak mengubah snapshot invoice lama.
- Webhook duplikat tidak menggandakan pembayaran; nominal/signature tidak cocok tidak menandai lunas.
- QR salah assignment/tenant ditolak; retry tidak membuat event ganda; transisi status ilegal ditolak.
- `tsc`, `eslint`, `vitest`, dan migration dry-run lokal dijalankan dan hasilnya dilaporkan apa adanya.
