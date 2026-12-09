import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ISS-127 AC-13/AC-14: the **out-of-scope list is executable**.
 *
 * The issue says, explicitly, do not add: a Postmark (or other) adapter, a
 * provider interface/contract, a console transport, or `List-Unsubscribe`
 * headers. Those are easy to add "helpfully" in a later change, so they are
 * pinned here as a repository scan rather than left to reviewer memory.
 *
 * The scan reads source files only (comments are stripped for the header check,
 * because the template's own documentation names the header it does not send).
 */

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const SRC = path.resolve(process.cwd(), "src");
const sourceFiles = walk(SRC);

function read(file: string): string {
  return fs.readFileSync(file, "utf8");
}

/** Removes `//` and block comments so a comment naming a forbidden thing is not a hit. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function filesContaining(pattern: RegExp): string[] {
  return sourceFiles.filter((file) => pattern.test(read(file)));
}

describe("Unit: email scope guards (ISS-127 AC-13/AC-14)", () => {
  it("has no Postmark, SendGrid, or other provider adapter", () => {
    expect(filesContaining(/\bpostmark\b/i)).toEqual([]);
    expect(filesContaining(/\bsendgrid\b/i)).toEqual([]);
    // Adding one would show up as an extra send* module next to the two
    // transports that exist by decision (ADR-036).
    const senders = fs
      .readdirSync(path.join(SRC, "modules/email"))
      .filter((name) => /^send.*\.ts$/.test(name))
      .sort();
    expect(senders).toEqual([]);
    // The two real transports are exactly resend and mailpit.
    expect(
      fs
        .readdirSync(path.join(SRC, "modules/email"))
        .filter((name) => /^(resend|mailpit|console)\.ts$/.test(name))
        .sort(),
    ).toEqual(["mailpit.ts", "resend.ts"]);
  });

  it("has no console transport", () => {
    expect(
      filesContaining(/\bconsoleTransport\b|\bconsole provider\b|\bsendConsoleEmail\b/i),
    ).toEqual([]);
    // `deliver()` only knows the three selections from the ADR.
    const transport = read(path.join(SRC, "modules/email/transport.ts"));
    expect(transport).toContain('"resend" | "smtp" | "mailpit"');
    expect(transport).not.toMatch(/["']console["']/);
  });

  it("sends no List-Unsubscribe header anywhere", () => {
    // Strip comments: the welcome template documents the absence in prose, and
    // a documentation sentence is not a header.
    const hits = sourceFiles.filter((file) => /list-unsubscribe/i.test(stripComments(read(file))));
    expect(hits).toEqual([]);
  });

  it("has no provider interface/abstraction layer for the transport", () => {
    // The decision is a union type plus two functions (ADR-036: one
    // implementation beats a contract with one adapter). A new
    // `EmailProvider` interface/class would defeat that.
    expect(
      filesContaining(/\binterface\s+EmailProvider\b|\babstract class\s+\w*Provider\b/),
    ).toEqual([]);
    expect(filesContaining(/\bclass\s+ResendProvider\b|\bclass\s+MailpitProvider\b/)).toEqual([]);
  });

  it("never logs a recipient address or a message body", () => {
    // A coarse structural guard: no logger call receives a property named
    // `to`, `email`, `body`, `html`, or `text` from a message object. The
    // release audit performs the wider scan; this catches the obvious mistake
    // while it is still a one-line diff.
    const offenders = sourceFiles.filter((file) => {
      const text = stripComments(read(file));
      return /(?:logger|console)\.[a-z]+\([^)]*\b(options|message|payload)\.(to|body|html|text)\b/.test(
        text,
      );
    });
    expect(offenders).toEqual([]);
  });

  it("keeps the email modules free of any provider SDK dependency", () => {
    // Both transports are plain `fetch` calls: no `resend` npm package, no
    // nodemailer, which is what keeps the transport decision small and
    // auditable.
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8"),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const banned of ["resend", "nodemailer", "postmark", "@sendgrid/mail"]) {
      expect(Object.keys(all), banned).not.toContain(banned);
    }
  });
});
