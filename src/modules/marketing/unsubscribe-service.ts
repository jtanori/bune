import "server-only";
import {
  UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS,
  verifyUnsubscribeToken,
  type UnsubscribeClaims,
} from "./unsubscribe-token";
import { unsubscribeNewsletter, type NewsletterUnsubscribeStatus } from "./newsletter-service";

/**
 * The unsubscribe page's server half (ISS-127 AC-06).
 *
 * Two verbs, two rules:
 *
 * - `resolveUnsubscribeTarget` is the **GET** path. It verifies the token and
 *   says who it is for, but never writes. A mail scanner that fetches every link
 *   in a message must not be able to opt a subscriber out; only the POST that a
 *   human confirms can mutate.
 * - `confirmUnsubscribe` is the **POST** path. It verifies again (nothing from
 *   the GET is trusted), unsubscribes idempotently, and reports a distinguishable
 *   outcome for the page copy.
 *
 * Neither writes the address to a log, and the page renders it masked.
 */

export type UnsubscribeTarget =
  | { kind: "valid"; claims: UnsubscribeClaims; maskedEmail: string }
  | { kind: "expired" }
  | { kind: "invalid" }
  | { kind: "unavailable" };

/**
 * `ada@example.test` → `a••@example.test`. Enough for the subscriber to
 * recognize the address, not enough to be a useful scrape target from a
 * shoulder-surfed screen.
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "•••";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const visible = local.slice(0, 1);
  return `${visible}${"•".repeat(Math.max(2, Math.min(local.length - 1, 6)))}@${domain}`;
}

export function resolveUnsubscribeTarget(
  token: string | null | undefined,
  options: { now?: number } = {},
): UnsubscribeTarget {
  const verification = verifyUnsubscribeToken(token, {
    now: options.now,
    maxAgeSeconds: UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS,
  });
  if (!verification.ok) {
    if (verification.reason === "expired") return { kind: "expired" };
    if (verification.reason === "missing_secret") return { kind: "unavailable" };
    return { kind: "invalid" };
  }
  return {
    kind: "valid",
    claims: verification.claims,
    maskedEmail: maskEmail(verification.claims.email),
  };
}

export interface ConfirmUnsubscribeResult {
  outcome:
    | "unsubscribed"
    | "already_unsubscribed"
    | "not_found"
    | "expired"
    | "invalid"
    | "unavailable"
    | "error";
  maskedEmail: string | null;
}

/**
 * Confirms the unsubscribe. Idempotent: a second POST (double-click, reload of
 * a submitted form) reports `already_unsubscribed` rather than failing.
 */
export async function confirmUnsubscribe(input: {
  token: string | null | undefined;
  now?: number;
}): Promise<ConfirmUnsubscribeResult> {
  const target = resolveUnsubscribeTarget(input.token, { now: input.now });
  if (target.kind === "expired" || target.kind === "invalid" || target.kind === "unavailable") {
    return { outcome: target.kind, maskedEmail: null };
  }

  const status: NewsletterUnsubscribeStatus = await unsubscribeNewsletter({
    email: target.claims.email,
    consentVersion: target.claims.consentVersion,
  });

  if (status === "error") return { outcome: "error", maskedEmail: target.maskedEmail };
  return { outcome: status, maskedEmail: target.maskedEmail };
}
