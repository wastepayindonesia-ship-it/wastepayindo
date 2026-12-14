import { NextResponse } from "next/server";
import { verifySessionToken } from "@/lib/auth";
import { COOKIE_NAME } from "@/lib/secret";

/**
 * POST /api/auth/mobile-restore
 * Khusus aplikasi Android / APK Lapangan:
 * Me-restore cookie sesi login dari persistent token lokal di perangkat jika
 * WebView kehilangan cookie akibat proses background/sleep oleh sistem Android.
 * Restore tidak memperpanjang masa berlaku token atau mengubah scope sesi.
 */
export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let token = "";
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    } else {
      const body = await request.json().catch(() => ({}));
      token = body?.token?.trim() || "";
    }

    if (!token) {
      return NextResponse.json({ error: "Token tidak ditemukan" }, { status: 400 });
    }

    const sessionUser = await verifySessionToken(token);
    if (!sessionUser) {
      return NextResponse.json(
        { error: "Sesi tidak valid atau telah dicabut. Silakan login kembali." },
        { status: 401 }
      );
    }

    // Restore the verified credential, never re-sign across a revocation or tenant change.
    const response = NextResponse.json({ success: true, user: sessionUser, token }, {
      headers: { "Cache-Control": "private, no-store" },
    });

    const isHttps =
      request.headers.get("x-forwarded-proto") === "https" ||
      request.url.startsWith("https://");

    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax",
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Mobile Restore Error:", error);
    return NextResponse.json({ error: "Gagal memulihkan sesi mobile" }, { status: 500 });
  }
}
