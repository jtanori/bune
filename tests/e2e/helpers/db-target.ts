import { isLocalDatabaseUrl } from "@/infrastructure/db/production-guard";

/**
 * The database an E2E spec is about to write fixtures into.
 *
 * Gate 4 and Gate 6 share one database, and the specs that seed rows assume it
 * is the disposable local one. `DATABASE_URL` is the same variable CI and
 * `.env.local` point at production-classified endpoints, so a run with the
 * wrong environment exported would delete and insert real catalog rows.
 *
 * `isProductionClassified()` is the wrong predicate here: it treats
 * `NODE_ENV=production` as production, and the E2E suite legitimately runs
 * against a production *build* (`next start`) of a local database. Seed safety
 * is about the target, so the target is what gets classified.
 */
export function assertLocalTestDatabase(spec: string): string {
  const url =
    process.env.E2E_DATABASE_URL ??
    "postgres://commerce:commerce@localhost:5434/commerce_bune_test";
  const rejects = rejectReason(url);
  if (rejects) {
    throw new Error(`${spec}: refusing to seed fixtures into ${rejects}.`);
  }
  return url;
}

/**
 * Why `url` is not provably a single local database, or null when it is.
 *
 * A multi-host URL defeats a naive host check: `postgres.js` accepts
 * `host1,host2` and falls through to the next host when the first refuses, so
 * `postgres://localhost:5434,db.example.test:5432/prod` passes a regex that
 * merely finds `localhost` somewhere in the host list — and the fixture
 * cleanup would then DELETE matching rows on the remote host. Every host in a
 * multi-host URL therefore has to be local for the target to be trusted, and
 * this helper refuses the ambiguous case outright rather than first-match.
 */
export function rejectReason(url: string): string | null {
  // Checked before `new URL()`: a host list throws there, and reporting that as
  // "unparseable" would hide the exact shape this guard exists to refuse.
  // The authority runs from `//` to the path, query or fragment.
  const authority = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(url)?.[1] ?? "";
  const hostList = authority.slice(authority.lastIndexOf("@") + 1);
  const hostCount = hostList.split(",").filter((entry) => entry.trim() !== "").length;
  if (hostCount > 1) {
    return `a multi-host database URL (${redact(url)}); list one local host only`;
  }

  // A URL the WHATWG parser rejects has no trustworthy host at all; refuse it
  // rather than falling through to the string-matching fallback.
  try {
    new URL(url);
  } catch {
    return "a database URL that cannot be parsed";
  }

  if (!isLocalDatabaseUrl(url)) {
    return `a non-local database (${redact(url)}); point DATABASE_URL at the disposable local test database`;
  }
  return null;
}

/** Keeps credentials out of test output while still naming the endpoint. */
function redact(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return "<unparseable DATABASE_URL>";
  }
}
