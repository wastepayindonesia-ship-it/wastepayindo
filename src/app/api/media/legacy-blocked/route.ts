import { NextResponse } from "next/server";

// Fail closed for legacy public uploads. Do not redirect to the original path.
function denied() {
  return new NextResponse(null, { status: 404, headers: {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  } });
}
export function GET() { return denied(); }
export function HEAD() { return denied(); }
