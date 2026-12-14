import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { decryptCredential, encryptCredential } from "@/lib/credential-vault";

const DEFAULT_SHOPEE_GRAPHQL_URL = "https://open-api.affiliate.shopee.co.id/graphql";

export interface ShopeeApiCredentials {
  appId: string;
  appSecret: string;
  source: "tenant_db" | "env";
}

export interface ShopeeOfferProduct {
  itemId: string;
  shopId: string;
  productName: string;
  imageUrl: string;
  priceMin: number;
  priceMax: number;
  sales: number;
  ratingStar: number;
  commissionRate: string;
  commission: number;
  productLink: string;
  offerLink: string;
  shopName: string;
}

function getAppIdKey(tenantId: string): string {
  return `SHOPEE_AFFILIATE_APP_ID_${tenantId}`;
}

function getAppSecretKey(tenantId: string): string {
  return `SHOPEE_AFFILIATE_APP_SECRET_${tenantId}`;
}

export function getShopeeGraphqlEndpoint(): string {
  return process.env.SHOPEE_AFFILIATE_API_URL?.trim() || DEFAULT_SHOPEE_GRAPHQL_URL;
}

export async function getShopeeCredentials(tenantId: string): Promise<ShopeeApiCredentials | null> {
  try {
    const rows = await prisma.pengaturan.findMany({
      where: {
        key: { in: [getAppIdKey(tenantId), getAppSecretKey(tenantId)] },
      },
    });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const rawId = map.get(getAppIdKey(tenantId));
    const rawSecret = map.get(getAppSecretKey(tenantId));
    if (rawId && rawSecret) {
      const appId = rawId.startsWith("enc:") ? decryptCredential(rawId) : rawId;
      const appSecret = rawSecret.startsWith("enc:") ? decryptCredential(rawSecret) : rawSecret;

      if (appId.trim() && appSecret.trim()) {
        return {
          appId: appId.trim(),
          appSecret: appSecret.trim(),
          source: "tenant_db",
        };
      }
      // Kredensial terenkripsi gagal didekripsi -> jangan fallback ke ciphertext atau env
      return null;
    }
  } catch {
    // Fallback to pilot env below if applicable
  }

  // Fallback env hanya berlaku untuk tenant pilot agar kredensial platform tidak bocor ke tenant independen
  if (tenantId === "tenant-pilot-upsheru") {
    const envId = process.env.SHOPEE_AFFILIATE_APP_ID?.trim();
    const envSecret = process.env.SHOPEE_AFFILIATE_SECRET?.trim();
    if (envId && envSecret) {
      return { appId: envId, appSecret: envSecret, source: "env" };
    }
  }

  return null;
}

export async function getShopeeCredentialStatus(tenantId: string): Promise<{
  configured: boolean;
  source: "tenant_db" | "env" | null;
  appIdMasked: string | null;
}> {
  const creds = await getShopeeCredentials(tenantId);
  if (!creds) {
    return { configured: false, source: null, appIdMasked: null };
  }
  const masked =
    creds.appId.length <= 4
      ? "••••"
      : `${creds.appId.slice(0, 3)}••••${creds.appId.slice(-2)}`;
  return {
    configured: true,
    source: creds.source,
    appIdMasked: masked,
  };
}

export async function saveShopeeCredentials(
  tenantId: string,
  params: { appId: string; appSecret: string }
): Promise<void> {
  const encId = encryptCredential(params.appId.trim());
  const encSecret = encryptCredential(params.appSecret.trim());

  if (!encId || !encId.startsWith("enc:") || !encSecret || !encSecret.startsWith("enc:")) {
    throw new Error("Enkripsi kredensial Shopee gagal; penyimpanan dibatalkan");
  }

  await prisma.$transaction([
    prisma.pengaturan.upsert({
      where: { key: getAppIdKey(tenantId) },
      update: { value: encId, tenantId },
      create: { key: getAppIdKey(tenantId), value: encId, tenantId },
    }),
    prisma.pengaturan.upsert({
      where: { key: getAppSecretKey(tenantId) },
      update: { value: encSecret, tenantId },
      create: { key: getAppSecretKey(tenantId), value: encSecret, tenantId },
    }),
  ]);
}

/**
 * Menghitung header otorisasi resmi Shopee Affiliate Open API:
 * Authorization: SHA256 Credential={AppID}, Timestamp={ts}, Signature={sha256(AppID + ts + payload + Secret)}
 */
export function buildShopeeAuthHeader(
  appId: string,
  appSecret: string,
  payloadStr: string,
  timestampSec = Math.floor(Date.now() / 1000)
): string {
  const factor = `${appId}${timestampSec}${payloadStr}${appSecret}`;
  const signature = crypto.createHash("sha256").update(factor, "utf8").digest("hex");
  return `SHA256 Credential=${appId}, Timestamp=${timestampSec}, Signature=${signature}`;
}

async function executeShopeeGraphql<T = any>(
  credentials: ShopeeApiCredentials,
  query: string,
  variables?: Record<string, unknown>
): Promise<{ ok: boolean; data?: T; error?: string }> {
  const payloadObj = variables ? { query, variables } : { query };
  const payloadStr = JSON.stringify(payloadObj);
  const authHeader = buildShopeeAuthHeader(credentials.appId, credentials.appSecret, payloadStr);

  try {
    const res = await fetch(getShopeeGraphqlEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: payloadStr,
      signal: AbortSignal.timeout(10000),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        error: json?.errors?.[0]?.message || `HTTP ${res.status} dari Shopee Affiliate API`,
      };
    }

    if (json?.errors && Array.isArray(json.errors) && json.errors.length > 0) {
      return {
        ok: false,
        error: json.errors[0]?.message || "Shopee Affiliate GraphQL error",
      };
    }

    return { ok: true, data: json?.data as T };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghubungi Shopee Affiliate API",
    };
  }
}

export async function testShopeeApiConnection(
  credentials: ShopeeApiCredentials
): Promise<{ ok: boolean; error?: string }> {
  const query = `query { productOfferV2(listType: 0, sortType: 2, page: 1, limit: 1) { nodes { itemId productName } } }`;
  const res = await executeShopeeGraphql<{ productOfferV2?: { nodes?: unknown[] } }>(credentials, query);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  return { ok: true };
}

export async function fetchShopeeProductByItemId(
  credentials: ShopeeApiCredentials,
  itemId: string,
  shopId?: string | null
): Promise<{ ok: boolean; product?: ShopeeOfferProduct; error?: string }> {
  if (!/^\d{4,20}$/.test(itemId)) {
    return { ok: false, error: "itemId Shopee tidak valid" };
  }

  const query = `query {
    productOfferV2(itemId: ${itemId}, page: 1, limit: 5) {
      nodes {
        itemId
        shopId
        productName
        imageUrl
        priceMin
        priceMax
        sales
        ratingStar
        commissionRate
        commission
        productLink
        offerLink
        shopName
      }
    }
  }`;

  const res = await executeShopeeGraphql<{ productOfferV2?: { nodes?: any[] } }>(credentials, query);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  const nodes = res.data?.productOfferV2?.nodes || [];
  if (nodes.length === 0) {
    return {
      ok: false,
      error: "Produk tidak ditemukan di program Shopee Affiliate (pastikan produk memiliki komisi affiliate aktif).",
    };
  }

  const matched =
    (shopId ? nodes.find((n) => String(n.shopId) === String(shopId)) : null) || nodes[0];

  return {
    ok: true,
    product: {
      itemId: String(matched.itemId || itemId),
      shopId: String(matched.shopId || shopId || ""),
      productName: String(matched.productName || "").trim(),
      imageUrl: String(matched.imageUrl || "").trim(),
      priceMin: Number(matched.priceMin) || 0,
      priceMax: Number(matched.priceMax) || Number(matched.priceMin) || 0,
      sales: Number(matched.sales) || 0,
      ratingStar: Number(matched.ratingStar) || 0,
      commissionRate: String(matched.commissionRate || ""),
      commission: Number(matched.commission) || 0,
      productLink: String(matched.productLink || ""),
      offerLink: String(matched.offerLink || ""),
      shopName: String(matched.shopName || ""),
    },
  };
}

export async function generateShopeeShortLink(
  credentials: ShopeeApiCredentials,
  originUrl: string,
  subIds: string[] = ["upsheru", "marketplace"]
): Promise<{ ok: boolean; shortLink?: string; error?: string }> {
  const query = `mutation GenerateLink($originUrl: String!, $subIds: [String!]) {
    generateShortLink(input: { originUrl: $originUrl, subIds: $subIds }) {
      shortLink
    }
  }`;

  const res = await executeShopeeGraphql<{ generateShortLink?: { shortLink?: string } }>(
    credentials,
    query,
    { originUrl, subIds }
  );
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  const shortLink = res.data?.generateShortLink?.shortLink?.trim();
  if (!shortLink) {
    return { ok: false, error: "Shopee API tidak mengembalikan shortLink" };
  }
  return { ok: true, shortLink };
}
