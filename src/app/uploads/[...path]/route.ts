import { NextResponse } from "next/server";

// Legacy public upload paths have no reliable resource ownership. Never serve
// them here. Next's beforeFiles rewrite covers its own public filesystem; a
// separately hosted static origin or CDN requires independent revocation.
function denied() {
  return new NextResponse(null, { status: 404, headers: {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  } });
}
export async function GET(_request: Request, _context: { params: Promise<{ path: string[] }> }) { return denied(); }
export async function HEAD(_request: Request, _context: { params: Promise<{ path: string[] }> }) { return denied(); }
