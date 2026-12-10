import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scanSettingsAudit } from "../../scripts/check-settings-audit";

/**
 * The settings audit is now a CI gate (ISS-182, audit procedure category 13).
 * A gate nobody tests is a gate that quietly starts passing for the wrong
 * reason, so these tests pin the two failure modes that matter most:
 *
 *   1. An admin setting read straight from `process.env` in `src/` — the
 *      redeploy trap ADR-034 removed. This is the check that caught G-S08.
 *   2. A variable declared in a template and read nowhere — the ISS-182 defect
 *      class itself.
 *
 * The scan is given a synthetic tree rather than the real one so the assertions
 * describe the *rule*, not today's contents of `src/`.
 */

const REPO_ROOT = path.resolve(__dirname, "../..");

function makeTree(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "settings-audit-"));
  for (const [relative, contents] of Object.entries(files)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, contents);
  }
  return root;
}

const ENV_TEMPLATE = `MODULE_GENERATED_DELIVERABLES=true
EMAIL_FROM=orders@commerce.local
SMTP_HOST=smtp.example.com
`;

describe("settings audit gate (category 13)", () => {
  it("runs against the real repository with no blocking failure", () => {
    const checks = scanSettingsAudit(REPO_ROOT);
    const blocking = checks.filter((c) => c.severity === "block" && c.status === "fail");
    expect(blocking.map((c) => `${c.check}: ${c.detail}`)).toEqual([]);
  });

  it("fails when an admin setting is read straight from process.env", () => {
    const root = makeTree({
      ".env.example": ENV_TEMPLATE,
      "src/config/index.ts": `export const from = process.env.EMAIL_FROM;\n`,
    });

    const check = scanSettingsAudit(root).find(
      (c) => c.check === "settings-no-ambient-admin-reads",
    );
    expect(check?.status).toBe("fail");
    expect(check?.detail).toContain("EMAIL_FROM");
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("passes when the value is read through an injected env map instead", () => {
    const root = makeTree({
      ".env.example": ENV_TEMPLATE,
      // Resolved by the settings layer, which indexes env[definition.envVar].
      "src/config/index.ts": `export const resolve = (env: Record<string, string | undefined>) => env.EMAIL_FROM;\n`,
    });

    const check = scanSettingsAudit(root).find(
      (c) => c.check === "settings-no-ambient-admin-reads",
    );
    expect(check?.status).toBe("pass");
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("fails on a variable declared in a template and read nowhere", () => {
    const root = makeTree({
      ".env.example": `${ENV_TEMPLATE}MYSTERY_TOGGLE=1\n`,
      "src/config/index.ts": `export const x = 1;\n`,
    });

    const check = scanSettingsAudit(root).find((c) => c.check === "settings-no-dead-vars");
    expect(check?.status).toBe("fail");
    expect(check?.detail).toContain("MYSTERY_TOGGLE");
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("reports the classification totals so the matrix can be checked by eye", () => {
    const check = scanSettingsAudit(REPO_ROOT).find((c) => c.check === "settings-classification");
    expect(check?.detail).toMatch(/\d+ secret \/ \d+ config var \/ \d+ admin setting/);
  });

  it("treats a commented-out variable as documented, not as missing", () => {
    // The production template deliberately comments out secrets it must never
    // push; "commented out" is not "undocumented".
    const root = makeTree({
      ".env.example": `# EMAIL_FROM   provision manually in Vercel\n`,
      "src/config/index.ts": `export const resolve = (env: any) => env.EMAIL_FROM;\n`,
    });

    const check = scanSettingsAudit(root).find((c) => c.check === "settings-documented");
    expect(check?.detail).not.toContain("EMAIL_FROM");
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("does not mistake a prose comment for a declaration", () => {
    // "# ISS-129 production setup template." and "# PROD_X because ..." are
    // sentences; the gate must not invent variables from them.
    const root = makeTree({
      ".env.example": [
        "# ISS-129 production setup template.",
        "# PROD_DATABASE_URL_UNPOOLED because preflight reads it",
        "EMAIL_FROM=orders@commerce.local",
        "",
      ].join("\n"),
      "src/config/index.ts": `export const resolve = (env: any) => env.EMAIL_FROM;\n`,
    });

    const check = scanSettingsAudit(root).find((c) => c.check === "settings-no-dead-vars");
    expect(check?.status).toBe("pass");
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("does not treat prose acronyms like CLI and JSON as env declarations", () => {
    const root = makeTree({
      ".env.example": [
        "# CLI reference",
        "# JSON output",
        "EMAIL_FROM=orders@commerce.local",
        "",
      ].join("\n"),
      "src/config/index.ts": `export const resolve = (env: any) => env.EMAIL_FROM;\n`,
    });

    const check = scanSettingsAudit(root).find((c) => c.check === "settings-no-dead-vars");
    expect(check?.status).toBe("pass");
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('counts a keyed lookup such as envValue(env, "NAME") as a real read', () => {
    const root = makeTree({
      ".env.example": `DIRECT_DATABASE_URL=\n`,
      "src/db/urls.ts": `const envValue = (e: any, k: string) => e[k];\nexport const url = envValue(process.env, "DIRECT_DATABASE_URL");\n`,
    });

    const check = scanSettingsAudit(root).find((c) => c.check === "settings-no-dead-vars");
    expect(check?.status).toBe("pass");
    fs.rmSync(root, { recursive: true, force: true });
  });
});
