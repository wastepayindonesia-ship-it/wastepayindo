import { beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";

vi.mock("../src/lib/auth", () => ({
  getSession: vi.fn(),
}));

// SEC-19: `requireMarketplaceAdmin` kini memakai role EFEKTIF dari
// TenantMembership, bukan role global sesi. Mock mengembalikan membership aktif
// dengan role yang sama seperti sesi, agar test lama tetap menguji hal yang sama
// sementara test baru dapat mensimulasikan admin yang diturunkan menjadi petugas.
const mockVerifyMembership = vi.hoisted(() => vi.fn());
vi.mock("@/lib/tenant", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/tenant")>("../src/lib/tenant");
  return {
    ...actual,
    verifyUserTenantMembership: (...args: unknown[]) => mockVerifyMembership(...args),
  };
});

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    pengaturan: {
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
    shopeeAffiliateProduct: {
      count: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  },
}));

import { getSession } from "../src/lib/auth";
import { prisma } from "../src/lib/prisma";
import {
  extractShopAndItemFromUrl,
  resolveShopeeLinkSafely,
  validateSafeImageUrl,
  validateShopeeUrl,
} from "../src/lib/marketplace/shopee-url";
import {
  buildShopeeAuthHeader,
  fetchShopeeProductByItemId,
  getShopeeCredentials,
} from "../src/lib/marketplace/shopee-open-api";
import { INITIAL_VERIFIED_PRODUCTS } from "../src/lib/marketplace/catalog";
import { GET as publicProductsGet } from "../src/app/api/marketplace/produk/route";
import { GET as clickGet } from "../src/app/api/marketplace/click/route";
import { GET as adminItemsGet, POST as adminItemsPost } from "../src/app/api/admin/marketplace/items/route";
import { PUT as adminItemPut, DELETE as adminItemDelete } from "../src/app/api/admin/marketplace/items/[id]/route";
import { POST as lookupShopeePost } from "../src/app/api/admin/marketplace/lookup-shopee/route";
import { GET as shopeeConfigGet, POST as shopeeConfigPost } from "../src/app/api/admin/marketplace/shopee-config/route";

describe("Pure Shopee Affiliate Marketplace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    // Default: membership aktif dengan role yang sama seperti sesi.
    mockVerifyMembership.mockImplementation(async (_userId: number, tenantId: string, role: string) => ({
      isMember: true,
      role,
      source: "membership" as const,
      membership: { id: 1, userId: 1, tenantId, role, aktif: true, estateId: null },
    }));
  });

  describe("Shopee URL & Image safety", () => {
    it("accepts valid Shopee product & shortlink URLs and rejects /search or non-Shopee URLs", () => {
      expect(validateShopeeUrl("https://s.shopee.co.id/907B0Fth3a?exp_info=tt_pV3oZrB2").valid).toBe(true);
      expect(validateShopeeUrl("https://shopee.co.id/Tong-Sampah-40L-i.1058906924.24956698925").valid).toBe(true);

      // Rejects /search fallback links
      expect(validateShopeeUrl("https://shopee.co.id/search?keyword=tong+sampah").valid).toBe(false);
      // Rejects non-Shopee / http
      expect(validateShopeeUrl("https://evil.example/phish").valid).toBe(false);
      expect(validateShopeeUrl("http://shopee.co.id/product/1/2").valid).toBe(false);
    });

    it("extracts shopId, itemId, and suggested title even with malformed % in slug", () => {
      const p1 = extractShopAndItemFromUrl(
        "https://shopee.co.id/Tong-Sampah-Injak-40L-i.1058906924.24956698925"
      );
      expect(p1).toEqual({
        shopId: "1058906924",
        itemId: "24956698925",
        suggestedTitle: "Tong Sampah Injak 40L",
        isSearchUrl: false,
      });

      const pMalformed = extractShopAndItemFromUrl(
        "https://shopee.co.id/Diskon-100%-Tong-i.1058906924.24956698925"
      );
      expect(pMalformed.shopId).toBe("1058906924");
      expect(pMalformed.itemId).toBe("24956698925");

      const p2 = extractShopAndItemFromUrl(
        "https://shopee.co.id/opaanlp/1058906924/24956698925?__mobile__=1"
      );
      expect(p2.shopId).toBe("1058906924");
      expect(p2.itemId).toBe("24956698925");
    });

    it("rejects shortlinks redirecting to /search or external hosts", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(null, {
          status: 301,
          headers: { location: "https://shopee.co.id/search?keyword=tong" },
        })
      );
      const searchRedirect = await resolveShopeeLinkSafely("https://s.shopee.co.id/abc123");
      expect(searchRedirect.valid).toBe(false);
      expect(searchRedirect.isSearchUrl).toBe(true);

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://evil.example/redirect" },
        })
      );
      const offShopeeRedirect = await resolveShopeeLinkSafely("https://s.shopee.co.id/xyz999");
      expect(offShopeeRedirect.valid).toBe(false);
    });

    it("validates allowed image URLs and rejects traversal/untrusted hosts", () => {
      expect(validateSafeImageUrl("https://down-id.img.susercontent.com/file/abc.jpg")).toBeTruthy();
      expect(validateSafeImageUrl("/uploads/tenants/upsheru/marketplace/mkt_1.webp")).toBeTruthy();
      expect(validateSafeImageUrl("/uploads/../etc/passwd")).toBeNull();
      expect(validateSafeImageUrl("/uploads//evil.com/x.jpg")).toBeNull();
      expect(validateSafeImageUrl("http://evil.com/a.jpg")).toBeNull();
      expect(validateSafeImageUrl("https://evil.com/a.jpg")).toBeNull();
    });

    it("initial catalog contains only the 2 verified s.shopee.co.id products", () => {
      expect(INITIAL_VERIFIED_PRODUCTS).toHaveLength(2);
      for (const p of INITIAL_VERIFIED_PRODUCTS) {
        expect(validateShopeeUrl(p.affiliateUrl).valid).toBe(true);
        expect(p.affiliateUrl).toContain("s.shopee.co.id");
      }
    });
  });

  describe("Shopee Affiliate Open API SHA-256 signature & GraphQL fetch", () => {
    it("computes exact SHA256 Authorization header matching Shopee Open API spec", () => {
      const appId = "11314392149";
      const secret = "MY_TEST_SECRET";
      const payload = '{"query":"test"}';
      const ts = 1733169000;

      const expectedSig = crypto
        .createHash("sha256")
        .update(`${appId}${ts}${payload}${secret}`, "utf8")
        .digest("hex");

      const header = buildShopeeAuthHeader(appId, secret, payload, ts);
      expect(header).toBe(`SHA256 Credential=${appId}, Timestamp=${ts}, Signature=${expectedSig}`);
    });

    it("fetches product title, image, price, and offerLink via productOfferV2", async () => {
      const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              productOfferV2: {
                nodes: [
                  {
                    itemId: "24956698925",
                    shopId: "1058906924",
                    productName: "Tong Sampah Injak 40L Anti Lalat",
                    imageUrl: "https://down-id.img.susercontent.com/file/id-11134207",
                    priceMin: 58000,
                    priceMax: 65000,
                    sales: 1250,
                    ratingStar: 4.9,
                    commissionRate: "0.08",
                    commission: 4640,
                    productLink: "https://shopee.co.id/product/1058906924/24956698925",
                    offerLink: "https://s.shopee.co.id/907B0Fth3a",
                    shopName: "Official Eco Store",
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

      const res = await fetchShopeeProductByItemId(
        { appId: "11314392149", appSecret: "secret123", source: "tenant_db" },
        "24956698925",
        "1058906924"
      );

      expect(res.ok).toBe(true);
      expect(res.product?.productName).toBe("Tong Sampah Injak 40L Anti Lalat");
      expect(res.product?.imageUrl).toContain("susercontent.com");
      expect(res.product?.offerLink).toBe("https://s.shopee.co.id/907B0Fth3a");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const bodyStr = String(fetchMock.mock.calls[0]?.[1]?.body || "");
      expect(bodyStr).toContain("page: 1");
    });
  });

  describe("Public click tracking & Admin RBAC", () => {
    it("increments clicks atomically and redirects 302 to validated Shopee URL", async () => {
      vi.mocked(prisma.shopeeAffiliateProduct.count).mockResolvedValue(1);
      vi.mocked(prisma.shopeeAffiliateProduct.findFirst).mockResolvedValue({
        id: 1,
        kodeBarang: "TS-01",
        title: "Tong Sampah 40L",
        slug: "tong-sampah-40l",
        description: null,
        imageUrl: "https://images.unsplash.com/photo-1611284446314-60a58ac0deb9",
        affiliateUrl: "https://s.shopee.co.id/907B0Fth3a",
        originalUrl: null,
        shopId: "1058906924",
        itemId: "24956698925",
        shopName: null,
        category: "tempat_sampah",
        price: 58000,
        priceMax: null,
        rating: 4.9,
        salesCount: 100,
        commissionRate: null,
        badge: null,
        isFeatured: true,
        isActive: true,
        clicks: 5,
        sortOrder: 1,
        updatedAt: new Date(),
      } as never);
      vi.mocked(prisma.shopeeAffiliateProduct.findMany).mockResolvedValue([]);
      vi.mocked(prisma.shopeeAffiliateProduct.updateMany).mockResolvedValue({ count: 1 } as never);

      const res = await clickGet(
        new Request("https://upsheru.com/api/marketplace/click?id=1", {
          headers: { host: "upsheru.com" },
        })
      );

      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("https://s.shopee.co.id/907B0Fth3a");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(prisma.shopeeAffiliateProduct.updateMany).toHaveBeenCalledWith({
        where: { id: 1, tenantId: "tenant-pilot-upsheru" },
        data: { clicks: { increment: 1 } },
      });
    });

    it("strips internal clicks/commissionRate from public API and respects unpublished DB rows", async () => {
      vi.mocked(prisma.shopeeAffiliateProduct.count).mockResolvedValue(1);
      vi.mocked(prisma.shopeeAffiliateProduct.findMany)
        .mockResolvedValueOnce([] as never) // category select (all inactive)
        .mockResolvedValueOnce([] as never); // active products

      const emptyRes = await publicProductsGet(
        new Request("https://upsheru.com/api/marketplace/produk", {
          headers: { host: "upsheru.com" },
        })
      );
      expect(emptyRes.status).toBe(200);
      const emptyJson = await emptyRes.json();
      expect(emptyJson.data).toEqual([]);

      vi.mocked(prisma.shopeeAffiliateProduct.findMany)
        .mockResolvedValueOnce([{ category: "tempat_sampah" }] as never)
        .mockResolvedValueOnce([
          {
            id: 10,
            kodeBarang: "TS-01",
            title: "Tong Sampah 40L",
            slug: "tong-sampah-40l",
            description: "Desc",
            imageUrl: "https://images.unsplash.com/photo-1611284446314-60a58ac0deb9",
            affiliateUrl: "https://s.shopee.co.id/907B0Fth3a",
            originalUrl: null,
            shopId: "1058906924",
            itemId: "24956698925",
            shopName: "Eco",
            category: "tempat_sampah",
            price: 58000,
            priceMax: null,
            rating: 4.9,
            salesCount: 20,
            commissionRate: "0.08",
            badge: "Top",
            isFeatured: true,
            isActive: true,
            clicks: 99,
            sortOrder: 1,
            updatedAt: new Date(),
          },
        ] as never);

      const pubRes = await publicProductsGet(
        new Request("https://upsheru.com/api/marketplace/produk", {
          headers: { host: "upsheru.com" },
        })
      );
      expect(pubRes.status).toBe(200);
      const pubJson = await pubRes.json();
      expect(pubJson.data[0]).not.toHaveProperty("clicks");
      expect(pubJson.data[0]).not.toHaveProperty("commissionRate");
    });

    it("isolates env credentials to pilot tenant and rejects corrupted encrypted secrets", async () => {
      vi.stubEnv("SHOPEE_AFFILIATE_APP_ID", "11314392149");
      vi.stubEnv("SHOPEE_AFFILIATE_SECRET", "PILOT_ENV_SECRET");
      vi.mocked(prisma.pengaturan.findMany).mockResolvedValue([]);

      const pilotCreds = await getShopeeCredentials("tenant-pilot-upsheru");
      expect(pilotCreds?.source).toBe("env");

      const otherTenantCreds = await getShopeeCredentials("tenant-mitra-lain");
      expect(otherTenantCreds).toBeNull();

      // Corrupted ciphertext must return null rather than ciphertext string
      vi.mocked(prisma.pengaturan.findMany).mockResolvedValue([
        { key: "SHOPEE_AFFILIATE_APP_ID_tenant-pilot-upsheru", value: "enc:00:00:corrupt" } as never,
        { key: "SHOPEE_AFFILIATE_APP_SECRET_tenant-pilot-upsheru", value: "enc:00:00:corrupt" } as never,
      ]);
      const corruptCreds = await getShopeeCredentials("tenant-pilot-upsheru");
      expect(corruptCreds).toBeNull();
    });

    it("rejects admin with null tenantId and handles tenant-scoped PUT/DELETE", async () => {
      vi.mocked(getSession).mockResolvedValue({
        id: 7,
        email: "orphan-at-upsheru-synthetic",
        nama: "Orphan Admin",
        role: "admin",
        tenantId: null as unknown as string,
      });
      expect(
        (await adminItemsGet(new Request("https://upsheru.com/api/admin/marketplace/items", { headers: { host: "upsheru.com" } }))).status
      ).toBe(403);

      vi.mocked(getSession).mockResolvedValue({
        id: 1,
        email: "admin-at-upsheru-synthetic",
        nama: "Admin",
        role: "admin",
        tenantId: "tenant-pilot-upsheru",
      });
      vi.mocked(prisma.shopeeAffiliateProduct.findFirst)
        .mockResolvedValueOnce({
          id: 1,
          tenantId: "tenant-pilot-upsheru",
          title: "Old Title",
          slug: "old-title",
          kodeBarang: "TS-01",
          description: null,
          imageUrl: "https://down-id.img.susercontent.com/file/old.jpg",
          affiliateUrl: "https://s.shopee.co.id/907B0Fth3a",
          originalUrl: null,
          shopId: null,
          itemId: null,
          shopName: null,
          commissionRate: null,
          category: "tempat_sampah",
          price: 58000,
          priceMax: null,
          rating: null,
          salesCount: null,
          badge: null,
          isFeatured: false,
          isActive: true,
          sortOrder: 1,
        } as never)
        .mockResolvedValueOnce(null) // no duplicate
        .mockResolvedValueOnce({
          id: 1,
          title: "Old Title",
          shopId: "1058906924",
          itemId: "24956698925",
          shopName: "Eco Store",
          commissionRate: "0.08",
          originalUrl: "https://shopee.co.id/product/1058906924/24956698925",
          isActive: true,
        } as never);
      vi.mocked(prisma.shopeeAffiliateProduct.updateMany).mockResolvedValue({ count: 1 } as never);

      const putRes = await adminItemPut(
        new Request("https://upsheru.com/api/admin/marketplace/items/1", {
          method: "PUT",
          headers: { host: "upsheru.com", "content-type": "application/json" },
          body: JSON.stringify({
            shopId: "1058906924",
            itemId: "24956698925",
            shopName: "Eco Store",
            commissionRate: "0.08",
            originalUrl: "https://shopee.co.id/product/1058906924/24956698925",
          }),
        }),
        { params: Promise.resolve({ id: "1" }) }
      );
      expect(putRes.status).toBe(200);
      expect(prisma.shopeeAffiliateProduct.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1, tenantId: "tenant-pilot-upsheru" },
          data: expect.objectContaining({
            shopId: "1058906924",
            itemId: "24956698925",
            shopName: "Eco Store",
            commissionRate: "0.08",
            originalUrl: "https://shopee.co.id/product/1058906924/24956698925",
          }),
        })
      );

      vi.mocked(prisma.shopeeAffiliateProduct.findFirst).mockResolvedValueOnce({
        id: 1,
        tenantId: "tenant-pilot-upsheru",
        title: "Old Title",
      } as never);
      vi.mocked(prisma.shopeeAffiliateProduct.deleteMany).mockResolvedValue({ count: 1 } as never);
      const delRes = await adminItemDelete(
        new Request("https://upsheru.com/api/admin/marketplace/items/1", {
          method: "DELETE",
          headers: { host: "upsheru.com" },
        }),
        { params: Promise.resolve({ id: "1" }) }
      );
      expect(delRes.status).toBe(200);
      expect(prisma.shopeeAffiliateProduct.deleteMany).toHaveBeenCalledWith({
        where: { id: 1, tenantId: "tenant-pilot-upsheru" },
      });
    });

    it("enforces admin RBAC and masks secrets on admin endpoints", async () => {
      vi.mocked(getSession).mockResolvedValue(null);
      expect(
        (await adminItemsGet(new Request("https://upsheru.com/api/admin/marketplace/items", { headers: { host: "upsheru.com" } }))).status
      ).toBe(401);

      vi.mocked(getSession).mockResolvedValue({
        id: 5,
        email: "kasir-at-upsheru-synthetic",
        nama: "Kasir",
        role: "kasir",
        tenantId: "tenant-pilot-upsheru",
      });
      expect(
        (await lookupShopeePost(
          new Request("https://upsheru.com/api/admin/marketplace/lookup-shopee", {
            method: "POST",
            headers: { host: "upsheru.com", "content-type": "application/json" },
            body: JSON.stringify({ url: "https://s.shopee.co.id/907B0Fth3a" }),
          })
        )).status
      ).toBe(403);

      vi.mocked(getSession).mockResolvedValue({
        id: 1,
        email: "admin-at-upsheru-synthetic",
        nama: "Admin",
        role: "admin",
        tenantId: "tenant-pilot-upsheru",
      });
      vi.mocked(prisma.pengaturan.findMany).mockResolvedValue([
        { key: "SHOPEE_AFFILIATE_APP_ID_tenant-pilot-upsheru", value: "11314392149" } as never,
        { key: "SHOPEE_AFFILIATE_APP_SECRET_tenant-pilot-upsheru", value: "SUPER_SECRET_KEY" } as never,
      ]);

      const cfgRes = await shopeeConfigGet(
        new Request("https://upsheru.com/api/admin/marketplace/shopee-config", {
          headers: { host: "upsheru.com" },
        })
      );
      expect(cfgRes.status).toBe(200);
      const cfgJson = await cfgRes.json();
      expect(cfgJson.configured).toBe(true);
      expect(cfgJson.appIdMasked).toBe("113••••49");
      expect(JSON.stringify(cfgJson)).not.toContain("SUPER_SECRET_KEY");

      // Rejects /search links on admin item creation
      const badCreate = await adminItemsPost(
        new Request("https://upsheru.com/api/admin/marketplace/items", {
          method: "POST",
          headers: { host: "upsheru.com", "content-type": "application/json" },
          body: JSON.stringify({
            title: "Tong Sampah",
            affiliateUrl: "https://shopee.co.id/search?keyword=tong",
            imageUrl: "https://down-id.img.susercontent.com/file/abc.jpg",
          }),
        })
      );
      expect(badCreate.status).toBe(400);

      // Missing credentials validation on save
      const badSaveCfg = await shopeeConfigPost(
        new Request("https://upsheru.com/api/admin/marketplace/shopee-config", {
          method: "POST",
          headers: { host: "upsheru.com", "content-type": "application/json" },
          body: JSON.stringify({ action: "save", appId: "", appSecret: "" }),
        })
      );
      expect(badSaveCfg.status).toBe(400);
    });
  });
});
