import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The order-proof signing secret is required in production. That is deliberate
 * (see src/modules/orders/order-proof.ts): a hardcoded fallback would make
 * every guest order link forgeable, so the module throws instead.
 *
 * The cost of that decision is an environment contract, and Gate 6 is where it
 * gets paid: the E2E suite starts the *production* build, so the moment the
 * checkout action issues a guest proof it needs the secret. When CI did not
 * provide one, the action threw, the confirmation page rendered its error
 * boundary, and `waitForURL(/\/orders\/ORD-/)` timed out after 20s — a message
 * that points at navigation and says nothing about a missing secret.
 *
 * A static assertion is the honest tool: the requirement lives in code and the
 * provision lives in a YAML file, and nothing connects them at runtime until a
 * real browser reaches checkout. This test connects them in Gate 3, in
 * milliseconds, instead of Gate 6 twenty minutes later.
 */
const repoRoot = process.cwd();

function read(relative: string): string {
  return readFileSync(path.resolve(repoRoot, relative), "utf8");
}

describe("Unit: order-proof secret is provisioned where production runs (ISS-181)", () => {
  it("still fails closed in production rather than using a constant", () => {
    // If someone ever "fixes" the CI failure by adding a fallback, this is the
    // test that should stop them. The guard is the whole security property.
    const source = read("src/modules/orders/order-proof.ts");
    expect(source).toContain('if (process.env.NODE_ENV === "production")');
    expect(source).toContain("throw new Error(");
  });

  it("has the secret available to the CI job that runs the production build", () => {
    const ci = read(".github/workflows/ci.yml");

    // Gate 6 is the job that starts the production server.
    expect(ci).toContain("Gate 6 - Playwright End-to-End Suite");

    // The value must be a workflow-level env, because the `env:` blocks on the
    // later jobs in this file are per-job and Gate 6 inherits the top one.
    const match = ci.match(/^\s*ORDER_PROOF_SECRET:\s*(\S+)\s*$/m);
    expect(match, "CI must define ORDER_PROOF_SECRET").not.toBeNull();

    // And it must not look like something a deployment could share.
    expect(match![1]).toMatch(/ci|test/i);
  });

  it("documents the variable for both local and production setup", () => {
    // A variable that only exists in CI is a variable that breaks the first
    // real deployment. Both examples are the setup contract.
    expect(read(".env.example")).toContain("ORDER_PROOF_SECRET");
    expect(read(".env.production.example")).toContain("ORDER_PROOF_SECRET");
  });
});

/**
 * ISS-212 / G-S05 shipped with a Gate-6 failure that this block would have
 * caught in Gate 3. Wiring `BETTER_AUTH_SECRET` into session signing made the
 * production build fail closed — correctly — but the CI job that *starts* that
 * build never provisioned the variable, so the first login threw
 * `SessionSigningKeyMissingError` and the auth/admin E2E journeys failed with a
 * navigation timeout that named neither the secret nor the signing code.
 *
 * Same class of mistake as ISS-181 above, same remedy: assert the provision
 * statically. Recorded rather than quietly fixed, because "the guard failed
 * closed in an environment that forgot to configure it" will happen again.
 */
describe("Unit: session signing secret is provisioned where production runs (ISS-212)", () => {
  it("still fails closed in production rather than using a constant", () => {
    const source = read("src/modules/auth/session-token.ts");
    expect(source).toContain(
      'if (env.NODE_ENV === "production") throw new SessionSigningKeyMissingError()',
    );
    // The development key must stay obviously fake, never a plausible secret.
    expect(source).toContain('"development-session-signing-key"');
  });

  it("has the secret available to the CI job that runs the production build", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toContain("Gate 6 - Playwright End-to-End Suite");

    const match = ci.match(/^\s*BETTER_AUTH_SECRET:\s*(\S+)\s*$/m);
    expect(match, "CI must define BETTER_AUTH_SECRET").not.toBeNull();
    expect(match![1]).toMatch(/ci|test/i);
  });

  it("documents the variable for both local and production setup", () => {
    expect(read(".env.example")).toContain("BETTER_AUTH_SECRET");
    expect(read(".env.production.example")).toContain("BETTER_AUTH_SECRET");
  });
});
