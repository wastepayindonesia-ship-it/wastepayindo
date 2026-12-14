import type { NextConfig } from "next";
import { lstatSync, readdirSync } from "node:fs";
import path from "node:path";
import { configuredAppMode, DEMO_PAGE_PATHS } from './src/lib/demo/mode.mjs';

const isDemoBuild = process.env.WASTEPAY_APP_MODE === 'demo';
if (isDemoBuild && (configuredAppMode() !== 'demo' || process.env.CAPACITOR_BUILD === 'true')) {
  throw new Error('Demo build requires isolated configuration; review environment scopes.');
}

// Build/start fail-closed if legacy uploads are packaged under Next's public
// origin. This checks existence (including empty directories and symlinks), not
// just file names. Standalone packaging, runtime mounts, reverse proxies and CDN
// origins must additionally enforce and verify the same rule independently.
if (process.env.NODE_ENV === "production") {
  try {
    lstatSync(path.join(process.cwd(), "public", "uploads"));
    throw new Error("Unsafe public/uploads origin present; migrate and revoke it before building or starting");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const publicRoot = path.join(process.cwd(), "public");
  const checkPublicTree = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error("Symlink in public origin requires review");
      if (entry.isDirectory()) checkPublicTree(path.join(directory, entry.name));
    }
  };
  let publicExists = true;
  try {
    const publicStat = lstatSync(publicRoot);
    if (publicStat.isSymbolicLink() || !publicStat.isDirectory()) throw new Error("Unsafe public origin");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    publicExists = false;
  }
  if (publicExists) checkPublicTree(publicRoot);
}

const isCapacitorBuild = process.env.CAPACITOR_BUILD === "true";
const isVercelBuild = process.env.VERCEL === "1";

const nextConfig: NextConfig = {
  // This non-secret build marker prevents swapping runtime modes on an artifact
  // built with the other profile's redirects and browser CSP.
  env: { WASTEPAY_BUILD_PROFILE: isDemoBuild ? 'demo' : 'non-demo' },
  // Bound build concurrency on local devices and the existing deployment tier.
  experimental: { cpus: 1, webpackMemoryOptimizations: true },
  // Aktifkan static export hanya saat mem-build bundle APK Android,
  // biarkan default Next.js saat di Vercel, atau standalone untuk Docker/VPS.
  output: isCapacitorBuild ? "export" : isVercelBuild ? undefined : "standalone",
  distDir: isCapacitorBuild ? "out" : undefined,
  trailingSlash: isCapacitorBuild,

  // Arahkan Turbopack ke root project ini (hindari salah deteksi lockfile)
  turbopack: {
    root: process.cwd(),
  },
  // Allow phone testing
  allowedDevOrigins: process.env.WASTEPAY_ALLOWED_DEV_ORIGINS?.split(',').map(host => host.trim()).filter(Boolean) ?? [],

  serverExternalPackages: ["pdfkit", "pg"],

  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "**.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
      {
        protocol: "https",
        hostname: "**.susercontent.com",
      },
      {
        protocol: "https",
        hostname: "**.shopee.co.id",
      },
    ],
  },

  async redirects() {
    if (isDemoBuild) return [];
    return [
      {
        source: "/pembayaran",
        destination: "/tagihan",
        permanent: false,
      },
      {
        source: "/petalapangan",
        destination: "/peta-lapangan",
        permanent: true,
      },
      {
        source: "/jangkauan",
        destination: "/coverage",
        permanent: true,
      },
      {
        source: "/peta-coverage",
        destination: "/coverage",
        permanent: true,
      },
      {
        source: "/apk/UPS-HERU-Petugas-Native.apk",
        destination: "https://github.com/tigaputrasemesta-ctrl/wastepay/releases/download/apk-latest/UPS-HERU-Petugas-Native.apk",
        permanent: false,
      },
      {
        source: "/apk/UPS-HERU-Admin.apk",
        destination: "https://github.com/tigaputrasemesta-ctrl/wastepay/releases/download/apk-latest/UPS-HERU-Admin.apk",
        permanent: false,
      },
      {
        source: "/apk/O2W-Lapangan.apk",
        destination: "https://github.com/tigaputrasemesta-ctrl/wastepay/releases/download/apk-latest/O2W-Lapangan.apk",
        permanent: false,
      },
    ];
  },

  async rewrites() {
    if (isDemoBuild) return {
      beforeFiles: DEMO_PAGE_PATHS.map(source => ({ source, destination: `/demo${source}` })),
      afterFiles: [], fallback: [],
    };
    return {
      // Customer media historically lived under public/uploads. Block before
      // Next's filesystem handler; a proxy/CDN/object origin must independently
      // deny these URLs too. Do not mistake this rewrite for deployment closure.
      beforeFiles: [{ source: "/uploads/:path*", destination: "/api/media/legacy-blocked" }],
      afterFiles: [
        { source: "/followup", destination: "/followup.html" },
        { source: "/alat-kerja", destination: "/followup.html" },
      ],
      fallback: [],
    };
  },

  async headers() {
    const isProd = process.env.NODE_ENV === "production";
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=(self), fullscreen=(self)",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
              "style-src 'self' 'unsafe-inline'",
              isDemoBuild ? "img-src 'self' data:" : "img-src 'self' data: blob: https://images.unsplash.com https://*.unsplash.com https://images.duitku.com https://api.qrserver.com https://*.basemaps.cartocdn.com https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://server.arcgisonline.com https://*.google.com https://*.googleapis.com https://*.gstatic.com https://*.supabase.co https://*.susercontent.com https://*.shopee.co.id https://upsheru.com https://*.upsheru.com https://o2whero.com https://*.o2whero.com https://raw.githubusercontent.com",
              "font-src 'self' data:",
              isDemoBuild ? "connect-src 'self'" : "connect-src 'self' https://sandbox.duitku.com https://passport.duitku.com https://api.qrserver.com https://*.supabase.co https://*.project-osrm.org router.project-osrm.org https://*.tile.openstreetmap.org",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
