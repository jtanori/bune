import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Liveness: process is up. No dependency checks here by design.
export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "commerce-starter",
    timestamp: new Date().toISOString(),
  });
}
