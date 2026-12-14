import { describe, expect, it } from "vitest";
import { resolveTenantByHost } from "../src/lib/tenant/config";

describe("Tenant Domain Isolation & Misdirection Guard", () => {
  it("resolves o2whero.com and aliases as Core SaaS Hub", () => {
    const o2w = resolveTenantByHost("o2whero.com");
    expect(o2w.isCore).toBe(true);
    expect(o2w.isPilot).toBe(false);
    expect(o2w.isValid).toBe(true);
    expect(o2w.tenant.slug).toBe("o2w-core");

    const wwwO2w = resolveTenantByHost("www.o2whero.com");
    expect(wwwO2w.isCore).toBe(true);
    expect(wwwO2w.isValid).toBe(true);
  });

  it("resolves upsheru.com and aliases as Pilot Tenant Depok", () => {
    const pilot = resolveTenantByHost("upsheru.com");
    expect(pilot.isCore).toBe(false);
    expect(pilot.isPilot).toBe(true);
    expect(pilot.isValid).toBe(true);
    expect(pilot.tenant.slug).toBe("upsheru");

    const wwwPilot = resolveTenantByHost("www.upsheru.com");
    expect(wwwPilot.isPilot).toBe(true);
    expect(wwwPilot.isValid).toBe(true);
  });

  it("marks untrusted / unknown domains with isValid = false (triggers HTTP 421 Misdirected Request)", () => {
    const attacker = resolveTenantByHost("attacker.com");
    expect(attacker.isValid).toBe(false);
    expect(attacker.isCore).toBe(false);
    expect(attacker.isPilot).toBe(false);

    const spoof = resolveTenantByHost("fakeo2whero.com.attacker.com");
    expect(spoof.isValid).toBe(false);

    const phishing = resolveTenantByHost("phishing-upsheru.com");
    expect(phishing.isValid).toBe(false);
  });

  it("resolves mitra-test.vercel.app as independent test tenant", () => {
    const testTenant = resolveTenantByHost("mitra-test.vercel.app");
    expect(testTenant.isValid).toBe(true);
    expect(testTenant.isCore).toBe(false);
    expect(testTenant.isPilot).toBe(false);
    expect(testTenant.tenant.id).toBe("tenant-mitra-test");
    expect(testTenant.tenant.slug).toBe("mitra-test");
    expect(testTenant.tenant.namaMitra).toBe("Mitra Test");
  });

  it("resolves potonglink.com and aliases as independent tenant", () => {
    const potonglink = resolveTenantByHost("potonglink.com");
    expect(potonglink.isValid).toBe(true);
    expect(potonglink.isCore).toBe(false);
    expect(potonglink.isPilot).toBe(false);
    expect(potonglink.tenant.id).toBe("tenant-potonglink");
    expect(potonglink.tenant.slug).toBe("potonglink");
    expect(potonglink.tenant.namaMitra).toBe("PotongLink");

    const wwwPotonglink = resolveTenantByHost("www.potonglink.com");
    expect(wwwPotonglink.isValid).toBe(true);
    expect(wwwPotonglink.tenant.slug).toBe("potonglink");
  });

  it("permits official domains with isValid = true", () => {
    expect(resolveTenantByHost("o2whero.com").isValid).toBe(true);
    expect(resolveTenantByHost("bersihinid.vercel.app").isValid).toBe(true);
    expect(resolveTenantByHost("bersihinid.vercel.app").isCore).toBe(true);
    expect(resolveTenantByHost("bersihinid.vercel.app").isPilot).toBe(false);
    expect(resolveTenantByHost("bersihinid.vercel.app").tenant.namaMitra).toBe("Bersihin");
    expect(resolveTenantByHost("upsheru.com").isValid).toBe(true);
    expect(resolveTenantByHost("mitra-test.vercel.app").isValid).toBe(true);
    expect(resolveTenantByHost("potonglink.com").isValid).toBe(true);
    expect(resolveTenantByHost("localhost:3000").isValid).toBe(true);
  });
});
