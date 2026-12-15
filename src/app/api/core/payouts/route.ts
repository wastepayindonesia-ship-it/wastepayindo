import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { configuredAppMode } from "@/lib/demo/mode.mjs";
import { corePrisma } from "@/lib/db/clients";
import { prisma } from "@/lib/prisma";
import { getTenantFromRequest, requireTenantContext } from "@/lib/tenant";
import { withTenantRequest } from "@/lib/tenant/authorized-request";
import { withAuthorizedTenant } from "@/lib/tenant/rls-client";
import { CORE_TENANT } from "@/lib/tenant/config";
import {
  listPartnerPayouts,
  PartnerSettlementError,
  processPartnerPayout,
  requestPartnerPayout,
  type SettlementActor,
} from "@/lib/server/partner-settlement";

type ResolvedSettlementAccess =
  | { kind: "superadmin"; actor: SettlementActor }
  | { kind: "tenant_admin"; request: Request }
  | { kind: "error"; response: NextResponse };

async function resolveSettlementAccess(
  request: Request,
  opts: { superadminOnly?: boolean } = {}
): Promise<ResolvedSettlementAccess> {
  const session = await getSession(request);
  if (!session) {
    return {
      kind: "error",
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  if (session.role === "superadmin") {
    const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
    const tenantResolution = await getTenantFromRequest(request);
    if (!tenantResolution.isValid) {
      return {
        kind: "error",
        response: NextResponse.json(
          { error: `Host '${rawHost || "-"}' tidak terdaftar pada WastePay.` },
          { status: 404 }
        ),
      };
    }

    const isDemo = configuredAppMode() === "demo";
    const isCoreHost = tenantResolution.isCore;
    if (!isCoreHost && !isDemo) {
      return {
        kind: "error",
        response: NextResponse.json(
          { error: "Forbidden: Settlement platform hanya dapat diakses dari portal pusat." },
          { status: 403 }
        ),
      };
    }

    if (session.tenantId !== CORE_TENANT.id) {
      return {
        kind: "error",
        response: NextResponse.json(
          { error: "Forbidden: Sesi superadmin harus terikat ke tenant platform." },
          { status: 403 }
        ),
      };
    }

    return {
      kind: "superadmin",
      actor: {
        userId: session.id,
        role: "superadmin",
        tenantId: CORE_TENANT.id,
        isCore: true,
      },
    };
  }

  if (opts.superadminOnly) {
    return {
      kind: "error",
      response: NextResponse.json(
        { error: "Forbidden: Hanya superadmin platform yang dapat menyetujui atau mencairkan settlement." },
        { status: 403 }
      ),
    };
  }

  return { kind: "tenant_admin", request };
}

function handleSettlementError(error: unknown, fallbackMessage: string) {
  if (error instanceof PartnerSettlementError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("Partner settlement error:", error);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    const access = await resolveSettlementAccess(request);
    if (access.kind === "error") return access.response;

    const { searchParams } = new URL(request.url);
    const tenantIdFilter = searchParams.get("tenantId");

    if (access.kind === "superadmin") {
      if (configuredAppMode() === "demo") {
        const data = await listPartnerPayouts(prisma, access.actor, tenantIdFilter);
        return NextResponse.json({ success: true, ...data });
      }
      if (tenantIdFilter && tenantIdFilter !== "all") {
        const data = await withAuthorizedTenant(
          { tenantId: tenantIdFilter, actorId: access.actor.userId, actorRole: "superadmin" },
          (tx) => listPartnerPayouts(tx, access.actor, tenantIdFilter),
          corePrisma
        );
        return NextResponse.json({ success: true, ...data });
      }
      const partnerTenants = await corePrisma.tenant.findMany({
        where: { id: { not: CORE_TENANT.id } },
        select: { id: true },
      });
      const allPayouts: unknown[] = [];
      const summaries: Record<string, unknown> = {};
      for (const partner of partnerTenants) {
        const perTenant = await withAuthorizedTenant(
          { tenantId: partner.id, actorId: access.actor.userId, actorRole: "superadmin" },
          (tx) => listPartnerPayouts(tx, access.actor, partner.id),
          corePrisma
        );
        allPayouts.push(...perTenant.payouts);
        summaries[partner.id] = perTenant.summaries[partner.id];
      }
      return NextResponse.json({ success: true, payouts: allPayouts, summaries });
    }

    const result = await withTenantRequest(access.request, "admin", async (tx, context) =>
      listPartnerPayouts(
        tx,
        {
          userId: context.user.id,
          role: context.role,
          tenantId: context.tenantId,
          isCore: context.isCore,
        },
        context.tenantId
      )
    );
    if (!result.ok) return result.response;
    return NextResponse.json({ success: true, ...result.data });
  } catch (error) {
    return handleSettlementError(error, "Gagal memuat data settlement mitra");
  }
}

export async function POST(request: Request) {
  try {
    const access = await resolveSettlementAccess(request);
    if (access.kind === "error") return access.response;

    const body = await request.json();

    if (access.kind === "superadmin") {
      const targetTenantId = String(body?.tenantId || "").trim();
      const input = {
        tenantId: targetTenantId,
        totalNominal: Number(body?.totalNominal),
        biayaTransfer: body?.biayaTransfer === undefined || body?.biayaTransfer === "" ? 0 : Number(body.biayaTransfer),
        bankTujuan: body?.bankTujuan,
        rekeningTujuan: body?.rekeningTujuan,
        namaPenerima: body?.namaPenerima,
        catatan: body?.catatan,
        idempotencyKey: body?.idempotencyKey,
      };
      const result =
        configuredAppMode() === "demo" || !targetTenantId
          ? await requestPartnerPayout(prisma, access.actor, input)
          : await withAuthorizedTenant(
              { tenantId: targetTenantId, actorId: access.actor.userId, actorRole: "superadmin" },
              (tx) => requestPartnerPayout(tx, access.actor, input),
              corePrisma
            );
      if (!result) {
        return NextResponse.json({ error: "Gagal mengajukan settlement mitra" }, { status: 500 });
      }
      return NextResponse.json({ success: true, ...result }, { status: 201 });
    }

    const tenantCtx = await requireTenantContext(access.request, "admin");
    if (!tenantCtx.success) return tenantCtx.response;

    if (body?.tenantId && String(body.tenantId) !== tenantCtx.context.tenantId) {
      return NextResponse.json(
        { error: "Forbidden: Anda tidak dapat mengajukan settlement untuk tenant lain." },
        { status: 403 }
      );
    }

    const result = await withTenantRequest(access.request, "admin", async (tx, context) =>
      requestPartnerPayout(
        tx,
        {
          userId: context.user.id,
          role: context.role,
          tenantId: context.tenantId,
          isCore: context.isCore,
        },
        {
          tenantId: context.tenantId,
          totalNominal: Number(body?.totalNominal),
          biayaTransfer:
            body?.biayaTransfer === undefined || body?.biayaTransfer === "" ? 0 : Number(body.biayaTransfer),
          bankTujuan: body?.bankTujuan,
          rekeningTujuan: body?.rekeningTujuan,
          namaPenerima: body?.namaPenerima,
          catatan: body?.catatan,
          idempotencyKey: body?.idempotencyKey,
        }
      )
    );

    if (!result.ok) return result.response;
    return NextResponse.json({ success: true, ...result.data }, { status: 201 });
  } catch (error) {
    return handleSettlementError(error, "Gagal mengajukan settlement mitra");
  }
}

export async function PATCH(request: Request) {
  try {
    const access = await resolveSettlementAccess(request, { superadminOnly: true });
    if (access.kind === "error") return access.response;
    if (access.kind !== "superadmin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const payoutId = Number(body?.payoutId);
    const processInput = {
      payoutId,
      action: body?.action,
      catatan: body?.catatan,
      buktiTransfer: body?.buktiTransfer,
    };

    let result;
    if (configuredAppMode() === "demo") {
      result = await processPartnerPayout(prisma, access.actor, processInput);
    } else {
      const targetRow = Number.isSafeInteger(payoutId) && payoutId > 0
        ? await corePrisma.tenantPayout.findUnique({ where: { id: payoutId }, select: { tenantId: true } })
        : null;
      if (!targetRow) {
        return NextResponse.json({ error: "Data settlement mitra tidak ditemukan." }, { status: 404 });
      }
      result = await withAuthorizedTenant(
        { tenantId: targetRow.tenantId, actorId: access.actor.userId, actorRole: "superadmin" },
        (tx) => processPartnerPayout(tx, access.actor, processInput),
        corePrisma
      );
    }

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return handleSettlementError(error, "Gagal memproses pencairan mitra");
  }
}
