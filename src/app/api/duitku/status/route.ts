import { NextResponse } from "next/server";
import {
  isDuitkuEnabled,
  isDuitkuProduction,
  duitkuBaseUrl,
  duitkuCallbackUrl,
} from "@/lib/duitku";
import { requireTenantContext } from "@/lib/tenant";
import { resolveTenantPaymentSettings } from "@/lib/duitku-tenant";

/**
 * GET /api/duitku/status — status konfigurasi gateway untuk halaman Pengaturan.
 *
 * SEC-19: sebelumnya handler ini tidak memakai guard sesi/tenant sama sekali,
 * padahal terdaftar di `API_ROLE_MAP` dengan level 50 (admin). Dua masalah:
 *
 *  1. Siapa pun yang lolos level role global di proxy dapat membaca status
 *     konfigurasi gateway tenant mana pun. Kini wajib `admin` pada tenant aktif.
 *  2. `webhookUrl` dibangun dari header `origin`/`referer`/`host` milik klien.
 *     Header itu dapat dipalsukan, sehingga nilai yang ditampilkan ke admin
 *     (dan disalin ke dashboard Duitku) bisa menunjuk host penyerang — callback
 *     pembayaran lalu diarahkan ke sana. Kini URL diturunkan dari konfigurasi
 *     tenant yang terverifikasi server, bukan dari header.
 *
 * Tidak ada key/credential yang dikembalikan — hanya boolean "sudah diisi".
 */

/** Hanya izinkan skema http/https pada URL yang dikembalikan ke klien. */
function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  // Kredensial gateway bisa per-tenant (TenantPaymentConfig). Bila ada, status
  // yang dilaporkan harus mencerminkan kredensial tenant tersebut, bukan env global.
  const tenantSettings = context.isCore
    ? null
    : await resolveTenantPaymentSettings(context.tenant);

  const merchantCodeSet = Boolean(
    tenantSettings?.gatewayCreds?.merchantCode?.trim() ||
      process.env.DUITKU_MERCHANT_CODE?.trim()
  );
  const apiKeySet = Boolean(
    tenantSettings?.gatewayCreds?.apiKey?.trim() || process.env.DUITKU_API_KEY?.trim()
  );

  const enabled = isDuitkuEnabled(tenantSettings?.gatewayCreds ?? null);

  // URL diturunkan dari konfigurasi tenant terverifikasi (bukan header klien).
  const callbackUrl = safeUrl(duitkuCallbackUrl(context.tenant.primaryDomain));

  return NextResponse.json({
    enabled,
    merchantCodeSet,
    apiKeySet,
    production: isDuitkuProduction(),
    baseUrl: duitkuBaseUrl(),
    callbackUrl,
    // `webhookUrl` dipertahankan demi kompatibilitas UI, tetapi nilainya sama
    // dengan callbackUrl yang terverifikasi — bukan turunan header request.
    webhookUrl: callbackUrl,
    credentialSource: tenantSettings?.gatewayCreds ? "tenant" : "platform",
  });
}
