# MASTER IMPLEMENTATION PROMPT — WASTEPAY PERUMAHAN

## 1. Mandat dan konteks

Bertindak sebagai senior full-stack engineer, software architect, database engineer, security engineer, dan QA untuk repository WastePay yang sedang terbuka di CLI. Kerjakan perubahan nyata secara incremental, bukan sekadar memberi saran. Audit repository terlebih dahulu dan gunakan stack, konvensi, serta komponen yang sudah ada. Jangan mengasumsikan framework, ORM, struktur folder, provider auth atau skema database sebelum memeriksanya.

WastePay adalah platform pengelolaan layanan sampah dan iuran berbasis `wastepay.id`, dengan prinsip **One Platform, Multi-Tenant, Multi-Role**. WastePay Perumahan adalah modul/jenis layanan dalam platform yang sama, bukan aplikasi terpisah, repository baru, deployment baru, atau brand baru. UPS HERU dapat menjadi mitra awal jika memang masih tercatat sebagai data mitra, tetapi bukan identitas platform, bukan tenant default yang ditanam dalam kode, dan bukan sumber kredensial. Jangan menghapus data historis mitra secara membabi buta.

Tujuan: pengelola perumahan dapat mendata rumah, mengelola pelanggan dan iuran sampah, memantau pickup, menerima laporan, serta bekerja sama dengan mitra pengangkut; warga mendapatkan akses sederhana; petugas hanya mengakses pekerjaan yang diperlukan. Sistem harus mencegah kebocoran data antar-mitra/perumahan dan dapat dipelihara oleh satu tim.

## 2. Aturan eksekusi dan keamanan

- Awali dengan `git status`, identifikasi branch, struktur repo, README, AGENTS.md/instruksi repo, manifest paket, auth, model data, migrasi, route, API, integrasi, test, dan konfigurasi deployment. Jangan mencetak nilai rahasia dari `.env`, log, history, atau secret store. Laporkan keberadaan rahasia dengan lokasi/nama variabel yang disamarkan.
- Catat baseline lint, typecheck, test dan build sesuai package manager repo. Bedakan kegagalan yang sudah ada dari regresi baru. Jangan menimpa perubahan lokal pengguna; bila konflik, hindari file yang bertabrakan dan laporkan blocker.
- Jangan membuat aplikasi kedua atau mengganti stack tanpa alasan yang terbukti. Reuse komponen, desain, autentikasi, dan integrasi yang masih layak. Hindari refactor di luar lingkup.
- Tidak boleh hardcode kredensial, tenant ID, tarif, URL vendor, atau identitas mitra. Gunakan konfigurasi privat per lingkungan/tenant bila diperlukan; `.env.example` hanya placeholder. Jangan tampilkan rahasia dalam UI, log, test fixture, maupun laporan. Jika ditemukan kredensial lama, laporkan kebutuhan revoke/rotate; jangan mengklaim telah merotasi tanpa akses.
- Jangan menjalankan reset/drop database, migrasi produksi, force-push, rewrite history, push, merge, atau deploy. Gunakan lingkungan lokal/test. Tidak melakukan transaksi pembayaran atau pengiriman WhatsApp nyata saat test.
- Perubahan schema harus additive/backward-compatible sejauh mungkin; sediakan strategi backfill, validasi, rollback, dan dokumentasi. Jangan mengaitkan data lama ke tenant baru dengan tebakan. Tandai mapping ambigu untuk review manual.
- Dokumentasikan asumsi. Untuk keputusan reversibel gunakan default aman dan lanjutkan; bila ada blocker yang berisiko merusak data atau membutuhkan secret/akses eksternal, jangan bypass; lanjutkan bagian lain yang aman.

## 3. Audit dan desain awal

Buat `docs/wastepay-perumahan-audit.md` yang memetakan fitur existing, file/route/model terkait, gap, risiko, dependensi, dan rencana perubahan. Periksa apakah sudah ada modul customers, billing, payments, wilayah, routes, pickup, users, WhatsApp, Duitku, Google Contacts. Nama ini adalah konsep, bukan kewajiban mengganti nama tabel existing.

Buat matriks akses dan diagram alur (Mermaid) pada `docs/wastepay-perumahan-design.md`. Tetapkan boundary platform, tenant, dan perumahan berdasarkan kode aktual. Jika auth/tenant belum aman, prioritaskan fondasinya sebelum fitur bisnis. Jangan berhenti hanya pada audit: implementasikan fase yang aman, uji setiap fase, dan laporkan sisa pekerjaan.

## 4. Arsitektur dan cakupan data

- Platform: Superadmin mengelola tenant/mitra, status layanan, onboarding, konfigurasi global non-rahasia, dan audit platform.
- Tenant: organisasi mitra/pengelola layanan; semua data operasional memiliki tenant scope. Satu tenant dapat menangani beberapa perumahan.
- Perumahan: unit operasional di bawah tenant untuk segmentasi rumah, warga, iuran, rute, laporan, dan akses pengelola. Satu perumahan dapat memiliki blok/cluster, RT/RW opsional, jalan/gang, rumah/unit. Jangan memaksa semua perumahan memiliki RT/RW.
- Pengangkut: gunakan mitra/armada yang ditugaskan. Bila pengelola dan pengangkut berasal dari tenant berbeda, akses lintas tenant harus menggunakan perjanjian/assignment eksplisit dan proyeksi data minimal, bukan akses langsung tabel tenant lain. Jangan membangun sharing lintas tenant yang tidak aman; MVP boleh memakai armada tenant sendiri dan mendokumentasikan ekstensi.
- Satu rumah memiliki identitas stabil (kode internal), alamat operasional, status hunian, status layanan, dan relasi pelanggan/penanggung jawab yang dapat berubah. Riwayat tagihan tidak berubah saat penghuni berganti. Jangan gunakan nomor WhatsApp sebagai primary key. Bedakan rumah kosong, layanan nonaktif, dan rumah yang masih memiliki kewajiban historis.
- Tenant dan estate scope harus ditetapkan dari sesi/keanggotaan yang valid di server, bukan hanya `tenantId` dari request. Validasi setiap operasi read/write, export, bulk action, cache, file, job, notifikasi, dan webhook. Scope data per estate jika role dibatasi ke estate tertentu.
- Gunakan constraint/foreign key dan unique index yang memasukkan tenant/estate sesuai kebutuhan. Validasi relasi tidak menyeberang tenant. Gunakan row-level security jika didukung stack dan selaras dengan desain existing, tetapi tetap lakukan otorisasi server.
- Audit perubahan penting dengan actor, tenant, estate, action, resource, timestamp, correlation ID dan metadata minimum; hindari menyimpan data sensitif atau secret di audit log.

## 5. Role dan permission

Pertahankan role existing (`superadmin`, `admin`, `kasir`, `petugas`) atau petakan secara backward-compatible. Tambahkan kemampuan pengelola perumahan melalui membership/permission estate-scoped, bukan dengan membuat sistem autentikasi terpisah. Warga adalah aktor portal, bukan administrator. Satu pengguna dapat memiliki lebih dari satu membership bila desain existing mendukung.

| Aktor | Boleh | Dilarang |
|---|---|---|
| Superadmin | Kelola tenant, status, audit platform; akses operasional khusus bila diotorisasi dan diaudit | Akses PII atau secret secara default tanpa kebutuhan |
| Admin mitra | Kelola perumahan, pelanggan, tarif, jadwal, petugas, laporan tenant | Melihat tenant lain |
| Pengelola perumahan/RT/RW | Kelola unit dan laporan dalam estate/area yang ditugaskan, sesuai permission | Melihat estate lain, secret vendor, data di luar tugas |
| Kasir | Tagihan, pembayaran, rekonsiliasi, kuitansi dalam scope | Mengubah assignment petugas atau konfigurasi keamanan tanpa izin |
| Petugas/driver | Tugas pickup miliknya, lokasi operasional, status pickup, kartu kontrol | Nama/WA pelanggan yang tidak diperlukan, tagihan, tarif, tunggakan, riwayat pembayaran, ekspor pelanggan |
| Warga | Data layanan dan tagihan miliknya setelah verifikasi, pengaduan sendiri | Data tetangga, data internal, dashboard admin |

Enforce di server/API, bukan sekadar menyembunyikan menu. Default deny; permission eksplisit untuk operasi sensitif; 401 untuk unauthenticated, 403/404 sesuai kebijakan untuk akses tidak sah tanpa membocorkan keberadaan objek. Buat test IDOR untuk ID dari tenant/estate lain. Gunakan mekanisme login existing, throttling, dan sesi aman; jangan membuat metode login lemah hanya untuk portal warga.

## 6. Modul perumahan (MVP)

### A. Master data dan onboarding

Admin membuat perumahan, profil pengelola, area layanan, blok/cluster/RT/RW opsional, alamat, kode rumah, status aktif dan konfigurasi iuran. Admin dapat menambah unit manual atau impor CSV apabila pola impor tersedia. Sediakan preview, validasi baris, deteksi duplikat dalam scope yang benar, error per baris, dan konfirmasi sebelum penyimpanan. Jangan impor data otomatis dari sumber luar tanpa otorisasi. Penghuni/penanggung jawab dicatat terpisah dari identitas rumah; perubahan harus historis dan auditable. Pengelola hanya melihat scope yang ditetapkan.

### B. Iuran dan billing

- Buat konfigurasi tarif sampah per estate atau kategori rumah, tanggal efektif, periode bulanan, tanggal jatuh tempo, dan status layanan. Default hanya iuran sampah; jangan menambah iuran keamanan/IPL lain tanpa kebutuhan eksplisit.
- Generate tagihan bulanan secara idempotent dengan unique constraint sesuai tenant/estate/unit/service/period. Simpan snapshot tarif dan identitas billing yang diperlukan. Job atau tombol manual harus aman terhadap double-click dan concurrent run.
- Status minimum invoice: unpaid, partially_paid jika didukung, paid, void; overdue diturunkan dari jatuh tempo dan saldo, atau ikuti state machine existing. Status payment terpisah (pending, successful, failed, reversed sesuai integrasi). Jangan menyamakan webhook pending dengan lunas.
- Support pembayaran manual oleh kasir berizin, kuitansi, audit, dan rekonsiliasi. Koreksi menggunakan reversal/adjustment yang sah dan tercatat; jangan diam-diam mengedit transaksi lunas. Gunakan integer rupiah atau tipe decimal yang tepat, bukan float.
- Pertahankan Duitku jika existing. Validasi signature/merchant/amount/reference sesuai dokumentasi integrasi yang berlaku, idempotensi event, korelasi tenant, dan transaksi atomik. Jangan menandai lunas berdasarkan redirect browser. Uji duplicate webhook dan nominal tidak cocok menggunakan mock/sandbox.
- Warga dapat memeriksa tagihan sendiri, melihat status, dan menerima kuitansi melalui kanal yang sudah tersedia. Jangan tampilkan tagihan melalui URL yang dapat ditebak. Jangan gunakan QR pickup sebagai token otorisasi billing.
- Dashboard kasir: total tagihan periode, pembayaran sukses, saldo terutang, tunggakan, dan rekonsiliasi; batasi ekspor berdasarkan permission dan scope. Hitung dari sumber transaksi yang benar, bukan angka UI yang tidak terverifikasi.

### C. Jadwal armada, pickup, kartu kontrol

Tujuan utama: petugas tahu titik yang harus diambil dan sistem punya bukti kontrol operasional, tanpa akses data keuangan/PII warga.

1. Admin menentukan zona, hari/jam layanan (jika diperlukan), urutan titik, kapasitas/armada, kru, dan rute. Gunakan struktur existing; jangan memaksa optimasi rute berbayar/GPS real-time.
2. Admin membuat dan menerbitkan manifest/assignment untuk shift atau tanggal tertentu. Snapshot titik layanan dan urutan agar perubahan master tidak mengubah riwayat. Jadwal rutin dapat menjadi template; pickup ad hoc dapat ditambahkan oleh admin dengan alasan dan audit. Bila model existing tanpa jadwal, dukung manifest tugas manual minimal, bukan membiarkan driver melihat seluruh daftar pelanggan.
3. Petugas masuk, melihat hanya assignment aktif miliknya, check-in jika flow existing mendukung, memulai shift, melihat urutan titik, kode rumah, alamat/petunjuk operasional dan status. API mengirim DTO minimal; jangan ikut mengirim customer object/WA/invoice/tarif/tunggakan.
4. Petugas mencatat hasil pickup: pending, collected, skipped, inaccessible, no_waste, atau issue_reported sesuai mapping existing. Untuk kegagalan gunakan reason code dan catatan minimum. Simpan server timestamp, actor, assignment, titik, dan opsional GPS/bukti foto sesuai kebutuhan dan izin perangkat. Bedakan GPS tidak tersedia dari bukti GPS valid; jangan klaim verifikasi fisik hanya dari QR/GPS.
5. Kartu kontrol digital berisi kode titik, riwayat operasional, waktu, status, petugas, assignment, bukti yang sah, dan audit. QR rumah menggunakan token acak/opaque, tidak mengandung nama, WA, invoice, tarif, tunggakan, atau riwayat pembayaran. Scan QR memerlukan sesi petugas dan assignment yang cocok; QR bukan pengganti autentikasi. Lindungi dari replay/duplicate pickup dengan idempotency key/unique constraint dan validasi transisi status.
6. Sediakan retry aman untuk koneksi lemah, UI status belum tersinkron, dan larangan mengklaim sukses sebelum server mengonfirmasi. Jika offline-first belum ada, implementasikan mekanisme retry minimal yang tidak menyimpan PII sensitif; dokumentasikan keterbatasannya.
7. Akhir shift: ringkasan total titik, selesai, gagal/skip, outstanding, dan issue. Admin meninjau, melakukan reassign atau koreksi yang diaudit, dan menutup/mengunci shift. Jangan ubah status historis setelah terkunci tanpa mekanisme koreksi yang berizin.
8. Petugas tetap melayani sesuai assignment yang diterbitkan. Jangan membuat aturan otomatis menolak pickup karena tunggakan atau membocorkan status pembayaran kepada driver. Keputusan penangguhan layanan harus menjadi kebijakan pengelola yang terpisah, sah, dan tercatat.

### D. Portal warga

Mobile-first, ringan, berbahasa Indonesia. Setelah verifikasi identitas/membership melalui auth existing, warga bisa melihat rumah yang terhubung, status layanan, jadwal atau informasi pickup jika tersedia, tagihan sendiri, riwayat pembayaran sendiri, kuitansi, pengumuman, dan pengaduan. Untuk rumah dengan pergantian penghuni, pastikan penghuni baru tidak memperoleh akses finansial pribadi penghuni lama. Berikan state kosong/error/loading yang jelas. Jangan sediakan direktori pelanggan publik. Portal dan dashboard memakai domain dan design system yang sama, dengan akses berbeda.

### E. Pengaduan dan notifikasi

Pengaduan: nomor tiket, rumah terkait, kategori (pickup terlewat, sampah belum diambil, tagihan, lainnya), deskripsi minimum, status open/in_progress/resolved/closed, petugas/pengelola yang ditugaskan, riwayat perubahan. Warga hanya melihat tiket sendiri; petugas menerima informasi minimum tiket operasional yang ditugaskan. Admin dapat mengaitkan tiket dengan pickup event tanpa membuka data pembayaran.

Pertahankan WhatsApp dan Google Contacts bila memang digunakan repo. Notifikasi tagihan/pembayaran/pickup harus tenant-scoped, template tervalidasi, consent/opt-out sesuai kebutuhan, retry dan deduplication, serta tanpa secret di log. Google Contacts tidak boleh menjadi sumber akses driver atau menyalin seluruh kontak ke perangkat petugas. Gunakan mock pada pengujian dan matikan pengiriman nyata di dev/test. Provider belum terkonfigurasi harus gagal dengan aman tanpa menghalangi fungsi inti.

## 7. Model data konseptual

Petakan ke tabel yang sudah ada sebelum menambah tabel. Nama berikut bukan instruksi mengganti nama existing:

| Konsep | Relasi/aturan utama |
|---|---|
| Tenant/Partner | Organisasi, status, konfigurasi layanan |
| Estate/Perumahan | tenant_id, kode, nama, status |
| Area/Block | tenant_id, estate_id, parent opsional, tipe |
| Unit/House | tenant_id, estate_id, area_id, kode unik dalam scope |
| Resident/Customer + occupancy | rumah, penanggung jawab, effective dates, status |
| User membership | user, tenant, estate/area scope, permission |
| Service subscription/Tariff | rumah/estate, tarif efektif, status layanan |
| Invoice/Payment/Allocation | periode, snapshot, transaksi dan saldo, idempotensi |
| Vehicle/Route/Shift/Assignment | tenant, estate bila relevan, petugas, tanggal, status |
| Manifest stop/Pickup event | assignment, rumah/titik, status, waktu, actor, bukti |
| Control QR | token opaque, titik, status/revocation |
| Ticket/Notification/Audit | scope dan riwayat perubahan |

Jika rute mencakup beberapa estate dalam tenant, scope access melalui assignment + stop yang sah. Jangan memberikan seluruh estate pada petugas. Hindari penghapusan cascade yang menghilangkan invoice/pickup historis. Pertimbangkan indeks untuk filter tenant, estate, periode, tanggal assignment, dan status sesuai query aktual.

## 8. UI dan navigasi

Gunakan satu website `wastepay.id`; autentikasi dan navigasi berdasarkan role, tenant, dan estate. Pertahankan pola URL repo; jangan membuat subdomain per role atau aplikasi baru tanpa kebutuhan. Branding platform WastePay konsisten; identitas mitra/perumahan ditampilkan sebagai konteks workspace, bukan brand aplikasi. Jika perlu tenant/estate switcher, daftar hanya membership yang sah dan selalu validasi ulang di server.

- Superadmin: ringkasan platform, mitra, status layanan, audit.
- Admin/pengelola: dashboard, perumahan/area/rumah, pelanggan, tarif, tagihan, pembayaran sesuai izin, rute dan kartu kontrol, laporan, pengaduan, pengaturan.
- Kasir: tagihan, pembayaran, kuitansi, rekonsiliasi, laporan sesuai izin.
- Driver: tugas hari ini/assignment aktif, detail titik, scan QR/kartu kontrol, status sinkronisasi, ringkasan shift. Tombol besar, minim langkah, tanpa menu billing atau daftar pelanggan.
- Warga: layanan saya, tagihan saya, pembayaran, jadwal/info pickup, pengaduan.

Dashboard pengelola: jumlah rumah aktif, unit layanan, progres pickup periode terpilih, invoice terbit, pembayaran sukses, saldo outstanding, tiket terbuka. Definisikan denominator progres pickup sebagai titik assignment yang diterbitkan; jangan gabungkan angka antar tenant. Gunakan UI existing dan desain responsif, accessible labels, konfirmasi tindakan berisiko, loading/error/empty states. Hindari placeholder yang menyerupai data nyata.

## 9. Urutan implementasi

1. Audit & baseline; inventaris komponen, desain, matriks izin, risiko migrasi.
2. Fondasi tenant/estate scope, RBAC, membership, test isolasi; perbaiki kebocoran sebelum membuka modul.
3. Master data perumahan/rumah dan pengelola; migrasi additive, UI, validation, seed sintetis lokal.
4. Billing periodik, pembayaran, rekonsiliasi, portal tagihan dan integrasi existing.
5. Manifest pickup, driver UI, kartu kontrol/QR, status dan rekap shift.
6. Portal warga, pengaduan, notifikasi dan dashboard/reporting; permission dan data minimization.
7. Hardening, regression test, dokumentasi, review diff. Jika cakupan terlalu besar untuk satu eksekusi, selesaikan vertical slice yang berfungsi dan aman terlebih dahulu, lalu buat backlog konkret tanpa mengklaim fase belum selesai sebagai selesai.

Pada setiap fase: implementasi, test terfokus, review diff, catat hasil. Utamakan perubahan kecil yang dapat dibatalkan. Jangan membuat commit kecuali instruksi repo atau pengguna mengizinkannya.

## 10. Acceptance criteria dan pengujian

Buat fixture sintetis minimal dua tenant (A, B), dua estate dalam tenant A, admin, pengelola satu estate, kasir, driver, dan warga. Sesuaikan dengan runner test existing.

- Admin A tidak dapat membaca/mengubah/export data B melalui URL, body, query, object ID, file, cache, atau API.
- Pengelola estate A1 tidak dapat mengakses A2 jika tidak diberi membership.
- Driver hanya mendapat assigned stops; response API tidak memuat field finansial/PII yang dilarang, termasuk nested object; direct access billing endpoint ditolak.
- Warga hanya melihat invoice, pembayaran, tiket, dan data yang diizinkan miliknya; test pergantian penghuni.
- Generate tagihan dua kali dan secara paralel tidak menghasilkan invoice ganda; perubahan tarif tidak mengubah snapshot invoice lama.
- Duplicate webhook tidak menggandakan pembayaran; signature/nominal/reference tidak valid tidak membuat invoice lunas; transaksi manual auditable.
- Scan QR salah assignment/tenant ditolak; duplicate retry tidak membuat pickup event ganda; transisi status ilegal ditolak; shift terkunci tidak dapat diubah tanpa koreksi sah.
- Dashboard agregat benar dan scoped; empty state aman; file/bukti tidak publik tanpa otorisasi yang tepat.
- Notifikasi tidak dikirim ke layanan nyata dari test; log tidak membocorkan credential, token QR, atau data warga yang tidak diperlukan.
- Jalankan lint, typecheck, test, build, dan migration dry-run/local sesuai stack. Jika tooling tidak tersedia, catat command, output ringkas, dan blocker; jangan mengklaim lulus tanpa hasil.
- Verifikasi alur end-to-end minimal: admin membuat perumahan dan rumah → menghasilkan tagihan → warga melihat tagihan sendiri → kasir mencatat pembayaran → admin menerbitkan manifest → driver mencatat pickup → pengelola melihat rekap → warga membuat pengaduan. Jika belum semua dapat dijalankan, laporkan batas dengan jelas.

## 11. Deliverable akhir

Sediakan kode yang benar-benar berubah, migrasi aman bila perlu, test otomatis, dan dokumentasi. Perbarui README/instruksi setup bila relevan; buat `docs/wastepay-perumahan-implementation.md` yang berisi:

- Ringkasan arsitektur aktual dan keputusan desain (termasuk alasan pilihan scope).
- Fitur selesai/sebagian/belum, daftar file penting dan perubahan schema/API.
- Cara menjalankan lokal, konfigurasi env (nama variabel tanpa nilai rahasia), seed data sintetis dan role untuk pengujian.
- Hasil command lint/typecheck/test/build dengan status faktual, baseline failure vs regression.
- Risiko keamanan tersisa, migrasi/backfill/rollback, integrasi yang membutuhkan konfigurasi, dan rekomendasi tahap selanjutnya.
- `git status`/ringkasan diff terakhir tanpa rahasia; nyatakan apakah ada tindakan eksternal (push/merge/deploy: tidak dilakukan).

Jangan menyatakan "production ready" bila isolasi tenant, billing, pickup, atau test kritis belum terverifikasi. Prioritaskan keamanan data, keandalan transaksi, kesederhanaan operasional, dan kompatibilitas dengan WastePay existing.

**Mulai sekarang: audit repo yang sedang terbuka, tulis rencana berdasarkan kode aktual, lalu kerjakan perubahan yang aman secara langsung dan verifikasi hasilnya. Jangan berhenti pada proposal.**
