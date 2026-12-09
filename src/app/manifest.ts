import type { MetadataRoute } from "next";
import { getBrandConfig } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  const brand = getBrandConfig();
  const logoType = brand.logoUrl.endsWith(".svg") ? "image/svg+xml" : "image/jpeg";

  return {
    name: brand.manifestName,
    short_name: brand.shortName,
    description: brand.manifestDescription,
    start_url: "/",
    display: "standalone",
    background_color: "#131211",
    theme_color: brand.isCustomBrand ? "#131211" : "#059669",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: brand.logoUrl,
        sizes: "any",
        type: logoType,
      },
    ],
  };
}
