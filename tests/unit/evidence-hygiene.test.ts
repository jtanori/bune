import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  isEmptyReviewSection,
  missingProvenanceFields,
  readLegacyAllowlist,
  scanEvidence,
} from "../../scripts/check-evidence-hygiene";
import {
  describeRevision,
  detectRunner,
  renderBundle,
  renderProvenanceHeader,
  stripAnsi,
} from "../../scripts/capture-evidence";

/**
 * ISS-165 unit slice (G-EH01..G-EH04). The checker must actually enforce what
 * `docs/operations/EVIDENCE.md` documents — the previous version advertised a
 * provenance check in a comment and implemented none.
 */

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "evidence-hygiene-"));
}

function write(root: string, rel: string, content: string): void {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
}

const HEADER = renderProvenanceHeader({
  command: "npm run test:unit",
  revision: "abc1234",
  runner: "local",
  date: "2026-12-06T08:00:00.000Z",
  exit: 0,
});

describe("ISS-165: capture-evidence helper", () => {
  it("strips ANSI so a captured bundle cannot reintroduce G-EH01", () => {
    expect(stripAnsi("\u001b[32mPASS\u001b[39m 3 tests")).toBe("PASS 3 tests");
    expect(stripAnsi("no escapes here")).toBe("no escapes here");
  });

  it("records a dirty tree instead of hiding it", () => {
    expect(describeRevision("abc1234", [])).toBe("abc1234");
    expect(describeRevision("abc1234", ["M file.ts", "?? new.ts"])).toBe("abc1234 (+2 dirty)");
  });

  it("detects the runner from the environment", () => {
    const env = (values: Record<string, string>): NodeJS.ProcessEnv =>
      ({ ...values }) as unknown as NodeJS.ProcessEnv;

    expect(detectRunner(env({ GITHUB_RUN_ID: "47600926155" }))).toBe("CI run 47600926155");
    expect(detectRunner(env({ CI: "true" }))).toBe("CI");
    expect(detectRunner(env({ CI_RUNNER: "self-hosted" }))).toBe("self-hosted");
    expect(detectRunner(env({}))).toBe("local");
  });

  it("writes a bundle whose header records the worst exit code", () => {
    const bundle = renderBundle({
      issue: "ISS-167",
      kind: "LOCAL-EVIDENCE",
      revision: "abc1234 (+1 dirty)",
      runner: "sandbox",
      sections: [
        {
          command: "npm run typecheck",
          exitCode: 0,
          output: "ok",
          date: "2026-12-06T08:00:00.000Z",
        },
        {
          command: "npm run test:unit",
          exitCode: 1,
          output: "1 failed",
          date: "2026-12-06T08:01:00.000Z",
        },
      ],
    });

    expect(bundle).toContain("# command: npm run typecheck && npm run test:unit");
    expect(bundle).toContain("# revision: abc1234 (+1 dirty)");
    expect(bundle).toContain("# runner: sandbox");
    expect(bundle).toContain("# exit: 1");
    expect(bundle).toContain("1 failed");
    // Nothing is elided to make it look greener.
    expect(bundle).toContain("ok");
  });
});

describe("ISS-165: evidence hygiene checker", () => {
  it("passes a bundle captured by the helper", () => {
    const root = tempRoot();
    write(
      root,
      "reports/ISS-167-VERIFICATION.md",
      `${HEADER}\n\n# ISS-167 — VERIFICATION\n\nall good\n`,
    );
    const checks = scanEvidence(root);
    expect(checks.every((check) => check.status === "pass")).toBe(true);
  });

  it("blocks ANSI escapes", () => {
    const root = tempRoot();
    write(root, "reports/x.md", `${HEADER}\n\u001b[31mred\u001b[39m\n`);
    const ansi = scanEvidence(root).find((check) => check.check === "evidence-no-ansi");
    expect(ansi?.status).toBe("fail");
    expect(ansi?.severity).toBe("block");
  });

  it("blocks a credential-shaped URL but allows the documented local fixture", () => {
    const root = tempRoot();
    write(
      root,
      "reports/ok.txt",
      "DATABASE_URL=postgres://commerce:commerce@localhost:5434/commerce_bune\n",
    );
    expect(scanEvidence(root).find((c) => c.check === "evidence-no-credentials")?.status).toBe(
      "pass",
    );

    write(
      root,
      "reports/leak.txt",
      "DATABASE_URL=postgres://user:pass@ep-cool-1234.neon.tech/commerce\n",
    );
    const credentials = scanEvidence(root).find((c) => c.check === "evidence-no-credentials");
    expect(credentials?.status).toBe("fail");
    expect(credentials?.detail).toContain("reports/leak.txt");
  });

  it("warns (never fails the gate) when a header is missing", () => {
    const root = tempRoot();
    write(root, "reports/ISS-999-VERIFICATION.md", "# no header\ntext\n");
    const checks = scanEvidence(root);
    const header = checks.find((check) => check.check === "evidence-provenance-header");
    expect(header?.status).toBe("warn");
    expect(header?.severity).toBe("warn");
    expect(header?.detail).toContain("ISS-999-VERIFICATION.md");
    // A warning must not block a release.
    expect(checks.some((check) => check.severity === "block" && check.status === "fail")).toBe(
      false,
    );
  });

  it("honours the legacy allowlist and never exempts itself", () => {
    const root = tempRoot();
    write(
      root,
      "reports/LEGACY-EVIDENCE.md",
      [
        "# legacy",
        "",
        "```text",
        "reports/old-VERIFICATION.md",
        "reports/LEGACY-EVIDENCE.md",
        "```",
      ].join("\n"),
    );
    write(root, "reports/old-VERIFICATION.md", "# pre-standard capture\n");
    write(root, "reports/new-VERIFICATION.md", "# also no header\n");

    expect(readLegacyAllowlist(root).has("reports/old-VERIFICATION.md")).toBe(true);
    expect(readLegacyAllowlist(root).has("reports/LEGACY-EVIDENCE.md")).toBe(false);

    const detail =
      scanEvidence(root).find((c) => c.check === "evidence-provenance-header")?.detail ?? "";
    // The listing follows the pointer text: only the exempt set is silent.
    const listing = detail.split("): ")[1] ?? "";
    expect(listing).toContain("new-VERIFICATION.md");
    expect(listing).not.toContain("old-VERIFICATION.md");
    expect(listing).not.toContain("LEGACY-EVIDENCE.md");
  });

  it("reports the exact header fields that are missing", () => {
    expect(missingProvenanceFields("# command: x\n# exit: 0\n")).toEqual([
      "revision",
      "runner",
      "date",
    ]);
    expect(missingProvenanceFields(HEADER)).toEqual([]);
  });

  it("flags an empty ## Review section as stale scaffolding", () => {
    expect(isEmptyReviewSection(`${HEADER}\n## Review\n\n## Next\nstuff`)).toBe(true);
    expect(isEmptyReviewSection(`${HEADER}\n## Review\n\nReviewed by owner on 2026-12-06.\n`)).toBe(
      false,
    );
    expect(isEmptyReviewSection(`${HEADER}\n## Result\nok\n`)).toBe(false);
  });
});
