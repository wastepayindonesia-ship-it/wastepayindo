import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Lightweight readiness & liveness endpoint for Docker/Caddy healthchecks.
 */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      { ok: true, status: "healthy", timestamp: new Date().toISOString() },
      { status: 200 }
    );
  } catch (err) {
    console.error("[Healthcheck] Database check failed:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { ok: false, status: "unhealthy" },
      { status: 503 }
    );
  }
}
