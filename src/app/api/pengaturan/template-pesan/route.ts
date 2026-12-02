import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";

async function requireAdminSession(request: Request) {
  const user = await getSession(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasRole(user, "admin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export async function GET(request: Request) {
  const authError = await requireAdminSession(request);
  if (authError) return authError;

  try {
    const recs = await prisma.pengaturan.findMany({
      where: { key: { startsWith: "WA_TEMPLATE_" } },
    });
    const map: Record<string, string> = {};
    for (const r of recs) map[r.key] = r.value;
    return NextResponse.json(map);
  } catch (error) {
    console.error("[Template Pesan GET] Error:", error);
    return NextResponse.json({ error: "Gagal memuat template pesan" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authError = await requireAdminSession(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Payload template tidak valid" }, { status: 400 });
    }

    for (const [key, value] of Object.entries(body)) {
      if (typeof value === "string" && key.startsWith("WA_TEMPLATE_")) {
        await prisma.pengaturan.upsert({
          where: { key },
          update: { value },
          create: { key, value },
        });
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[Template Pesan POST] Error:", error);
    return NextResponse.json({ error: "Gagal menyimpan template pesan" }, { status: 500 });
  }
}
