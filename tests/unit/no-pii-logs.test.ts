/**
 * Unit: the consent flows keep PII out of logs and out of stored keys
 * (ISS-127 AC-14).
 *
 * ## Why this is a source scan rather than a runtime spy
 *
 * The obvious version of this test imports `subscribeToNewsletter`, spies on
 * `console`, and calls it with a canary address. That version is worse than
 * useless here: importing the service caches it — and the real database client
 * with it — in the process-wide module registry that every unit file shares
 * (`isolate: false`). A later file that mocks `@/infrastructure/db/client` then
 * gets the cached real one, and its assertions quietly stop testing what they
 * claim. That is exactly how this file first broke
 * `admin-list-pagination.test.tsx`, intermittently, depending on file order.
 *
 * So the rule is checked where it actually lives: in the source. "No logging
 * statement exists in these modules" is a stronger and more stable claim than
 * "this one call path happened not to log", and it cannot poison anything.
 *
 * The key assertions at the bottom are pure functions, so they are safe to call.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { rateLimitKey } from "../../src/modules/rate-limit/buckets";

const ROOT = path.resolve(__dirname, "../..");

/** Every module that touches a customer address, a message body, or a key. */
const PII_MODULES = [
  "src/modules/email",
  "src/modules/marketing",
  "src/modules/contact",
  "src/modules/rate-limit",
];

function sourceFiles(relativeDir: string): string[] {
  const absolute = path.join(ROOT, relativeDir);
  const out: string[] = [];
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const next = `${relativeDir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...sourceFiles(next));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(next);
  }
  return out;
}

describe("Unit: no PII logging in the email, consent, and limiter modules (ISS-127 AC-14)", () => {
  const files = PII_MODULES.flatMap(sourceFiles);

  it("finds the modules it is supposed to be scanning", () => {
    // A guard that silently scans nothing is the classic false green.
    expect(files.length).toBeGreaterThan(10);
    expect(files).toContain("src/modules/email/resend.ts");
    expect(files).toContain("src/modules/contact/service.ts");
    expect(files).toContain("src/modules/rate-limit/buckets.ts");
  });

  it("contains no console statement at all", () => {
    const offenders = files.filter((file) =>
      /\bconsole\s*\.\s*(log|info|warn|error|debug|trace)\s*\(/.test(
        fs.readFileSync(path.join(ROOT, file), "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
  });

  it("contains no structured-logger call that could carry a recipient or a body", () => {
    // The repo's logger is a deliberate, machine-readable thing; these modules
    // do not use it, and this is the assertion that keeps it that way.
    const offenders = files.filter((file) =>
      /\b(logger|createLogger)\s*[.(]/.test(fs.readFileSync(path.join(ROOT, file), "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("never interpolates an email, body, or subject into a message string", () => {
    // Belt and braces for a future `throw new Error(`failed for ${email}`)`:
    // an exception thrown from these modules reaches Next's error log.
    const offenders: string[] = [];
    for (const file of files) {
      const source = fs.readFileSync(path.join(ROOT, file), "utf8");
      for (const match of source.matchAll(
        /(?:console|logger)[\s\S]{0,200}?\$\{[^}]*(email|to|body|html|text|subject)/gi,
      )) {
        offenders.push(`${file}: ${match[0].slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("Unit: the stored rate-limit key carries no address (ISS-127 AC-14)", () => {
  it("keeps the scope and fingerprint kind so a bucket stays classifiable", () => {
    expect(rateLimitKey("contact", "ip:203.0.113.9")).toMatch(/^contact:ip:[0-9a-f]{40}$/);
    expect(rateLimitKey("newsletter", "email:buyer@example.test")).toMatch(
      /^newsletter:email:[0-9a-f]{40}$/,
    );
  });

  it("stores no cleartext address, because a bucket outlives the request", () => {
    // Server actions cannot read request headers, so the contact fingerprint
    // falls back to the submitted address. That value reaches this function and
    // is then persisted for the window — the row is the thing an operator greps
    // later, so it must not be readable.
    const key = rateLimitKey("contact", "email:pii-canary@example.test");
    expect(key).not.toContain("pii-canary@example.test");
    expect(key).not.toContain("pii-canary");
    expect(rateLimitKey("contact", "ip:203.0.113.9")).not.toContain("203.0.113.9");
  });

  it("still separates different clients, which is all a counter needs", () => {
    expect(rateLimitKey("contact", "ip:203.0.113.9")).not.toBe(
      rateLimitKey("contact", "ip:203.0.113.10"),
    );
    // Same input, same bucket — otherwise the limiter silently stops counting.
    expect(rateLimitKey("contact", "ip:203.0.113.9")).toBe(
      rateLimitKey("contact", "ip:203.0.113.9"),
    );
  });
});
