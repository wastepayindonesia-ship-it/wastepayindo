/**
 * Konfigurasi branding terpusat (single source of truth) untuk deployment white-label.
 * Membaca env NEXT_PUBLIC_BRAND_* agar sinkron di Server Component, Client Component,
 * SEO metadata, manifest, dan invoice tanpa memecahkan kompatibilitas multi-tenant.
 */

export interface BrandConfig {
  isCustomBrand: boolean;
  name: string;
  shortName: string;
  legalName: string;
  unitName: string;
  tagline: string;
  city: string;
  address: string;
  email: string;
  whatsapp: string;
  logoUrl: string;
  productFallbackUrl: string;
  manifestName: string;
  manifestDescription: string;
  titleDefault: string;
  titleTemplate: string;
  description: string;
}

export function getBrandConfig(): BrandConfig {
  const customName = process.env.NEXT_PUBLIC_BRAND_NAME?.trim();
  const isCustomBrand = Boolean(customName);
  const name = customName || "UPS HERU";
  const shortName = process.env.NEXT_PUBLIC_BRAND_SHORT?.trim() || name;
  const city =
    process.env.NEXT_PUBLIC_BRAND_CITY?.trim() ||
    (isCustomBrand ? "Indonesia" : "Kota Depok");
  const tagline =
    process.env.NEXT_PUBLIC_BRAND_TAGLINE?.trim() ||
    (isCustomBrand
      ? "Platform Pengelolaan & Retribusi Sampah Digital"
      : "Unit Pengelolaan & Retribusi Kebersihan (TPS 3R)");
  const email =
    process.env.NEXT_PUBLIC_BRAND_EMAIL?.trim() ||
    process.env.COMPANY_EMAIL?.trim() ||
    (isCustomBrand ? "kontak@wastepayindonesia.com" : "kontak@upsheru.com");
  const address =
    process.env.NEXT_PUBLIC_BRAND_ADDRESS?.trim() ||
    process.env.COMPANY_ADDRESS?.trim() ||
    (isCustomBrand
      ? "Indonesia"
      : "Jl. Kandang Ayam, Kel. Kalibaru, Kec. Cilodong, Kota Depok, Jawa Barat 16414");
  const whatsapp =
    process.env.NEXT_PUBLIC_BRAND_WHATSAPP?.trim() ||
    process.env.COMPANY_WHATSAPP?.trim() ||
    "+62 814-0078-2617";
  const logoUrl =
    process.env.NEXT_PUBLIC_BRAND_LOGO?.trim() ||
    (isCustomBrand ? "/images/wastepay-indonesia-logo.svg" : "/ups-heru-logo.jpg");

  return {
    isCustomBrand,
    name,
    shortName,
    legalName: isCustomBrand ? name : "UPS HERU Kota Depok",
    unitName: tagline,
    tagline,
    city,
    address,
    email,
    whatsapp,
    logoUrl,
    productFallbackUrl: isCustomBrand
      ? "/images/wastepay-indonesia-logo.svg"
      : "/images/upsheru-product-fallback.svg",
    manifestName: isCustomBrand
      ? `${name} - Pengelolaan Sampah Digital`
      : "UPS HERU WastePay - Pengelolaan Sampah Depok",
    manifestDescription: isCustomBrand
      ? `Sistem Pengelolaan Retribusi dan Layanan Angkut Sampah Terpadu ${name}`
      : "Sistem Pengelolaan Retribusi dan Layanan Angkut Sampah Terpadu Kota Depok",
    titleDefault: isCustomBrand
      ? `${name} - Pengelolaan & Retribusi Sampah Digital`
      : "UPS HERU - Pengelolaan & Retribusi Sampah Kota Depok",
    titleTemplate: isCustomBrand ? `%s | ${name}` : "%s | UPS HERU Depok",
    description: isCustomBrand
      ? `Layanan pengelolaan sampah terpadu ${name}: penjemputan terjadwal, pelacakan armada real-time, transparansi tarif retribusi, dan pembayaran digital via QRIS.`
      : "Layanan pengelolaan sampah terpadu Kota Depok: penjemputan terjadwal, pelacakan armada truk sampah real-time, transparansi tarif retribusi, dan pembayaran digital via QRIS.",
  };
}
