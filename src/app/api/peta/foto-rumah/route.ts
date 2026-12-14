import { NextResponse } from "next/server";
import { GET as customerPhoto } from "@/app/api/pelanggan/[id]/foto/route";

export const dynamic = "force-dynamic";

// Compatibility endpoint: never query customers through a global client or
// expose a legacy URL. Reuse the tenant/estate/assignment-authorized handler.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawId = url.searchParams.get("id");
  const id = Number(rawId);
  if (!rawId || !Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID tidak valid" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }
  const image = await customerPhoto(request, { params: Promise.resolve({ id: String(id) }) });
  if (!image.ok) return image;
  if (request.headers.get("accept")?.includes("application/json") || url.searchParams.get("format") === "json") {
    // The client fetches this separately; do not include inline data or PII.
    await image.body?.cancel();
    return NextResponse.json({ success: true, id, foto: `/api/pelanggan/${id}/foto` }, { headers: { "Cache-Control": "private, no-store" } });
  }
  return image;
}
