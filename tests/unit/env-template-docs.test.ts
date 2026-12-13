import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * ISS-228 — the production template's claims are behaviour, so pin the ones with
 * consequences.
 *
 * This is deliberately not a snapshot of the file. `tests/unit/push-env.test.ts`
 * already owns the structural contract (exactly the manifest's keys, no
 * duplicates, only the safety override non-blank). This file owns the *statements
 * a human relies on when something is broken at 3am*: that a blank CORS list is
 * not "same-origin only", that maintenance does not end by pushing a blank, that
 * the webhooks go down with the API, and that monitoring variables are unread.
 *
 * Every assertion is "the fact is present", never an exact sentence, so the
 * wording can be improved without breaking the guard.
 */

const TEMPLATE = fs.readFileSync(path.resolve(".env.production.example"), "utf8");
const DEV_TEMPLATE = fs.readFileSync(path.resolve(".env.example"), "utf8");

/** Everything from a marker to the next `# ===` section or EOF. */
function section(marker: string): string {
  const start = TEMPLATE.indexOf(marker);
  expect(start, `marker not found: ${marker}`).toBeGreaterThan(-1);
  const rest = TEMPLATE.slice(start);
  const end = rest.indexOf("# ===", 1);
  return end === -1 ? rest : rest.slice(0, end);
}

describe("Unit: .env.production.example documents behaviour, not intentions (ISS-228)", () => {
  it("states the keyless rule as an exact host match, and names the Docker host", () => {
    const llm = section("# --- Optional: AI-generated deliverables");
    expect(llm).toContain("host.docker.internal");
    expect(llm).toContain("exact host match");
    // The failure mode that made the old regex dangerous.
    expect(llm).toContain("localhost@evil.example.com");
    // …and that no key means refusal, not a silent template.
    expect(llm).toMatch(/REFUSED/);
  });

  it("states that stored admin values beat the environment", () => {
    const llm = section("# --- Optional: AI-generated deliverables");
    expect(llm).toMatch(/stored > env > built-in|admin settings wins/);
  });

  it("does not present LLM_ALERT_EMAIL as working alerting", () => {
    const llm = section("# --- Optional: AI-generated deliverables");
    const alertLine = llm.split("\n").findIndex((line) => line.startsWith("LLM_ALERT_EMAIL="));
    expect(alertLine).toBeGreaterThan(-1);
    // The comment block immediately above the key must say it is recorded only.
    const context = llm
      .split("\n")
      .slice(Math.max(0, alertLine - 4), alertLine)
      .join("\n");
    expect(context).toMatch(/No email is sent|Recorded only/);
  });

  /**
   * CodeRabbit #239: the production template told the truth while `.env.example` still
   * said the address "receives the once-per-day cost alert". Fixing one template and
   * leaving the other is the defect, not a documentation nitpick - an operator reading
   * the development template waits for mail that no code sends (#234).
   */
  it("makes the same recorded-only promise in the development template", () => {
    const lines = DEV_TEMPLATE.split("\n");
    const alertLine = lines.findIndex((line) => line.startsWith("LLM_ALERT_EMAIL="));
    expect(alertLine).toBeGreaterThan(-1);
    const context = lines.slice(Math.max(0, alertLine - 6), alertLine).join("\n");
    expect(context).toMatch(/RECORDED ONLY|No email is sent/);
    // The old wording promised delivery outright and must not come back.
    expect(context).not.toMatch(/Address that receives/);
  });

  /**
   * CodeRabbit #239: the end-maintenance command is a live runbook step at 3am.
   * `--force` without `--only` rewrites every nonempty value in the pushed file, and a
   * `sed 's/^MAINTENANCE_MODE=/'` misses the `export MAINTENANCE_MODE=…` form the parser
   * accepts.
   */
  it("narrows the maintenance push to the one variable", () => {
    const command = TEMPLATE.split("\n")
      .filter((line) => line.includes("env:push:vercel") && line.includes("MAINTENANCE_MODE"))
      .join("\n");
    expect(command).not.toBe("");
    // The selection must be exactly one key: `--only MAINTENANCE_MODE,DATABASE_URL` would
    // also contain the substring and let --force overwrite a stale database URL.
    // Trailing backtick/period: the command appears inside a Markdown comment.
    const only = /--only\s+([A-Za-z0-9_,]+)/.exec(command)?.[1];
    expect(only).toBe("MAINTENANCE_MODE");
  });

  it("documents maintenance mode completely enough to run a window", () => {
    const extras = section("# === Vercel-only runtime extras");
    expect(extras).toMatch(/webhooks/i);
    expect(extras).toMatch(/jobs_paused|jobs\/process/);
    // Blank does not clear a remote true; --force does.
    expect(extras).toContain("--force");
    expect(extras).toMatch(/only the literal lowercase "true"/i);
  });

  it("describes a blank CORS list as it actually behaves", () => {
    const extras = section("# === Vercel-only runtime extras");
    // An earlier draft claimed "NO Origin check at all"; the middleware does evaluate
    // Origin, so a blank list denies every browser origin rather than skipping the check.
    expect(extras).not.toMatch(/NO Origin check at all/i);
    expect(extras).not.toMatch(/Blank = same-origin only/i);
    expect(extras).toMatch(/nothing is ever on the list/);
    expect(extras).toMatch(/403/);
    // The positive half: a configured list must contain the deployment's own origin,
    // because same-origin POSTs still send an Origin header.
    expect(extras).toMatch(/MUST include this[\s\S]{0,40}deployment's own origin/);
  });

  it("says /spec needs staff, not an admin Bearer token alone", () => {
    const extras = section("# === Vercel-only runtime extras");
    expect(extras).toMatch(/STAFF/);
    expect(extras).toMatch(/session cookie/);
  });

  it("keeps the object-storage keys together and repeats the storage defaults", () => {
    const storage = section("# Object storage");
    expect(storage).toContain("S3_REGION=");
    expect(storage).toContain("S3_FORCE_PATH_STYLE=");
    expect(storage).toMatch(/us-east-1/);
    expect(storage).toMatch(/Blank behaves as true/i);
    // Moved out of the Vercel-only section: they are not platform-specific.
    expect(section("# === Vercel-only runtime extras")).not.toContain("S3_REGION=");
  });

  it("says the monitoring variables are unread instead of implying observability", () => {
    const monitoring = section("# Optional monitoring/analytics");
    expect(monitoring).toMatch(/NOT read by any runtime code/i);
  });

  it("states that the owner-setup CLI does not load the dotenv file", () => {
    const owner = section("# === Temporary owner bootstrap");
    expect(owner).toMatch(/does not load this file/);
    expect(owner).toMatch(/DATABASE_URL_UNPOOLED/);
    // The shell-sourcing trap, which mangles an unquoted URL containing &.
    expect(owner).toMatch(/source/);
  });

  it("does not declare EMAIL_PROVIDER twice, or as never-pushed", () => {
    // It is assigned in the runtime section and pushed to both stores. The old
    // "never pushed by this script" comment at the bottom said the opposite.
    const assignments = TEMPLATE.match(/^EMAIL_PROVIDER=/gm) ?? [];
    expect(assignments).toHaveLength(1);
    // The old form was a declaration-style line under "never pushed"; prose that
    // names the key is fine, a declaration is not.
    expect(section("# === Never pushed by this script")).not.toMatch(/^# EMAIL_PROVIDER\s{2,}\S/gm);
  });
});
