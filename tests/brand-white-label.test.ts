import { afterEach, describe, expect, it } from "vitest";
import { getBrandConfig } from "../src/lib/brand";
import { resolveTenantByHost } from "../src/lib/tenant/config";
import { SITE_CONFIG, getSiteUrl } from "../src/lib/seo";
import manifest from "../src/app/manifest";
import { companyInfo } from "../src/lib/invoice-format";

describe("White-label branding: WastePay Indonesia", () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it("switches tenant, SEO, manifest, and invoice branding to WastePay Indonesia when NEXT_PUBLIC_BRAND_* is configured", () => {
    process.env.NEXT_PUBLIC_BRAND_NAME = "WastePay Indonesia";
    process.env.NEXT_PUBLIC_BRAND_SHORT = "WastePay ID";
    process.env.NEXT_PUBLIC_BRAND_CITY = "Indonesia";
    process.env.NEXT_PUBLIC_BRAND_TAGLINE = "Platform Pengelolaan & Retribusi Sampah Digital Indonesia";
    process.env.NEXT_PUBLIC_BRAND_EMAIL = "kontak-at-wastepayindonesia-synthetic";
    process.env.NEXT_PUBLIC_BRAND_LOGO = "/images/wastepay-indonesia-logo.svg";
    process.env.NEXT_PUBLIC_PRIMARY_TENANT_HOST = "wastepayindo.vercel.app";
    process.env.PRIMARY_TENANT_HOST = "wastepayindo.vercel.app";
    process.env.NEXT_PUBLIC_APP_URL = "https://wastepayindo.vercel.app";
    process.env.ALLOW_VERCEL_APP_URL = "true";

    const brand = getBrandConfig();
    expect(brand.isCustomBrand).toBe(true);
    expect(brand.name).toBe("WastePay Indonesia");
    expect(brand.logoUrl).toBe("/images/wastepay-indonesia-logo.svg");

    const resolved = resolveTenantByHost("wastepayindo.vercel.app");
    expect(resolved.isValid).toBe(true);
    expect(resolved.isCore).toBe(false);
    expect(resolved.tenant.namaMitra).toBe("WastePay Indonesia");
    expect(resolved.tenant.branding.namaMitra).toBe("WastePay Indonesia");
    expect(resolved.tenant.branding.logoUrl).toBe("/images/wastepay-indonesia-logo.svg");

    expect(SITE_CONFIG.name).toBe("WastePay Indonesia");
    expect(getSiteUrl()).toBe("https://wastepayindo.vercel.app");

    const m = manifest();
    expect(m.name).toBe("WastePay Indonesia - Pengelolaan Sampah Digital");
    expect(m.short_name).toBe("WastePay ID");

    const inv = companyInfo("wastepayindo.vercel.app");
    expect(inv.nama).toBe("WastePay Indonesia");
    expect(inv.email).toBe("kontak-at-wastepayindonesia-synthetic");
  });

  it("uses wastepay.id as the default display brand", () => {
    delete process.env.NEXT_PUBLIC_BRAND_NAME;
    delete process.env.NEXT_PUBLIC_BRAND_SHORT;
    delete process.env.NEXT_PUBLIC_BRAND_LOGO;
    const brand = getBrandConfig();
    expect(brand.name).toBe("wastepay.id");
    expect(brand.shortName).toBe("wastepay.id");
    expect(brand.logoUrl).toBe("/images/wastepay-indonesia-logo.svg");
    expect(manifest().short_name).toBe("wastepay.id");
  });

  it("keeps upsheru.com pilot tenant isolated when explicitly queried", () => {
    process.env.NEXT_PUBLIC_BRAND_NAME = "WastePay Indonesia";
    const pilot = resolveTenantByHost("upsheru.com");
    expect(pilot.isValid).toBe(true);
    expect(pilot.tenant.slug).toBe("upsheru");
    expect(pilot.tenant.branding.namaMitra).toBe("wastepay.id");
    expect(pilot.tenant.branding.logoUrl).toBe("/images/wastepay-indonesia-logo.svg");
    expect(pilot.isCore).toBe(false);
    expect(resolveTenantByHost("wastepay.id").isCore).toBe(true);
  });
});
