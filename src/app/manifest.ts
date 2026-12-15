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
        src: brand.logoUrl,
        sizes: "any",
        type: logoType,
      },
    ],
  };
}
