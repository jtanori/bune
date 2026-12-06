export interface PostgresErrorLike {
  code?: string;
  message?: string;
}

/** Drizzle 0.45 wraps driver errors in DrizzleQueryError; inspect the cause
 * without weakening the database assertion. */
export function postgresError(error: unknown): PostgresErrorLike {
  if (error && typeof error === "object" && "cause" in error) {
    const cause = (error as { cause?: unknown }).cause;
    if (cause && typeof cause === "object") return cause as PostgresErrorLike;
  }
  return (error ?? {}) as PostgresErrorLike;
}
