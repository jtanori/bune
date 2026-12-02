import { NextResponse } from "next/server";
import postgres from "postgres";

export const dynamic = "force-dynamic";

type CheckState = "ok" | "fail" | "not_configured";

// Readiness: real connectivity to required infrastructure.
// States are explicit per the spec: ok / not_configured / fail.
export async function GET() {
  const checks: Record<string, CheckState> = {};
  let ready = true;

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    checks.database = "not_configured";
    ready = false;
  } else {
    try {
      const sql = postgres(dbUrl, { max: 1, connect_timeout: 3 });
      await sql`select 1`;
      await sql.end();
      checks.database = "ok";
    } catch {
      checks.database = "fail";
      ready = false;
    }
  }

  return NextResponse.json(
    { status: ready ? "ready" : "not_ready", checks, timestamp: new Date().toISOString() },
    { status: ready ? 200 : 503 },
  );
}
