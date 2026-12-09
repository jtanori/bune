export type JobStatus = "pending" | "processing" | "completed" | "failed";

export interface EnqueueJobOptions {
  maxAttempts?: number;
  delaySeconds?: number;
}

export interface JobRecord {
  id: string;
  queue: string;
  name: string;
  status: string;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  scheduledAt: Date;
  lockedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type JobHandler = (
  payload: Record<string, unknown>,
  job: JobRecord,
) => Promise<Record<string, unknown> | void>;

/**
 * Marker base class for job errors that must not be retried (ISS-157).
 *
 * It lives in the jobs module so the worker never has to import an optional
 * feature module (ADR-025). A handler signals "do not retry" by throwing a
 * subclass; `failJob` then marks the job failed immediately and keeps the
 * fixed public code in `lastError`.
 */
export class TerminalJobError extends Error {
  readonly terminal = true;
  constructor(
    message: string,
    readonly publicCode: "terminal_failure" | "skipped_budget" = "terminal_failure",
  ) {
    super(message);
    this.name = "TerminalJobError";
  }
}

/** True when an error must not be retried. */
export function isTerminalJobError(error: unknown): boolean {
  return (
    error instanceof TerminalJobError ||
    (typeof error === "object" &&
      error !== null &&
      (error as { terminal?: unknown }).terminal === true)
  );
}

/** Only fixed codes are persisted; exception messages may contain secrets or PII. */
export function safeJobFailure(error: unknown): string {
  if (error instanceof TerminalJobError && error.publicCode === "skipped_budget") {
    return "skipped_budget: generation refused";
  }
  return "Job failed";
}
