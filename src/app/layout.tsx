import type { Metadata, Viewport } from "next";
import localFont from 'next/font/local';
import { headers } from "next/headers";
import "./globals.css";
import { resolveTenantByHost, getPrimaryOperationalTenant } from "@/lib/tenant/config";
import { getBrandConfig } from "@/lib/brand";
import { demoCanonicalOrigin } from '@/lib/demo/config';
import { ThemeProvider } from "@/components/ThemeProvider";
import { ToastProvider } from "@/components/Toast";

const inter = localFont({
  src: './fonts/inter-latin.woff2',
  weight: '100 900',
  variable: "--font-inter",
  display: "swap",
});

const jetbrains = localFont({
  src: './fonts/jetbrains-mono-latin.woff2',
  weight: '100 800',
  variable: "--font-jetbrains",
  display: "swap",
});

const urbanist = localFont({
  src: './fonts/urbanist-latin.woff2',
  variable: "--font-urbanist",
  weight: '100 900',
  display: "swap",
});

import { getSiteUrl, SITE_CONFIG } from "@/lib/seo";

async function resolveLayoutTenant() {
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host") || "";
    const ctx = resolveTenantByHost(host);
    if (ctx.isValid || ctx.isCore) return ctx;
  } catch {
    // static / capacitor fallback
  }
  const primaryTenant = getPrimaryOperationalTenant();
  return {
    tenant: primaryTenant,
    isCore: false,
    isPilot: true,
    isValid: true,
    currentHost: primaryTenant.primaryDomain,
    baseUrl: getSiteUrl(),
  };
}

export async function generateViewport(): Promise<Viewport> {
  const ctx = await resolveLayoutTenant();
  return {
    width: "device-width",
    initialScale: 1,
    maximumScale: 5,
    viewportFit: "cover",
    themeColor: ctx.isCore ? "#020617" : "#047857",
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const ctx = await resolveLayoutTenant();
  const baseUrl = ctx.baseUrl || getSiteUrl();
  if (process.env.WASTEPAY_APP_MODE === 'demo') {
    const origin = demoCanonicalOrigin(process.env);
    const defaultBrand = getBrandConfig();
    const brandName = ctx.tenant.branding?.namaMitra || ctx.tenant.namaMitra || defaultBrand.name;
    const brandCity = ctx.tenant.branding?.kota || defaultBrand.city;
    return {
      ...(origin ? { metadataBase: new URL(origin) } : {}),
      title: {
        default: `${brandName} — Layanan Angkut Sampah & Retribusi ${brandCity} (Demo)`,
        template: `%s | ${brandName} (Demo)`,
      },
      description: `Demo interaktif operasional ${brandName} (${brandCity}) menggunakan data simulasi terisolasi.`,
      robots: { index: false, follow: false },
      icons: ctx.tenant.branding?.logoUrl || '/images/wastepay-indonesia-logo.svg',
    };
  }

  if (ctx.isCore) {
    return {
      metadataBase: new URL(baseUrl),
      title: {
        default: "Bersihin — Platform SaaS Pengelolaan Sampah & Retribusi TPS3R",
        template: "%s | Bersihin",
      },
      description:
        "Platform SaaS enterprise pengelolaan sampah, penagihan retribusi QRIS otomatis, aplikasi supir GPS, dan pelaporan ESG untuk TPS3R & pengelola sampah se-Indonesia.",
      alternates: { canonical: "/" },
      openGraph: {
        type: "website",
        locale: "id_ID",
        url: "/",
        siteName: "Bersihin",
        title: "Bersihin — Ekosistem SaaS Pengelolaan Sampah Digital",
        description:
          "Digitalisasi operasional pengangkutan sampah, penagihan QRIS otomatis, dan dashboard akuntansi multi-tenant.",
        images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Bersihin SaaS Platform" }],
      },
      twitter: {
        card: "summary_large_image",
        title: "Bersihin — SaaS Pengelolaan Sampah & Ekonomi Sirkular",
        description:
          "Digitalisasi operasional TPS3R, penagihan WhatsApp QRIS, dan tracking armada GPS.",
      },
      icons: {
        icon: "/images/wastepay-indonesia-logo.svg",
        apple: "/images/wastepay-indonesia-logo.svg",
      },
    };
  }

  const defaultBrand = getBrandConfig();
  const brandName = ctx.tenant.branding?.namaMitra || ctx.tenant.namaMitra || SITE_CONFIG.name;
  const brandCity = ctx.tenant.branding?.kota || defaultBrand.city;
  const brandLogo = ctx.tenant.branding?.logoUrl || defaultBrand.logoUrl;
  const defaultTitle = ctx.isPilot
    ? SITE_CONFIG.titleDefault
    : `${brandName} — Portal Pengelolaan & Retribusi Sampah ${brandCity}`;

  return {
    metadataBase: new URL(baseUrl),
    title: {
      default: defaultTitle,
      template: ctx.isPilot ? SITE_CONFIG.titleTemplate : `%s | ${brandName}`,
    },
    description: ctx.isPilot ? SITE_CONFIG.description : ctx.tenant.branding?.tagline || SITE_CONFIG.description,
    keywords: ctx.isPilot ? SITE_CONFIG.keywords : ["pengelolaan sampah", "retribusi sampah", "QRIS", brandName],
    authors: [{ name: brandName, url: baseUrl }],
    creator: brandName,
    publisher: brandName,
    formatDetection: {
      telephone: true,
      address: true,
      email: false,
    },
    alternates: {
      canonical: "/",
    },
    openGraph: {
      type: "website",
      locale: "id_ID",
      url: "/",
      siteName: brandName,
      title: defaultTitle,
      description: ctx.isPilot ? SITE_CONFIG.description : ctx.tenant.branding?.tagline || SITE_CONFIG.description,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: brandName }],
    },
    twitter: {
      card: "summary_large_image",
      title: defaultTitle,
      description: ctx.isPilot ? SITE_CONFIG.description : ctx.tenant.branding?.tagline || SITE_CONFIG.description,
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    icons: {
      icon: "/favicon.ico",
      apple: brandLogo,
    },
    verification: ctx.isPilot && !defaultBrand.isCustomBrand
      ? { google: "6aINUXOB2lc27VvIC1CK-GOYNUfHE3Y-0Su9xg8gEtI" }
      : undefined,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const ctx = await resolveLayoutTenant();

  return (
    <html
      lang="id"
      data-brand={ctx.isCore ? "o2whero" : "tenant"}
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrains.variable} ${urbanist.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var s = localStorage.getItem('wastepay-theme');
                var d = window.matchMedia('(prefers-color-scheme: dark)').matches;
                if (s === 'dark' || ((!s || s === 'system') && d)) {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
              } catch (_) {}
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100 selection:bg-emerald-700 selection:text-white transition-colors duration-200">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[9999] focus:px-4 focus:py-2.5 focus:bg-emerald-700 focus:text-white focus:rounded-xl focus:font-bold focus:text-sm focus:shadow-lg focus:outline-none"
        >
          Langsung ke konten utama
        </a>
        <ThemeProvider>
          <ToastProvider>
            {children}
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
