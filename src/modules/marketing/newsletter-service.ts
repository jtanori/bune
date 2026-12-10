import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { newsletterSubscribers } from "@/infrastructure/db/schema";
import { normalizeNewsletterEmail, isNewsletterStatus, type NewsletterStatus } from "./newsletter";

/**
 * Newsletter lifecycle (ISS-127 Phase B).
 *
 * The rules this service enforces:
 *
 * 1. **Consent is required and recorded.** A subscribe without an accepted
 *    privacy notice is rejected before any write; the accepted version is the
 *    legal bundle id (from `CURRENT_LEGAL_VERSIONS`, never a hard-coded string).
 * 2. **No row is ever deleted.** Unsubscribing flips `status` and stamps
 *    `unsubscribed_at`; it does not forget the address, because "do not mail
 *    this person" is a fact that must survive the next subscribe attempt.
 * 3. **Subscribe is idempotent.** A duplicate subscribe updates the consent
 *    record and returns `duplicate` instead of failing; a re-subscribe clears
 *    `unsubscribed_at` and is distinguishable from a first subscribe so the
 *    caller can say something true.
 * 4. **Unsubscribe is idempotent.** Calling it twice is a success both times.
 *    The confirmation page requires a POST, so a mail scanner prefetching a
 *    link cannot opt someone out.
 *
 * The email is never logged, here or in callers.
 */

export type NewsletterSubscribeStatus =
  | "subscribed"
  | "resubscribed"
  | "duplicate"
  | "invalid"
  | "consent_required"
  | "rate_limited"
  | "error";

export interface NewsletterSubscribeInput {
  email: string;
  source?: string;
  /** Locale used for the welcome email and its unsubscribe link. */
  locale?: string;
  /**
   * Legal privacy version shown to the visitor. Resolved by the caller from the
   * legal bundle; `null`/absent means no consent was recorded, which is a
   * refusal.
   */
  consentVersion: string | null;
  /** Coarse request fingerprint for the DB-backed limiter, e.g. `ip:1.2.3.4`. */
  fingerprint?: string | null;
  /** `false` skips the limiter (used by tests and by trusted imports). */
  enforceRateLimit?: boolean;
  /** `false` skips the welcome email (used by tests and by trusted imports). */
  sendWelcomeEmail?: boolean;
}

export interface NewsletterSubscribeResult {
  status: NewsletterSubscribeStatus;
  /** Present when the caller should back off. */
  retryAfterMs?: number;
  /** Outcome of the best-effort welcome email; absent when not attempted. */
  welcomeSent?: "sent" | "no_secret" | "failed";
}

export interface NewsletterRow {
  id: string;
  email: string;
  source: string;
  status: string;
  consentVersion: string | null;
  subscribedAt: Date | null;
  unsubscribedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewsletterListFilter = NewsletterStatus | "all";

export interface NewsletterListOptions {
  status?: NewsletterListFilter;
  /** Substring match on the email; trimmed and lowercased by the service. */
  search?: string;
  limit?: number;
  offset?: number;
}

function trimmedConsentVersion(version: string | null | undefined): string | null {
  const value = version?.trim();
  return value && value.length > 0 ? value.slice(0, 255) : null;
}

/**
 * Subscribes an address with explicit consent.
 *
 * `onConflictDoUpdate` targets the `lower(email)` unique index, so the normalized
 * address is the identity even if a legacy row was stored with different case.
 * The `status` returned distinguishes the transitions the UI can word
 * differently; the row itself always ends up `subscribed`.
 */
export async function subscribeToNewsletter(
  input: NewsletterSubscribeInput,
): Promise<NewsletterSubscribeResult> {
  const email = normalizeNewsletterEmail(input.email);
  if (!email) return { status: "invalid" };

  const consentVersion = trimmedConsentVersion(input.consentVersion);
  if (!consentVersion) return { status: "consent_required" };

  if (input.enforceRateLimit !== false) {
    // Imported lazily so pure unit tests never load the database client.
    const { consumeRateLimit } = await import("@/modules/rate-limit/service");
    const fingerprints: string[] = [];
    if (input.fingerprint?.trim()) fingerprints.push(`ip:${input.fingerprint.trim()}`);
    fingerprints.push(`email:${email}`);
    for (const fingerprint of fingerprints) {
      const decision = await consumeRateLimit("newsletter", fingerprint);
      // A limiter outage must not block an opt-in that carries consent.
      if (decision && !decision.allowed) {
        return { status: "rate_limited", retryAfterMs: decision.retryAfterMs };
      }
    }
  }

  const source = input.source?.trim().slice(0, 100) || "footer";
  const now = new Date();

  try {
    // Read-then-write in one transaction, rather than a single
    // `ON CONFLICT (lower(email))` upsert: drizzle 0.45 types the conflict
    // target as a real index column and rejects the functional expression, and
    // an expression target that drizzle serialises differently would silently
    // become `ON CONFLICT DO UPDATE` over every constraint. The row lock makes
    // the "was it there?" answer true even when two signups race.
    const outcome = await db.transaction(async (tx) => {
      const lockRow = () =>
        tx
          .select({ id: newsletterSubscribers.id, status: newsletterSubscribers.status })
          .from(newsletterSubscribers)
          .where(sql`lower(${newsletterSubscribers.email}) = ${email}`)
          .for("update")
          .limit(1)
          .then((rows) => rows[0] ?? null);

      let existing = await lockRow();

      if (!existing) {
        // `onConflictDoNothing` rather than a plain insert: a concurrent signup
        // for the same address can slip past the empty SELECT. When that
        // happens no row comes back, and re-reading turns the race into the
        // ordinary update path instead of an opaque unique violation.
        const [insertedRow] = await tx
          .insert(newsletterSubscribers)
          .values({
            email,
            source,
            status: "subscribed",
            consentVersion,
            subscribedAt: now,
            unsubscribedAt: null,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: newsletterSubscribers.id });
        if (insertedRow) {
          return { transition: "subscribed" as const, welcome: true };
        }
        existing = await lockRow();
        if (!existing) return { transition: "error" as const, welcome: false };
      }

      // A row already `subscribed` is a repeat signup: refresh the source,
      // keep every timestamp intact, and send no second greeting. Anything
      // else (notably `unsubscribed`) is an explicit opt-back-in and clears
      // `unsubscribed_at`.
      const repeatSignup = existing.status === "subscribed";
      await tx
        .update(newsletterSubscribers)
        .set({
          // The stored address is left untouched: `lower(email)` is the
          // identity, so rewriting the casing would churn a row for no gain.
          source,
          status: "subscribed",
          consentVersion,
          ...(repeatSignup ? {} : { subscribedAt: now, unsubscribedAt: null }),
          updatedAt: now,
        })
        .where(eq(newsletterSubscribers.id, existing.id));

      return {
        transition: repeatSignup ? ("duplicate" as const) : ("resubscribed" as const),
        welcome: !repeatSignup,
      };
    });

    const { transition, welcome } = outcome;
    if (transition === "error") return { status: "error" };

    // Welcome email is best-effort and after the commit: the subscription is
    // already durable, so a mail outage costs a greeting, never the opt-in.
    // Sent only for transitions into `subscribed` from a first subscribe or a
    // re-subscribe; a repeat signup by someone already on the list gets no
    // second greeting.
    let welcomeSent: NewsletterSubscribeResult["welcomeSent"];
    if (input.sendWelcomeEmail !== false && welcome) {
      const { sendNewsletterWelcomeEmail } = await import("./newsletter-welcome");
      welcomeSent = await sendNewsletterWelcomeEmail({
        email,
        locale: input.locale ?? "en",
        consentVersion,
      }).catch(() => "failed" as const);
    }

    return { status: transition, welcomeSent };
  } catch {
    return { status: "error" };
  }
}

export type NewsletterUnsubscribeStatus =
  "unsubscribed" | "already_unsubscribed" | "not_found" | "invalid" | "error";

/**
 * Unsubscribes an address. Idempotent by design: an address that is already
 * unsubscribed (or was never subscribed at all) is reported distinctly, and the
 * caller is told the same thing the visitor needs to see.
 */
export async function unsubscribeNewsletter(input: {
  email: string;
  consentVersion?: string | null;
}): Promise<NewsletterUnsubscribeStatus> {
  const email = normalizeNewsletterEmail(input.email);
  if (!email) return "invalid";

  try {
    const [existing] = await db
      .select({ id: newsletterSubscribers.id, status: newsletterSubscribers.status })
      .from(newsletterSubscribers)
      .where(sql`lower(${newsletterSubscribers.email}) = ${email}`)
      .limit(1);

    if (!existing) return "not_found";
    if (isNewsletterStatus(existing.status) && existing.status === "unsubscribed") {
      return "already_unsubscribed";
    }

    const now = new Date();
    await db
      .update(newsletterSubscribers)
      .set({
        status: "unsubscribed",
        unsubscribedAt: now,
        updatedAt: now,
        ...(trimmedConsentVersion(input.consentVersion)
          ? { consentVersion: trimmedConsentVersion(input.consentVersion)! }
          : {}),
      })
      .where(eq(newsletterSubscribers.id, existing.id));

    return "unsubscribed";
  } catch {
    return "error";
  }
}

/** Reads one subscriber by normalized address; null when absent. */
export async function getNewsletterSubscriber(email: string): Promise<NewsletterRow | null> {
  const normalized = normalizeNewsletterEmail(email);
  if (!normalized) return null;
  const [row] = await db
    .select()
    .from(newsletterSubscribers)
    .where(sql`lower(${newsletterSubscribers.email}) = ${normalized}`)
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    source: row.source,
    status: row.status,
    consentVersion: row.consentVersion,
    subscribedAt: row.subscribedAt,
    unsubscribedAt: row.unsubscribedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Admin list. Status defaults to `all` so the exported list is the whole
 * audience of record; the page passes an explicit filter.
 */
export async function listNewsletterSubscribers(
  options: NewsletterListOptions = {},
): Promise<NewsletterRow[]> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const offset = Math.max(0, Math.trunc(options.offset ?? 0));
  const status = options.status ?? "all";
  const search = options.search?.trim().toLowerCase();

  const where = and(
    status === "all" ? undefined : eq(newsletterSubscribers.status, status),
    search ? like(sql`lower(${newsletterSubscribers.email})`, `%${search}%`) : undefined,
  );

  const rows = await db
    .select()
    .from(newsletterSubscribers)
    .where(where)
    .orderBy(desc(newsletterSubscribers.createdAt), desc(newsletterSubscribers.id))
    .limit(limit)
    .offset(offset);

  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    source: row.source,
    status: row.status,
    consentVersion: row.consentVersion,
    subscribedAt: row.subscribedAt,
    unsubscribedAt: row.unsubscribedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}

/** Counts per status plus `total`, for the admin filter bar. */
export async function countNewsletterSubscribers(): Promise<
  Record<NewsletterStatus | "total", number>
> {
  const rows = await db
    .select({ status: newsletterSubscribers.status, count: sql<number>`count(*)::int` })
    .from(newsletterSubscribers)
    .groupBy(newsletterSubscribers.status);

  const totals: Record<NewsletterStatus | "total", number> = {
    total: 0,
    subscribed: 0,
    unsubscribed: 0,
  };
  for (const row of rows) {
    if (row.status === "subscribed" || row.status === "unsubscribed") {
      totals[row.status] = row.count;
    }
    totals.total += row.count;
  }
  return totals;
}

/**
 * Everything the CSV export needs, filtered the same way the page is. Kept as a
 * separate read so the export is not bounded by a page size.
 */
export async function listNewsletterExportRows(
  options: Pick<NewsletterListOptions, "status" | "search"> = {},
): Promise<NewsletterRow[]> {
  const status = options.status ?? "all";
  const search = options.search?.trim().toLowerCase();
  const where = and(
    status === "all" ? undefined : eq(newsletterSubscribers.status, status),
    search ? like(sql`lower(${newsletterSubscribers.email})`, `%${search}%`) : undefined,
  );
  const rows = await db
    .select()
    .from(newsletterSubscribers)
    .where(where)
    .orderBy(desc(newsletterSubscribers.createdAt), desc(newsletterSubscribers.id));
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    source: row.source,
    status: row.status,
    consentVersion: row.consentVersion,
    subscribedAt: row.subscribedAt,
    unsubscribedAt: row.unsubscribedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}
