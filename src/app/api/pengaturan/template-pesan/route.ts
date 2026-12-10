import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenantContext } from "@/lib/tenant";

export const dynamic = "force-dynamic";

function toScopedKey(baseKey: string, tenantId: string, isPilot: boolean): string {
  return isPilot ? baseKey : `${baseKey}__${tenantId}`;
}

export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak memiliki template pesan mitra." }, { status: 403 });
  }

  try {
    const suffix = context.isPilot ? "" : `__${context.tenantId}`;
    const recs = await prisma.pengaturan.findMany({
      where: context.isPilot
        ? { key: { startsWith: "WA_TEMPLATE_" }, NOT: { key: { contains: "__" } } }
        : { key: { startsWith: "WA_TEMPLATE_", endsWith: suffix } },
    });
    const map: Record<string, string> = {};
    for (const r of recs) {
      const cleanKey = suffix && r.key.endsWith(suffix) ? r.key.slice(0, -suffix.length) : r.key;
      map[cleanKey] = r.value;
    }
    return NextResponse.json(map);
  } catch (error) {
    console.error("[Template Pesan GET] Error:", error);
    return NextResponse.json({ error: "Gagal memuat template pesan" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak mengubah template pesan mitra." }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload template tidak valid" }, { status: 400 });
    }

    for (const [key, value] of Object.entries(body)) {
      if (typeof value === "string" && key.startsWith("WA_TEMPLATE_") && !key.includes("__")) {
        const scopedKey = toScopedKey(key, context.tenantId, context.isPilot);
        await prisma.pengaturan.upsert({
          where: { key: scopedKey },
          update: { value, tenantId: context.tenantId },
          create: { key: scopedKey, value, tenantId: context.tenantId },
        });
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[Template Pesan POST] Error:", error);
    return NextResponse.json({ error: "Gagal menyimpan template pesan" }, { status: 500 });
  }
}
