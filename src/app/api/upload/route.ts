import { NextResponse } from "next/server";

// The legacy generic upload had no resource ownership and published every file
// under /uploads. There is no safe way to classify or attach an orphan upload;
// callers must use a resource-bound private upload endpoint instead.
export async function POST() {
  return NextResponse.json({ error: "Upload umum dinonaktifkan; gunakan endpoint media terikat resource." }, {
    status: 410, headers: { "Cache-Control": "no-store" },
  });
}
