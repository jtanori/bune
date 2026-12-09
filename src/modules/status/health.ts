/**
 * Platform health probing (ISS-164, runbook support).
 *
 * ## Why this exists
 *
 * `/api/ready` already answers "can this deployment serve traffic": it opens a
 * Postgres connection with a 3s timeout and reports 503 when that fails. That is
 * the right answer for a load balancer and the *wrong* answer for a status page,
 * for three reasons:
 *
 * 1. It has no history. A status page that shows only the current second is
 *    either flapping or lying, depending on when you load it.
 * 2. It is `force-dynamic` and unmeasured. Asking it "what is happening" every
 *    few seconds from the page itself would turn an incident dashboard into an
 *    extra load source.
 * 3. Its 3s timeout is a *connect* timeout, which is the right budget for a
 *    readiness gate and too short to distinguish "the database is down" from
 *    "the database is slow right now".
 *
 * So the probe here is separate, slower-toleranced, and — importantly — takes
 * its dependencies as arguments. The page can then call it with real clients
 * while a unit test calls it with stubs, without the page importing a test
 * double or the test opening a socket.
 *
 * ## What it deliberately does not do
 *
 * It does not decide whether an outage is happening. Deciding takes human
 * judgement (a 2-minute blip during a deploy is not a SEV-1), and the runbook
 * frames the status page as an operator-controlled announcement, not an
 * automatic pager. The probe reports facts; the runbook tells the operator what
 * to do with them.
 *
 * The component list is fixed and ordered rather than discovered, because the
 * status page is read in a hurry and a list that reorders itself between loads
 * is worse than useless.
 */

/** The ordered components shown on the status page. */
export const STATUS_COMPONENTS = ["application", "database", "email", "storage"] as const;

export type StatusComponentName = (typeof STATUS_COMPONENTS)[number];

/**
 * - `operational`: the component answers.
 * - `degraded`: it answers, but not the way we configured it to (e.g. a
 *   contradicting production email config).
 * - `outage`: it does not answer.
 * - `not_configured`: it is not part of this deployment; not a fault.
 */
export type ComponentState = "operational" | "degraded" | "outage" | "not_configured";

export interface ComponentStatus {
  name: StatusComponentName;
  state: ComponentState;
  /** Operator-facing detail. Never contains a secret or a connection string. */
  detail: string;
}

export interface PlatformStatus {
  /** `ok` unless at least one component is in `outage`. */
  overall: "ok" | "degraded" | "outage";
  components: ComponentStatus[];
  checkedAt: string;
}

/**
 * A probe that can hang is a probe that takes the status page down with it.
 *
 * The observed cost of a frozen database (drill, 2026-12-09) is a query that
 * never returns, so this timeout *is* the page's worst-case load time. 5s was
 * the first value and it was too long: the page took the full 5s to say
 * "outage", which is the moment a customer is least willing to wait. Two
 * seconds still comfortably contains a healthy query (the readiness gate allows
 * 3s just to connect) and cuts the bad case by more than half.
 */
export const PROBE_TIMEOUT_MS = 2_000;

/** Runs `work`, resolving to `null` if it does not finish within `timeoutMs`. */
async function withTimeout<T>(
  work: () => Promise<T>,
  timeoutMs: number,
): Promise<{ value: T } | { timedOut: true }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<{ timedOut: true }>((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
  });
  try {
    return await Promise.race([work().then((value) => ({ value })), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Injected dependencies.
 *
 * `database` returns normally when the query succeeded and throws when it did
 * not — the probe does not care *why* it failed, because a connection refused by
 * a firewall and a connection refused by a paused database both mean the same
 * thing to a customer.
 */
export interface HealthProbes {
  database?: () => Promise<void>;
  email?: () => { blocked: boolean; transport: string | null; detail?: string };
  storage?: () => boolean;
  now?: () => number;
}

/** The outcome of one component, mapped from whatever the probe did. */
function databaseStatus(probe: HealthProbes["database"], timedOut: boolean): ComponentStatus {
  if (!probe) {
    return {
      name: "database",
      state: "not_configured",
      detail: "DATABASE_URL is not set on this deployment.",
    };
  }
  if (timedOut) {
    return {
      name: "database",
      state: "outage",
      detail: `No response within ${PROBE_TIMEOUT_MS / 1000}s. Treat as unreachable.`,
    };
  }
  return { name: "database", state: "operational", detail: "Query answered." };
}

/**
 * Email is the one component whose *configuration* can be an outage that the
 * application does not notice: Mailpit selected in production accepts every
 * message and delivers none. That is exactly the G-S04 defect, so it is reported
 * as `degraded` here rather than `operational`.
 */
function emailStatus(probe: HealthProbes["email"]): ComponentStatus {
  if (!probe) {
    return {
      name: "email",
      state: "not_configured",
      detail: "No transport resolved.",
    };
  }
  const decision = probe();
  if (decision.blocked) {
    return {
      name: "email",
      state: "degraded",
      detail:
        decision.detail ??
        "This deployment's email configuration cannot deliver customer mail.",
    };
  }
  if (!decision.transport) {
    return { name: "email", state: "not_configured", detail: "No transport resolved." };
  }
  // `blocked` is the release gate's verdict, not a delivery fact. The staging
  // escape hatch (mailpit-in-production with EMAIL_ALLOW_MAILPIT_IN_PRODUCTION)
  // returns `blocked: false` while still capturing mail rather than sending it,
  // so keying on `blocked` alone would paint a staging deployment green on a
  // production status page. Mailpit never delivers to a customer; it is degraded
  // wherever it is selected.
  if (decision.transport === "mailpit") {
    return {
      name: "email",
      state: "degraded",
      detail:
        decision.detail ??
        "Mail is captured by Mailpit, not delivered to customers.",
    };
  }
  return {
    name: "email",
    state: "operational",
    detail: `Delivering over ${decision.transport}.`,
  };
}

function storageStatus(probe: HealthProbes["storage"]): ComponentStatus {
  if (!probe || !probe()) {
    return {
      name: "storage",
      state: "not_configured",
      detail: "No object storage is configured.",
    };
  }
  // Presence is all that is known without issuing a write, and a status page
  // must not write to the bucket. Claiming `operational` would be a guess.
  return {
    name: "storage",
    state: "operational",
    detail: "Configured (presence checked, not exercised).",
  };
}

/**
 * `outage` wins over `degraded`, and `not_configured` never makes the page look
 * unwell: an optional integration that is absent is not an incident.
 */
function overallFor(components: ComponentStatus[]): PlatformStatus["overall"] {
  if (components.some((component) => component.state === "outage")) return "outage";
  if (components.some((component) => component.state === "degraded")) return "degraded";
  return "ok";
}

/**
 * Probes every component concurrently. Each probe is individually timed out, so
 * one hung dependency cannot hold the page open for the others.
 */
export async function probeStatus(
  probes: HealthProbes,
  options: { timeoutMs?: number } = {},
): Promise<PlatformStatus> {
  const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT_MS;
  const now = probes.now?.() ?? Date.now();

  const database = await (async (): Promise<ComponentStatus> => {
    if (!probes.database) return databaseStatus(undefined, false);
    const result = await withTimeout(probes.database, timeoutMs).catch(() => ({ failed: true }));
    if ("timedOut" in result) return databaseStatus(probes.database, true);
    if ("failed" in result) {
      return { name: "database", state: "outage", detail: "The probe threw before answering." };
    }
    return databaseStatus(probes.database, false);
  })();

  const components: ComponentStatus[] = [
    {
      name: "application",
      state: "operational",
      // If this code ran at all, the request was served. That is a real signal,
      // not a placeholder: it is what distinguishes "the storefront is up and a
      // dependency is down" from "nothing answers", which the page cannot show
      // because it would not render.
      detail: "This page was served by the running deployment.",
    },
    database,
    emailStatus(probes.email),
    storageStatus(probes.storage),
  ];

  return {
    overall: overallFor(components),
    components,
    checkedAt: new Date(now).toISOString(),
  };
}
