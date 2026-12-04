import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

/**
 * ISS-124 AC8 — automated static gate for the role source of truth.
 *
 * The spec (`docs/planning/issues/ISS-124-owner-role-governance-and-bootstrap.md`)
 * asks for a `grep` of `role === "admin"` across server authorization paths and
 * requires every remaining hit to be justified. A manual grep rots: the literal
 * comes back in the next PR and nothing fails. These checks pin that state.
 *
 * Two invariants are enforced:
 *
 * 1. Authority comes from the session/DB, never from a request payload. Roles
 *    resolve through `can`/`isStaff`/`assertStaff` against the row loaded for
 *    the session token; the only role-shaped input in the app is the *target*
 *    role in user management, which is validated before it is written.
 * 2. No hard-coded `role === "admin"` comparison survives outside the few sites
 *    that legitimately name roles. New hits must either use a helper or be
 *    added to the allowlist below with a written reason.
 */

const REPO_ROOT = process.cwd();
const SRC_DIR = path.join(REPO_ROOT, "src");

/** Intentional, documented exceptions: repo-relative path → maximum hits. */
const ADMIN_LITERAL_ALLOWLIST: Record<string, number> = {
  // `isStaff()` — the canonical definition of administrative staff. The
  // literals here *are* the capability boundary, not a call site that should
  // have used a helper.
  "src/modules/auth/permissions.ts": 2,
  // `assertStaff()` — narrows `UserDTO` to `{ role: "admin" | "owner" }` for
  // its callers. A type guard has to name the roles it admits.
  "src/modules/authorization/guards.ts": 1,
  // `validateBookingStatusTransition()` — grants unrestricted authority to
  // admin/owner/system. `system` is not a `UserRole`, so `isStaff()` cannot
  // express this branch by itself.
  "src/modules/booking/state-machine.ts": 1,
};

const FORMDATA_ROLE_ALLOWLIST: Record<string, number> = {
  // `updateUserRoleAction` — the only role-shaped form field in the app. It is
  // the *target* role: validated against the role allowlist and the actor's
  // capabilities by the governance module, and audited. Never authority.
  "src/app/actions/portal.ts": 1,
};

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(fullPath, out);
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      out.push(fullPath);
    }
  }
  return out;
}

/** Drop comment lines so documentation mentions are not counted as code. */
function stripComments(source: string): string {
  return source
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      return !(trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*"));
    })
    .join("\n");
}

function countHits(source: string, pattern: RegExp): number {
  return source.match(pattern)?.length ?? 0;
}

function readRepoFile(...segments: string[]): string {
  return fs.readFileSync(path.join(REPO_ROOT, ...segments), "utf8");
}

describe("Role source-of-truth static guards (ISS-124 AC8)", () => {
  const files = walkSourceFiles(SRC_DIR);

  it("scans a non-trivial number of source files", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("has no hard-coded admin-role literals outside the documented allowlist", () => {
    const pattern = /\brole\s*[!=]==\s*"admin"/g;
    const violations: string[] = [];

    for (const file of files) {
      const rel = path.relative(REPO_ROOT, file).split(path.sep).join("/");
      const hits = countHits(stripComments(fs.readFileSync(file, "utf8")), pattern);
      const allowed = ADMIN_LITERAL_ALLOWLIST[rel] ?? 0;
      if (hits > allowed) {
        violations.push(`${rel}: ${hits} hit(s), allowlisted ${allowed}`);
      }
    }

    expect(
      violations,
      `unintentional hard-coded admin-role checks — use isStaff()/can()/assertStaff(),\n` +
        `or add the file to ADMIN_LITERAL_ALLOWLIST with a justification:\n${violations.join("\n")}`
    ).toEqual([]);
  });

  it("reads a role from formData only in the user-management target-role validation", () => {
    const pattern = /formData\.get\(\s*["']role["']\s*\)/g;
    const violations: string[] = [];

    for (const file of files) {
      const rel = path.relative(REPO_ROOT, file).split(path.sep).join("/");
      const hits = countHits(stripComments(fs.readFileSync(file, "utf8")), pattern);
      const allowed = FORMDATA_ROLE_ALLOWLIST[rel] ?? 0;
      if (hits > allowed) {
        violations.push(`${rel}: ${hits} hit(s), allowlisted ${allowed}`);
      }
    }

    expect(
      violations,
      `role read from a request payload outside target-role validation:\n${violations.join("\n")}`
    ).toEqual([]);
  });

  it("keeps registration customer-only: no role is reachable from the request", () => {
    const route = readRepoFile("src", "app", "api", "v1", "auth", "register", "route.ts");

    // The public schema accepts credentials only — a `role` key here would be
    // a privilege-escalation vector.
    const schema = route.match(/const RegisterSchema = z\.object\(\{([\s\S]*?)\}\);/);
    expect(schema, "RegisterSchema not found in the register route").toBeTruthy();
    expect(schema?.[1]).not.toMatch(/\brole\b/);
    expect(route).not.toMatch(/input\.role/);

    // The route must go through the customer-only helper, never the general
    // registration function that accepts an explicit role.
    expect(route).toMatch(/registerCustomerAccount\(/);
    expect(route).not.toMatch(/registerUser\(/);

    // The session helper hard-codes the role it writes.
    const authSession = readRepoFile("src", "modules", "identity", "auth-session.ts");
    expect(authSession).toMatch(/role:\s*"customer"/);
  });

  it("keeps the registration input type from widening to privileged roles", () => {
    const service = readRepoFile("src", "modules", "identity", "service.ts");
    const registerInput = service.match(/export interface RegisterInput \{([\s\S]*?)\}/);

    expect(registerInput, "RegisterInput not found in the identity service").toBeTruthy();
    // `owner` must never be constructible through registration; promotion is a
    // governed, audited action (scripts/promote-owner.ts / owner-governance).
    expect(registerInput?.[1]).not.toMatch(/\bowner\b/);
  });

  it("refuses to mint an owner through the create-admin CLI", () => {
    const script = readRepoFile("scripts", "create-admin.ts");

    // Owner creation belongs to scripts/promote-owner.ts, which audits the
    // change and protects the last active owner.
    expect(script).toMatch(/promote-owner/);
    expect(script).not.toMatch(/"owner"/);
  });
});