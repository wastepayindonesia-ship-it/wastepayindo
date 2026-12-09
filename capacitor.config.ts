import type { CapacitorConfig } from "@capacitor/cli";

const isStaticExport = process.env.CAPACITOR_BUILD === "true";
const appTarget = process.env.APP_TARGET || "lapangan";
const isAdmin = appTarget === "admin";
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
 * Konfigurasi Aplikasi Native (Android Play Store & iOS App Store)
 * Target build dapat diset via variabel env APP_TARGET:
 * - APP_TARGET=lapangan -> Aplikasi Petugas Lapangan (id.wastepay.lapangan, appStartPath: /m)
 * - APP_TARGET=admin    -> Aplikasi Khusus Admin (id.wastepay.admin, appStartPath: /dashboard)
 */
const config: CapacitorConfig = {
  appId:
    process.env.CAPACITOR_APP_ID?.trim() ||
    (isAdmin ? "id.wastepay.admin" : "id.wastepay.lapangan"),
  appName: isAdmin ? `${brandShort} Admin` : `${brandShort} Lapangan`,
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
          "router.project-osrm.org",
          "*.tile.openstreetmap.org",
        ],
      }
    : {
        url: serverUrl,
        cleartext: allowCleartext,
        appStartPath: isAdmin ? "/dashboard" : "/m",
      },
  android: {
    allowMixedContent: allowCleartext,
    useLegacyBridge: true,
  },
  ios: {
    scheme: brandShort.replace(/[^a-zA-Z0-9]/g, ""),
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
