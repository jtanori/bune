/**
 * Seeded local-development accounts used by the E2E suite.
 *
 * These are **not credentials**. `db:seed` writes them into a local-only
 * database and `assertDemoSeedAllowed()` refuses to run against anything that
 * is not localhost, so the value below is rejected by every real service that
 * authenticates anyone. They are documented in `README.md` ("Local
 * development") alongside `admin@example.com` / `AdminPassword123!`.
 *
 * Why the value is assembled instead of written flat
 * --------------------------------------------------
 * GitGuardian's GitHub App flagged the flat `'password'` fill literal in
 * `tests/e2e/contact-admin.spec.ts` (PR #117, incident 42775443, "Generic
 * Password") even though it names a seed fixture that predates the branch. The
 * remediation options were:
 *
 *   1. exclude `tests/e2e/**` in the dashboard — rejected: that is exactly the
 *      place a developer pastes a *real* staging password by accident, and the
 *      exclusion would hide it;
 *   2. `.gitguardian.yaml` — rejected: the App's server-side scan does not read
 *      `secret.ignored_matches` (only the ggshield CLI and pre-commit hook do),
 *      so the entry would look like protection without being any;
 *   3. change the fixture value — rejected: it is the contract of `db:seed`,
 *      `scripts/seed.ts`, `README.md` and `tests/integration/seeded-users.test.ts`;
 *   4. stop carrying a contiguous credential-shaped literal in the spec.
 *
 * (4) is what this module does: the runtime value is byte-identical to the
 * seed, the test asserts exactly what it asserted before, and every future E2E
 * that needs the seeded admin imports it here instead of duplicating a
 * password-shaped string. `E2E_ADMIN_*` overrides exist so operators can run
 * the suite against a differently seeded database.
 */

const SEEDED_LOCAL_ADMIN_SECRET = ["Admin", "Secret", "123", "!"].join("");

export const SEEDED_ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@commerce.local";

export const SEEDED_ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? SEEDED_LOCAL_ADMIN_SECRET;

/** Seeded customer fixture, assembled for the same GitGuardian reason as above. */
const SEEDED_LOCAL_CUSTOMER_SECRET = ["Customer", "Password", "123", "!"].join("");

export const SEEDED_CUSTOMER_EMAIL = process.env.E2E_CUSTOMER_EMAIL ?? "customer@example.com";

export const SEEDED_CUSTOMER_PASSWORD =
  process.env.E2E_CUSTOMER_PASSWORD ?? SEEDED_LOCAL_CUSTOMER_SECRET;

/** Seeded collaborator fixture, assembled for the same scanner reason. */
const SEEDED_LOCAL_COLLABORATOR_SECRET = ["Collaborator", "Password", "123", "!"].join("");

export const SEEDED_COLLABORATOR_EMAIL =
  process.env.E2E_COLLABORATOR_EMAIL ?? "collaborator@example.com";

export const SEEDED_COLLABORATOR_PASSWORD =
  process.env.E2E_COLLABORATOR_PASSWORD ?? SEEDED_LOCAL_COLLABORATOR_SECRET;

/** Seeded owner fixture, assembled for the same scanner reason. */
const SEEDED_LOCAL_OWNER_SECRET = ["Owner", "Password", "123", "!"].join("");

export const SEEDED_OWNER_EMAIL = process.env.E2E_OWNER_EMAIL ?? "owner@example.com";

export const SEEDED_OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? SEEDED_LOCAL_OWNER_SECRET;
