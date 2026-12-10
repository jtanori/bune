#!/usr/bin/env npx tsx
/**
 * Controlled Resend smoke for ISS-127 / #54.
 *
 *   npx tsx scripts/smoke-resend.ts --env-file .env.production --to <address>
 *   npx tsx scripts/smoke-resend.ts --env-file .env.production --dry-run
 *
 * Prints only the provider result id/domain. It never prints the API key,
 * sender address, recipient address, or message body.
 *
 * This is intentionally a one-off operator tool, not a test: a green smoke is
 * provider evidence, and the integration suite already proves the local
 * Mailpit path.
 */
import fs from "node:fs";
import { parseEnvFile } from "./deploy/push-env";
import { resolveEmailTransport } from "../src/modules/email/transport";
import { sendResendEmail } from "../src/modules/email/resend";

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function has(name: string): boolean {
  return process.argv.includes(name);
}

function fail(message: string): never {
  console.error(`[smoke-resend] ${message}`);
  process.exit(1);
}

function domainOf(value: string): string {
  return value.match(/@([A-Za-z0-9.-]+)/)?.[1] ?? "<unknown>";
}

async function main(): Promise<void> {
  const file = argValue("--env-file") ?? ".env.production";
  if (!fs.existsSync(file)) fail(`env file not found: ${file}`);

  const parsed = parseEnvFile(fs.readFileSync(file, "utf8"));
  if (parsed.errors.length > 0)
    fail(`env file could not be parsed (${parsed.errors.length} error(s))`);

  const values = parsed.values;
  const provider = values.EMAIL_PROVIDER?.trim().toLowerCase();
  if (provider !== "resend") fail("EMAIL_PROVIDER must be resend");
  const decision = resolveEmailTransport({
    NODE_ENV: process.env.NODE_ENV,
    EMAIL_PROVIDER: values.EMAIL_PROVIDER,
    RESEND_API_KEY: values.RESEND_API_KEY,
  });
  if (decision.transport !== "resend")
    fail(`transport resolved to ${decision.transport ?? "none"}`);
  if (!values.RESEND_API_KEY?.trim()) fail("RESEND_API_KEY is missing");
  if (!values.EMAIL_FROM?.trim()) fail("EMAIL_FROM is missing");

  const to = argValue("--to") ?? values.CONTACT_EMAIL?.trim();
  if (!to) fail("provide --to or CONTACT_EMAIL");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) fail("recipient is not an email address");

  // The runtime reads these from process.env. Set them before importing the
  // service so the smoke exercises the same selection path as production.
  for (const key of [
    "EMAIL_PROVIDER",
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "EMAIL_REPLY_TO",
    "CONTACT_EMAIL",
  ]) {
    if (values[key] !== undefined) process.env[key] = values[key];
  }

  const summary = {
    provider: "resend",
    toDomain: domainOf(to),
    fromDomain: domainOf(values.EMAIL_FROM),
    dryRun: has("--dry-run"),
  };

  if (has("--dry-run")) {
    console.log(JSON.stringify({ ok: true, ...summary }, null, 2));
    return;
  }

  const stamp = new Date().toISOString();
  try {
    const result = await sendResendEmail(
      {
        to,
        from: values.EMAIL_FROM,
        ...(values.EMAIL_REPLY_TO ? { replyTo: values.EMAIL_REPLY_TO } : {}),
        subject: `Resend smoke ${stamp}`,
        text: `Resend smoke for Commerce Starter at ${stamp}. No action required.`,
        html: `<p>Resend smoke for Commerce Starter at ${stamp}. No action required.</p>`,
        idempotencyKey: `resend-smoke/${stamp}`,
      },
      values.RESEND_API_KEY,
    );
    console.log(
      JSON.stringify(
        {
          ok: result.success,
          ...summary,
          id: result.id,
        },
        null,
        2,
      ),
    );
    if (!result.success) process.exitCode = 1;
  } catch (error) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          ...summary,
          error: error instanceof Error ? error.name : "UnknownError",
          detail: error instanceof Error ? error.message : undefined,
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify({
      ok: false,
      error: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : undefined,
    }),
  );
  process.exitCode = 1;
});
