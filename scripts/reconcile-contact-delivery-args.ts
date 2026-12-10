/** Strict argument and connection validation for the contact reconciliation CLI. */
export const NOTIFICATION_OUTCOMES = ["delivered", "not_delivered", "unchanged"] as const;
export const ACKNOWLEDGMENT_OUTCOMES = ["sent", "failed", "disabled", "unchanged"] as const;

export type NotificationOutcome = (typeof NOTIFICATION_OUTCOMES)[number];
export type AcknowledgmentOutcome = (typeof ACKNOWLEDGMENT_OUTCOMES)[number];

export interface ReconcileArgs {
  id: string;
  actorId: string;
  notification: NotificationOutcome;
  acknowledgment: AcknowledgmentOutcome;
  attemptId: string | null;
  acknowledgmentAttemptId: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function operand(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  // A following flag is not an operand. Reject it before any database lookup.
  if (!value || value.startsWith("--")) throw new Error(`${name} requires an operand`);
  return value;
}

function required(argv: string[], name: string): string {
  const value = operand(argv, name);
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function uuid(argv: string[], name: string, optional: true): string | null;
function uuid(argv: string[], name: string, optional?: false): string;
function uuid(argv: string[], name: string, optional = false): string | null {
  const value = operand(argv, name);
  if (value === undefined) {
    if (optional) return null;
    throw new Error(`${name} is required`);
  }
  if (!UUID_RE.test(value)) throw new Error(`${name} must be a UUID`);
  return value;
}

function outcome<T extends string>(value: string, name: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(value))
    throw new Error(`${name} must be one of: ${allowed.join(", ")}`);
  return value as T;
}

function assertDatabase(env: Record<string, string | undefined>, argv: string[]): void {
  const raw = env.DATABASE_URL?.trim();
  if (!raw) {
    throw new Error("DATABASE_URL is required; load the intended environment before reconciling");
  }
  let host: string;
  try {
    host = new URL(raw).hostname;
  } catch {
    throw new Error("DATABASE_URL is not a valid URL");
  }
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  if (local && !argv.includes("--allow-local")) {
    throw new Error(
      "Refusing a localhost database; pass --allow-local only for a verified disposable database",
    );
  }
}

export function parseReconcileArgs(
  argv: string[],
  env: Record<string, string | undefined> = process.env,
): ReconcileArgs {
  const id = uuid(argv, "--id");
  const actorId = uuid(argv, "--actor-id");
  const notification = outcome(
    required(argv, "--notification"),
    "--notification",
    NOTIFICATION_OUTCOMES,
  );
  const acknowledgment = outcome(
    required(argv, "--acknowledgment"),
    "--acknowledgment",
    ACKNOWLEDGMENT_OUTCOMES,
  );
  const attemptId = uuid(argv, "--attempt-id", true);
  const acknowledgmentAttemptId = uuid(argv, "--acknowledgment-attempt-id", true);
  if (!argv.includes("--confirm-provider-checked") || !argv.includes("--confirm-workers-stopped")) {
    throw new Error(
      "Provider investigation and worker quiescence must be confirmed with --confirm-provider-checked and --confirm-workers-stopped",
    );
  }
  assertDatabase(env, argv);
  return {
    id,
    actorId,
    notification,
    acknowledgment,
    attemptId,
    acknowledgmentAttemptId,
  };
}
