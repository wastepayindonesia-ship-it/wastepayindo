import { prisma } from "@/lib/prisma";
import { decryptCredential } from "@/lib/credential-vault";
import { isDuitkuEnabled } from "@/lib/duitku";
import { getBrandConfig } from "@/lib/brand";
import type { TenantConfig } from "@/lib/tenant/types";

export interface ResolvedTenantPaymentSettings {
  duitkuAktif: boolean;
  gatewayCreds: { merchantCode: string; apiKey: string } | null;
  qrisAdminFee: number;
  vaAdminFee: number;
  ewalletAdminFee: number;
  feeBearerPolicy: string;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountHolder: string | null;
  hasManualBank: boolean;
  whatsappAdmin: string;
}

export async function resolveTenantPaymentSettings(
  tenant: TenantConfig
): Promise<ResolvedTenantPaymentSettings> {
  const brand = getBrandConfig();
  const fallbackWa =
    (tenant.branding?.whatsappKontak || brand.whatsapp || "")
      .replace(/\D/g, "")
      .replace(/^0/, "62") || "";

  let cfg: {
    gatewayMode: string;
    merchantCode: string | null;
    apiKey: string | null;
    feeBearerPolicy: string;
    adminFeeQris: number;
    adminFeeVa: number;
    adminFeeEwallet: number;
    bankName: string | null;
    bankAccountNumber: string | null;
    bankAccountHolder: string | null;
    aktif: boolean;
  } | null = null;

  try {
    cfg = await prisma.tenantPaymentConfig.findUnique({
      where: { tenantId: tenant.id },
      select: {
        gatewayMode: true,
        merchantCode: true,
        apiKey: true,
        feeBearerPolicy: true,
        adminFeeQris: true,
        adminFeeVa: true,
        adminFeeEwallet: true,
        bankName: true,
        bankAccountNumber: true,
        bankAccountHolder: true,
        aktif: true,
      },
    });
  } catch {
    cfg = null;
  }

  let gatewayCreds: { merchantCode: string; apiKey: string } | null = null;
  if (cfg?.aktif && cfg.gatewayMode === "dedicated" && cfg.merchantCode && cfg.apiKey) {
    const decrypted = decryptCredential(cfg.apiKey) || cfg.apiKey;
    if (decrypted) {
      gatewayCreds = {
        merchantCode: cfg.merchantCode.trim(),
        apiKey: decrypted.trim(),
      };
    }
  }

  const feeBearerPolicy = cfg?.feeBearerPolicy || "hybrid";
  const qrisAdminFee =
    feeBearerPolicy === "tenant" ? 0 : Math.max(0, Math.round(cfg?.adminFeeQris ?? 1500));
  const vaAdminFee =
    feeBearerPolicy === "tenant" ? 0 : Math.max(0, Math.round(cfg?.adminFeeVa ?? 3500));
  const ewalletAdminFee =
    feeBearerPolicy === "tenant" ? 0 : Math.max(0, Math.round(cfg?.adminFeeEwallet ?? 2000));

  const bankName = cfg?.bankName?.trim() || null;
  const bankAccountNumber = cfg?.bankAccountNumber?.trim() || null;
  const bankAccountHolder = cfg?.bankAccountHolder?.trim() || null;

  return {
    duitkuAktif: isDuitkuEnabled(gatewayCreds),
    gatewayCreds,
    qrisAdminFee,
    vaAdminFee,
    ewalletAdminFee,
    feeBearerPolicy,
    bankName,
    bankAccountNumber,
    bankAccountHolder,
    hasManualBank: Boolean(bankName && bankAccountNumber && bankAccountHolder),
    whatsappAdmin: fallbackWa,
  };
}
