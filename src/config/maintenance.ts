import { routing } from "@/i18n/routing";

/**
 * Maintenance-mode path rules (ISS-123 §E, ADR-029).
 *
 * Maintenance mode is a storefront availability switch, never an auth bypass:
 * admin/login keep their normal session checks, and health/readiness stay
 * reachable so the release workflow can smoke the deployment.
 */

export function isMaintenanceMode(): boolean {
  return process.env.MAINTENANCE_MODE === "true";
}

function pathOnly(pathname: string): string {
  return (pathname.split("?")[0] ?? pathname).replace(/\/+$/, "") || "/";
}

function withoutLocale(pathname: string): string[] {
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  const first = segments[0];
  return first && (routing.locales as readonly string[]).includes(first)
    ? segments.slice(1)
    : segments;
}

/**
 * Paths that remain reachable during maintenance:
 * admin, login, health, readiness, status, spec, Next internals, and assets.
 *
 * `status` is here for a specific reason (ISS-164): the moment maintenance mode
 * is on is the moment a customer most needs to know whether the store is down
 * or their connection is. Serving them the bare 503 HTML and hiding the page
 * that answers that question would be the opposite of the runbook's advice.
 */
export function isMaintenanceBypassedPath(pathname: string): boolean {
  const path = pathOnly(pathname);

  if (path === "/_next" || path.startsWith("/_next/")) return true;
  if (path === "/_vercel" || path.startsWith("/_vercel/")) return true;
  if (/\.[a-z0-9]+$/i.test(path)) return true;

  if (path === "/api/health" || path.startsWith("/api/health/")) return true;
  if (path === "/api/ready" || path.startsWith("/api/ready/")) return true;
  // CSP reports must still be accepted while the maintenance page is shown.
  if (path === "/api/csp-report" || path.startsWith("/api/csp-report/")) return true;
  if (path === "/spec" || path.startsWith("/spec/")) return true;

  const root = withoutLocale(path)[0];
  return (
    root === "admin" ||
    root === "login" ||
    root === "owner-setup" ||
    // A status page that is unavailable during an outage is not a status page.
    root === "status"
  );
}

/**
 * The status page is the one route that must render without the database
 * (ISS-164). The locale layout reads three database-backed things for every
 * page; the status page skips all of them, and the shell falls back to safe
 * defaults. Measured with the database frozen: 10.2s before this bypass, because
 * each skipped read waits out the pool's 10s `connect_timeout`. The trade is a
 * signed-out header on this one route — see ADR-043.
 */
export function isDatabaseFreeStatusPath(pathname: string): boolean {
  return withoutLocale(pathOnly(pathname))[0] === "status";
}

/** The worker route is paused so background writes do not race a migration. */
export function isMaintenancePausedPath(pathname: string): boolean {
  const path = pathOnly(pathname);
  return path === "/api/jobs/process" || path.startsWith("/api/jobs/process/");
}

export const MAINTENANCE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="robots" content="noindex" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Maintenance in progress</title>
    <style>
      :root { color-scheme: light dark; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: ui-sans-serif, system-ui, sans-serif; }
      main { max-width: 34rem; padding: 2rem; text-align: center; }
      h1 { font-size: 1.5rem; margin: 0 0 0.75rem; }
      p { margin: 0; line-height: 1.6; opacity: 0.8; }
    </style>
  </head>
  <body>
    <main>
      <h1>We&rsquo;ll be back shortly</h1>
      <p>We&rsquo;re performing scheduled maintenance. Please try again in a little while.</p>
    </main>
  </body>
</html>
`;
