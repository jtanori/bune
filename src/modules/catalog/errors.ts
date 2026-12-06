/**
 * Drizzle 0.45 wraps driver errors in `DrizzleQueryError`, so the Postgres
 * `code` is on `cause`, not on the error the caller catches.
 *
 * This exists because "catch a unique violation and redirect nicely" silently
 * degrades into "rethrow a 500" if the wrapper is not unwrapped — and the
 * failure only shows up on the duplicate-SKU path, which is exactly the path
 * nobody exercises until a merchant creates two products with the same slug.
 *
 * `tests/helpers/postgres-error.ts` is the test-side twin; both were added
 * after drizzle 0.45 changed the error shape (ISS-160 step 2).
 */
export interface PostgresErrorLike {
  code?: string;
  message?: string;
}

/** Unique violation. */
export const PG_UNIQUE_VIOLATION = "23505";

export function postgresError(error: unknown): PostgresErrorLike {
  let current: unknown = error;
  // Bounded: a wrapper of a wrapper is real (transaction -> query), an
  // unbounded walk is not worth the risk of a cycle.
  for (let depth = 0; depth < 3; depth += 1) {
    if (!current || typeof current !== "object") break;
    const candidate = current as PostgresErrorLike & { cause?: unknown };
    if (typeof candidate.code === "string") return candidate;
    if (!("cause" in candidate)) break;
    current = candidate.cause;
  }
  return (error ?? {}) as PostgresErrorLike;
}

export function isUniqueViolation(error: unknown): boolean {
  return postgresError(error).code === PG_UNIQUE_VIOLATION;
}
