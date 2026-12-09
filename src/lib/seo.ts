import { resolveTenantByHost } from "@/lib/tenant/config";
import { getBrandConfig } from "@/lib/brand";

/**
 * Konfigurasi & Helper SEO Terpusat Multi-Tenant (O2W Hero & UPS HERU)
 * Memastikan metadata konsisten, canonical URL valid, dan structured data (JSON-LD) sesuai domain aktif.
 */

export function getSiteUrl(host?: string | null): string {
  if (host) {
    return resolveTenantByHost(host).baseUrl;
  }
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    if (process.env.NODE_ENV === "development" && envUrl.includes("localhost")) {
      return envUrl.replace(/\/+$/, "");
    }
    const allowVercel = process.env.ALLOW_VERCEL_APP_URL === "true";
    if ((!envUrl.includes("vercel.app") || allowVercel) && !envUrl.includes("localhost")) {
      return envUrl.replace(/\/+$/, "");
    }
  }
  const brand = getBrandConfig();
  return brand.isCustomBrand ? "https://wastepayindo.vercel.app" : "https://upsheru.com";
}

export const SITE_CONFIG = {
  get name() {
    return getBrandConfig().name;
  },
  get shortName() {
    return getBrandConfig().shortName;
  },
  get legalName() {
    return getBrandConfig().legalName;
  },
  get unitName() {
    return getBrandConfig().unitName;
  },
  get titleDefault() {
    return getBrandConfig().titleDefault;
  },
  get titleTemplate() {
    return getBrandConfig().titleTemplate;
  },
  get description() {
    return getBrandConfig().description;
  },
  get keywords() {
    const b = getBrandConfig();
    if (b.isCustomBrand) {
      return [
        b.name.toLowerCase(),
        "wastepay indonesia",
        "wastepay",
        "pengelolaan sampah digital",
        "retribusi sampah qris",
        "layanan angkut sampah",
        "jemput sampah",
        "bayar iuran sampah online",
        "cek tagihan sampah",
      ];
    }
    return [
      "pengelolaan sampah depok",
      "retribusi sampah depok",
      "tps 3r depok",
      "ups heru",
      "upsheru",
      "wastepay",
      "layanan angkut sampah depok",
      "jemput sampah depok",
      "bayar iuran sampah online",
      "cek tagihan sampah depok",
      "kebersihan cilodong depok",
      "dinas lingkungan hidup depok",
    ];
  },
  get authors() {
    const b = getBrandConfig();
    return [{ name: b.name, url: getSiteUrl() }];
  },
  get creator() {
    return getBrandConfig().legalName;
  },
  get publisher() {
    return getBrandConfig().legalName;
  },
  get telephone() {
    return getBrandConfig().whatsapp;
  },
  get email() {
    return getBrandConfig().email;
  },
  get address() {
    const b = getBrandConfig();
    return {
      streetAddress: b.isCustomBrand ? b.address : "Jl. Kandang Ayam, Kel. Kalibaru",
      addressLocality: b.isCustomBrand ? b.city : "Kec. Cilodong, Kota Depok",
      addressRegion: b.isCustomBrand ? "Indonesia" : "Jawa Barat",
      postalCode: "16414",
      addressCountry: "ID",
    };
  },
  geo: {
    latitude: -6.424838,
    longitude: 106.832667,
  },
  get areaServed() {
    const b = getBrandConfig();
    return {
      name: b.city,
      subdistricts: b.isCustomBrand
        ? ["Indonesia"]
        : ["Cilodong", "Kalibaru", "Sukmajaya", "Pancoran Mas", "Tapos"],
    };
  },
};

/**
 * Schema.org JSON-LD untuk LocalBusiness & WasteManagement Service.
 * Meningkatkan visibilitas Rich Snippet & Google Knowledge Graph lokal Depok.
 */
export function generateLocalBusinessJsonLd() {
  const baseUrl = getSiteUrl();
  const brand = getBrandConfig();
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["LocalBusiness", "RecyclingCenter"],
        "@id": `${baseUrl}/#organization`,
        name: SITE_CONFIG.name,
        legalName: SITE_CONFIG.legalName,
        alternateName: brand.isCustomBrand
          ? [brand.name, brand.shortName]
          : ["UPS HERU Depok", "UPS HERU", "TPS 3R Kalibaru"],
        url: baseUrl,
      logo: `${baseUrl}${brand.logoUrl}`,
        image: `${baseUrl}/opengraph-image`,
        description: SITE_CONFIG.description,
        telephone: SITE_CONFIG.telephone,
        email: SITE_CONFIG.email,
        priceRange: "Rp 40.000 - Rp 250.000",
        address: {
          "@type": "PostalAddress",
          streetAddress: SITE_CONFIG.address.streetAddress,
          addressLocality: SITE_CONFIG.address.addressLocality,
          addressRegion: SITE_CONFIG.address.addressRegion,
          postalCode: SITE_CONFIG.address.postalCode,
          addressCountry: SITE_CONFIG.address.addressCountry,
        },
        geo: {
          "@type": "GeoCoordinates",
          latitude: SITE_CONFIG.geo.latitude,
          longitude: SITE_CONFIG.geo.longitude,
        },
        areaServed: {
          "@type": "AdministrativeArea",
          name: SITE_CONFIG.areaServed.name,
        },
        openingHoursSpecification: [
          {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: [
              "Monday",
              "Tuesday",
              "Wednesday",
              "Thursday",
              "Friday",
              "Saturday",
            ],
            opens: "07:00",
            closes: "17:00",
          },
        ],
        sameAs: [
          "https://wa.me/6281400782617",
        ],
      },
      {
        "@type": "GovernmentService",
        "@id": `${baseUrl}/#service`,
        name: `Layanan Pengelolaan dan Retribusi Sampah ${SITE_CONFIG.areaServed.name}`,
        serviceType: "Waste Collection & Disposal",
        provider: {
          "@id": `${baseUrl}/#organization`,
        },
        areaServed: {
          "@type": "City",
          name: SITE_CONFIG.areaServed.name,
        },
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: `Paket Retribusi Sampah ${SITE_CONFIG.name}`,
          itemListElement: [
            {
              "@type": "Offer",
              itemOffered: {
                "@type": "Service",
                name: "Retribusi Rumah Tangga / Warga",
                description: "Pengangkutan sampah rumah tangga rutin 2-3 kali seminggu.",
              },
            },
            {
              "@type": "Offer",
              itemOffered: {
                "@type": "Service",
                name: "Retribusi Niaga & Toko / UMKM",
                description: "Pengangkutan sampah komersial & ruko harian atau sesuai volume.",
              },
            },
          ],
        },
      },
      {
        "@type": "WebSite",
        "@id": `${baseUrl}/#website`,
        url: baseUrl,
        name: SITE_CONFIG.name,
        description: SITE_CONFIG.description,
        publisher: {
          "@id": `${baseUrl}/#organization`,
        },
        inLanguage: "id-ID",
      },
    ],
  };
}
