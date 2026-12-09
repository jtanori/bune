import "server-only";
import { db } from "@/infrastructure/db/client";
import { resolveEmailTransport } from "@/modules/email/transport";
import { createLogger } from "@/infrastructure/logging/logger";
import { probeStatus, type HealthProbes, type PlatformStatus } from "./health";

/**
 * The real probes (ISS-164).
 *
 * Kept out of `health.ts` so that module stays pure and unit-testable without a
 * database, a logger, or `server-only`. This file is the only place that knows
 * how to ask the actual deployment.
 *
 * ## Why the database probe uses the shared pool
 *
 * `/api/ready` opens a *throwaway* `postgres()` client per request with a 3s
 * connect timeout. That is right for a readiness gate — it must not report ready
 * off a cached pool that happens to be warm — but wrong for a page an operator
 * reloads: opening a new TCP connection and TLS handshake to answer "is the DB
 * up" adds load during exactly the incident being investigated. The shared pool
 * answers `select 1` over an existing socket.
 *
 * The trade-off is honest: a warm pooled connection can succeed while new
 * connections are refused, so this probe is *more* forgiving than readiness.
 * The readiness endpoint remains the deploy gate; this one is a page.
 */

const log = createLogger("status");

function databaseProbe(): () => Promise<void> {
  // There is no "unconfigured" case to detect here. `db` resolves its URL via
  // `runtimeDatabaseUrl()` — `DATABASE_URL` → `POSTGRES_URL` → the local compose
  // default — and never throws, so the application always targets *some*
  // database. Keying this probe on `DATABASE_URL` alone reported
  // `not_configured` ("no database") for deployments that use the `POSTGRES_URL`
  // fallback or the local default, while the app was querying that very database.
  // The honest probe is the query itself.
  return async () => {
    // `select 1` through the ORM keeps the probe on the same code path (and
    // pool, and error types) as every other query in the app.
    await db.execute("select 1");
  };
}

export async function getPlatformStatus(): Promise<PlatformStatus> {
  const probes: HealthProbes = {
    database: databaseProbe(),
    email: () => {
      const decision = resolveEmailTransport();
      return {
        blocked: decision.blocked,
        transport: decision.transport,
        detail: decision.detail,
      };
    },
    storage: () => Boolean(process.env.S3_ENDPOINT || process.env.S3_BUCKET_NAME),
  };

  const status = await probeStatus(probes);

  // Only log when it is not ok. A line per page load is noise, and this is the
  // one path where "quiet" is the expected steady state.
  if (status.overall !== "ok") {
    log.warn("platform status is not ok", {
      overall: status.overall,
      components: status.components
        .filter((component) => component.state === "outage" || component.state === "degraded")
        .map((component) => ({ name: component.name, state: component.state })),
    });
  }

  return status;
}
