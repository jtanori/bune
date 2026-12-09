import { NextResponse } from "next/server";
import postgres from "postgres";
import { postgresJsConnectionString } from "@/infrastructure/db/urls";
import { resolveEmailTransport } from "@/modules/email/transport";
import {
  describeLlmConfigForDiagnostics,
  getLlmConfig,
} from "@/modules/ai-deliverables/llm-config";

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
      const sql = postgres(postgresJsConnectionString(dbUrl), { max: 1, connect_timeout: 3 });
      await sql`select 1`;
      await sql.end();
      checks.database = "ok";
    } catch {
      checks.database = "fail";
      ready = false;
    }
  }

  // Optional integrations are reported but never block readiness. A configured
  // service is `ok`; an absent one is `not_configured`; a contradictory
  // production config is `fail` without taking the whole app out of rotation.
  checks.storage = process.env.S3_ENDPOINT || process.env.S3_BUCKET_NAME ? "ok" : "not_configured";
  const mail = resolveEmailTransport();
  checks.mail = mail.blocked ? "fail" : mail.transport ? "ok" : "not_configured";
  try {
    checks.llm =
      describeLlmConfigForDiagnostics(getLlmConfig()).status === "configured"
        ? "ok"
        : "not_configured";
  } catch {
    checks.llm = "fail";
  }

  return NextResponse.json(
    {
      status: ready ? "ready" : "not_ready",
      checks,
      components: checks,
      timestamp: new Date().toISOString(),
    },
    { status: ready ? 200 : 503 },
  );
}
