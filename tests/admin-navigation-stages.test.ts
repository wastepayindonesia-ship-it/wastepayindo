import { describe, it, expect } from "vitest";
import {
  getGroupedAdminMenus,
  getMobilePrimaryTabs,
  isNavHrefActive,
} from "../src/lib/admin-navigation";

describe("Admin Operational Stage Navigation", () => {
  it("groups admin menus into 5 operational stages and hides redundant redirect stubs", () => {
    const groups = getGroupedAdminMenus({ role: "admin", isCore: false });
    expect(groups.map((g) => g.key)).toEqual([
      "tahap_1",
      "tahap_2",
      "tahap_3",
      "tahap_4",
      "tahap_5",
    ]);

    const allKeys = groups.flatMap((g) => g.items.map((i) => i.key));
    expect(allKeys).toContain("dashboard");
    expect(allKeys).toContain("pelanggan");
    expect(allKeys).toContain("rute");
    expect(allKeys).toContain("kendaraan");
    expect(allKeys).toContain("notifikasi");
    expect(allKeys).toContain("tagihan");

    // Redirect stubs already consolidated into parent tabbed pages should be hidden for admin
    expect(allKeys).not.toContain("survei");
    expect(allKeys).not.toContain("jadwal");
    expect(allKeys).not.toContain("transit");
    expect(allKeys).not.toContain("tpa");
    expect(allKeys).not.toContain("pengumuman");
  });

  it("keeps field workflow routes for petugas without exposing admin-only routes", () => {
    const groups = getGroupedAdminMenus({ role: "petugas", isCore: false });
    const keys = groups.flatMap((g) => g.items.map((i) => i.key));

    expect(keys).toContain("peta");
    expect(keys).toContain("survei");
    expect(keys).toContain("jadwal");
    expect(keys).toContain("pengangkutan");
    expect(keys).toContain("tagihan");
    expect(keys).toContain("absensi");
    expect(keys).not.toContain("dashboard");
    expect(keys).not.toContain("pelanggan");
    expect(keys).not.toContain("pengaturan");
    expect(keys).not.toContain("users");
  });

  it("assigns role-safe mobile primary tabs matching proxy permissions", () => {
    const petugasTabs = getMobilePrimaryTabs({ role: "petugas", isCore: false });
    expect(petugasTabs.map((t) => t.id)).toEqual([
      "peta",
      "pengangkutan",
      "tagihan",
      "komplain",
      "absensi",
    ]);

    const kasirTabs = getMobilePrimaryTabs({ role: "kasir", isCore: false });
    expect(kasirTabs.map((t) => t.id)).toEqual([
      "dashboard",
      "peta",
      "tagihan",
      "pickup-insidental",
      "laporan",
    ]);
  });

  it("includes ai-command in Core Control Plane groups and omits tenant routes", () => {
    const coreGroups = getGroupedAdminMenus({ role: "superadmin", isCore: true });
    const coreKeys = coreGroups.flatMap((g) => g.items.map((i) => i.key));

    expect(coreKeys).toContain("dashboard");
    expect(coreKeys).toContain("ai-command");
    expect(coreKeys).toContain("tenants");
    expect(coreKeys).not.toContain("pelanggan");
    expect(coreKeys).not.toContain("tagihan");
  });

  it("matches query-tab navigation URLs cleanly", () => {
    expect(isNavHrefActive("/rute", "/rute?tab=jadwal", "jadwal")).toBe(true);
    expect(isNavHrefActive("/rute", "/rute?tab=jadwal", null)).toBe(false);
    expect(isNavHrefActive("/tagihan", "/tagihan", null)).toBe(true);
    expect(isNavHrefActive("/pelanggan/12", "/pelanggan", null)).toBe(true);
  });
});
