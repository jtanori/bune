export interface PostgresErrorLike {
  code?: string;
  message?: string;
  constraint?: string;
  constraint_name?: string;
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

/** PostgreSQL 18 changed the SQLSTATE for a violated `ON DELETE RESTRICT`
 * foreign key: it used to be 23503 (foreign_key_violation) and is now 23001
 * (restrict_violation). Plain NO ACTION keys still raise 23503 on every major.
 * Asserting one spelling makes the same invariant pass on PostgreSQL 16 and
 * fail on 18+, so classify the condition instead of the code — this still
 * fails if the delete is *allowed*, which is the behaviour under test. */
const REFERENCED_ROW_VIOLATION_CODES = new Set(["23503", "23001"]);

export function isReferencedRowViolation(error: unknown): boolean {
  return REFERENCED_ROW_VIOLATION_CODES.has(postgresError(error).code ?? "");
}
