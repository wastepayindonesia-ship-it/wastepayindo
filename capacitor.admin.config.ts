import type { CapacitorConfig } from "@capacitor/cli";

const isStaticExport = process.env.CAPACITOR_BUILD === "true";
const allowCleartext =
  process.env.NODE_ENV !== "production" && process.env.CAPACITOR_ALLOW_CLEARTEXT === "true";
const brandShort =
  process.env.NEXT_PUBLIC_BRAND_SHORT?.trim() ||
  process.env.NEXT_PUBLIC_BRAND_NAME?.trim() ||
  "WastePay";
const serverUrl =
  process.env.CAPACITOR_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  "https://wastepayindo.vercel.app";

/**
 * Konfigurasi Aplikasi Khusus Admin ({brandShort} Admin)
 * Terpisah dari aplikasi Petugas Lapangan.
 * Memuat Backoffice Dashboard secara native dengan dukungan IndexedDB Offline Caching.
 */
const config: CapacitorConfig = {
  appId: process.env.CAPACITOR_ADMIN_APP_ID?.trim() || "id.wastepay.admin",
  appName: `${brandShort} Admin`,
  webDir: isStaticExport ? "out" : "public",
  server: isStaticExport
    ? {
        androidScheme: "https",
        allowNavigation: [
          "wastepayindo.vercel.app",
          "*.vercel.app",
          "*.wastepay.id",
          "*.supabase.co",
          "upsheru.com",
          "*.upsheru.com",
        ],
      }
    : {
        url: serverUrl,
        cleartext: allowCleartext,
        appStartPath: "/dashboard",
      },
  android: {
    allowMixedContent: allowCleartext,
    useLegacyBridge: true,
  },
  ios: {
    scheme: `${brandShort.replace(/[^a-zA-Z0-9]/g, "")}Admin`,
  },
  plugins: {
    LocalNotifications: {
      iconColor: "#ff5b1f",
    },
    SplashScreen: {
      launchShowDuration: 1800,
      launchAutoHide: true,
      backgroundColor: "#131211",
      showSpinner: false,
    },
  },
};

export default config;
