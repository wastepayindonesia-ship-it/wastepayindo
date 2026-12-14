import { NextResponse } from "next/server";
import { requireMarketplaceAdmin } from "@/lib/marketplace/admin-auth";
import {
  getShopeeCredentials,
  getShopeeCredentialStatus,
  saveShopeeCredentials,
  testShopeeApiConnection,
} from "@/lib/marketplace/shopee-open-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireMarketplaceAdmin(request);
  if (!auth.ok) return auth.response;

  const status = await getShopeeCredentialStatus(auth.tenantId);
  return NextResponse.json({ ok: true, ...status });
}

export async function POST(request: Request) {
  const auth = await requireMarketplaceAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Payload tidak valid" }, { status: 400 });
    }

    const action = body.action === "test" ? "test" : "save";
    const appIdInput = String(body.appId || "").trim();
    const appSecretInput = String(body.appSecret || "").trim();

    if (action === "test") {
      let creds =
        appIdInput && appSecretInput
          ? { appId: appIdInput, appSecret: appSecretInput, source: "tenant_db" as const }
          : await getShopeeCredentials(auth.tenantId);

      if (!creds) {
        return NextResponse.json(
          { ok: false, error: "Masukkan App ID dan App Secret terlebih dahulu" },
          { status: 400 }
        );
      }

      const testRes = await testShopeeApiConnection(creds);
      return NextResponse.json({
        ok: testRes.ok,
        error: testRes.error,
        message: testRes.ok ? "Koneksi Shopee Affiliate Open API berhasil!" : testRes.error,
      });
    }

    if (!appIdInput || !appSecretInput) {
      return NextResponse.json(
        { ok: false, error: "App ID dan App Secret wajib diisi" },
        { status: 400 }
      );
    }

    await saveShopeeCredentials(auth.tenantId, {
      appId: appIdInput,
      appSecret: appSecretInput,
    });

    const testRes = await testShopeeApiConnection({
      appId: appIdInput,
      appSecret: appSecretInput,
      source: "tenant_db",
    });

    const status = await getShopeeCredentialStatus(auth.tenantId);
    return NextResponse.json({
      ok: true,
      testedOk: testRes.ok,
      testError: testRes.error,
      ...status,
    });
  } catch (err) {
    console.error("[POST /api/admin/marketplace/shopee-config] Error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan kredensial Shopee API" },
      { status: 500 }
    );
  }
}
