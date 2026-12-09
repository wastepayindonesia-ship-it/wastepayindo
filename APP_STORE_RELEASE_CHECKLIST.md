# Checklist Rilis Google Play Store & Apple App Store — WastePay Indonesia

Dokumen ini merangkum kesiapan teknis aplikasi web, PWA, dan wrapper Capacitor untuk rilis produksi ke **Google Play Store** (`.aab`) dan **Apple App Store** (`.ipa`), serta kepatuhan kebijakan toko aplikasi.

---

## 1. Kepatuhan Kebijakan Store (Sudah Tersedia di Kode & Live Web)

- **Privacy Policy URL (Wajib Play Store & Apple):** `/privasi` (`https://wastepayindo.vercel.app/privasi`)
  - Menjelaskan izin Lokasi Presisi & Background GPS petugas, Kamera, Notifikasi, serta isolasi multi-tenant dan pembayaran Duitku.
- **Terms of Service URL:** `/syarat-ketentuan` (`https://wastepayindo.vercel.app/syarat-ketentuan`)
- **Account & Data Deletion URL (Wajib Google Play Data Safety & Apple Guideline 5.1.1(v)):** `/hapus-akun` (`https://wastepayindo.vercel.app/hapus-akun`) + API `POST /api/publik/hapus-akun` yang mencatat tiket penghapusan permanen ke tabel `AuditLog`.
- **HTTPS-Only Production Config (`capacitor.config.ts`, `capacitor.admin.config.ts`):**
  - `cleartext: false` dan `allowMixedContent: false` otomatis aktif pada build produksi (`NODE_ENV=production`).
- **PWA / App Store Icon Set:**
  - `public/icons/icon-192x192.png` dan `public/icons/icon-512x512.png` (maskable) terhubung di `src/app/manifest.ts` dengan latar `#131211`.

---

## 2. Pengaturan Variabel Lingkungan Produksi (Vercel / Capacitor)

Pastikan variabel berikut diset sebelum build produksi:

- `NEXT_PUBLIC_BRAND_NAME="WastePay Indonesia"`
- `NEXT_PUBLIC_BRAND_SHORT="WastePay ID"`
- `NEXT_PUBLIC_BRAND_CITY="Indonesia"`
- `NEXT_PUBLIC_BRAND_EMAIL="kontak@wastepayindonesia.com"`
- `NEXT_PUBLIC_BRAND_WHATSAPP="6285353286062"`
- `NEXT_PUBLIC_APP_URL="https://wastepayindo.vercel.app"`
- `CRON_SECRET` — secret acak untuk menjaga `/api/cron/billing` (sudah terdaftar harian di `vercel.json` jam `01:00 UTC` / `08:00 WIB`).
- `DUITKU_MERCHANT_CODE` & `DUITKU_API_KEY` (mode agregator) — atau aktifkan mode *Dedicated Merchant* masing-masing mitra di menu `/pengaturan`.
- `FONNTE_TOKEN` (opsional default platform) atau token WhatsApp khusus per mitra di `/pengaturan`.

---

## 3. Build Android App Bundle (`.aab`) untuk Google Play Store

Project sudah memiliki modul `android/` dengan `@capacitor/cli` dan plugin Background Geolocation, Camera, Preferences, Haptics, Local Notifications, App, Keyboard, SplashScreen.

1. Sinkronkan konfigurasi produksi ke Android:
   ```bash
   NODE_ENV=production APP_TARGET=lapangan CAPACITOR_URL=https://wastepayindo.vercel.app npx cap sync android
   ```
   *(Ganti `APP_TARGET=admin` bila membangun aplikasi terpisah untuk Admin Mitra).*
2. Siapkan keystore rilis (`release.keystore` — **jangan** pakai debug keystore dan simpan `storePassword` / `keyPassword` di `android/keystore.properties` di luar git).
3. Di Google Play Console → **App content**:
   - **Data safety:** Deklarasikan Lokasi (Precise & Background hanya untuk App Petugas saat shift), Foto (Kamera bukti angkut/aduan), Kontak (Nama & No. WhatsApp), dan isi URL Penghapusan Akun: `https://wastepayindo.vercel.app/hapus-akun`.
   - **Background Location Declaration:** Unggah video demo singkat alur petugas membuka `/m/angkut`, mengaktifkan shift GPS, dan notifikasi foreground *"WastePay Lapangan — GPS aktif untuk pemantauan armada"* terlihat di bilah status.
4. Build AAB:
   ```bash
   cd android && ./gradlew bundleRelease
   ```
   Hasil berada di `android/app/build/outputs/bundle/release/app-release.aab`.

---

## 4. Build iOS (`.ipa`) untuk Apple App Store (via macOS / Xcode Cloud)

Folder `ios/` belum dibuat di lingkungan Linux/Android karena membutuhkan Xcode pada macOS. Jalankan langkah berikut pada Mac (atau CI macOS seperti Codemagic / GitHub Actions `macos-14`):

1. Install iOS platform & sinkronkan:
   ```bash
   npm install @capacitor/ios
   npx cap add ios
   NODE_ENV=production APP_TARGET=lapangan CAPACITOR_URL=https://wastepayindo.vercel.app npx cap sync ios
   ```
2. Tambahkan Usage Descriptions wajib di `ios/App/App/Info.plist`:
   - `NSLocationWhenInUseUsageDescription`: *"Digunakan untuk memverifikasi titik penjemputan sampah dan navigasi rute armada."*
   - `NSLocationAlwaysAndWhenInUseUsageDescription`: *"Digunakan selama shift petugas aktif agar estimasi posisi armada tetap akurat saat layar terkunci."*
   - `NSCameraUsageDescription`: *"Digunakan untuk memindai QR tagihan dan mengambil foto bukti pengangkutan sampah."*
   - `NSPhotoLibraryUsageDescription`: *"Digunakan untuk memilih foto bukti pembayaran atau dokumentasi pengaduan kebersihan."*
3. Buka `npx cap open ios`, atur Bundle Identifier (`id.wastepay.lapangan`), Team Signing, dan aktifkan Capability **Background Modes → Location updates**.
4. Archive dan Upload ke App Store Connect. Isi App Privacy dengan URL Kebijakan Privasi & Penghapusan Akun yang sama (`/privasi` & `/hapus-akun`).
