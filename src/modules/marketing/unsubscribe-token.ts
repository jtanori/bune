import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Stateless unsubscribe tokens (ISS-127 AC-06).
 *
 * ## Why a signed token rather than a row of random strings
 *
 * An unsubscribe link has to work from an email that may be read months later,
 * on a device with no session, and it must not require a database lookup to
 * decide whether the link is *authentic* — only to decide whether the address
 * is subscribed. A token that carries the address it acts on, signed with a
 * server secret, gives that: unforgeable without the secret, verifiable before
 * any query, and impossible to retarget at a different subscriber.
 *
 * ## Format (fixed, and the contract tests assert it)
 *
 * ```
 * payload = `${normalizedEmail}|${consentVersion}|${issuedAtSeconds}`
 * token   = base64url(payload) + "." + base64url(HMAC-SHA256(payload, SECRET))
 * ```
 *
 * - The signature is compared with `timingSafeEqual`, so a verifier cannot be
 *   used as a byte-at-a-time oracle.
 * - `issuedAt` must be inside `UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS` (180 days);
 *   older tokens are *expired*, not invalid, and the page says so. A link in a
 *   two-year-old promotional email should not silently do nothing.
 * - A token from the future by more than `FUTURE_SKEW_SECONDS` is rejected, so a
 *   clock-skewed token cannot become permanent.
 * - `UNSUBSCRIBE_SECRET` is required wherever mail is actually delivered:
 *   production fails closed. Development falls back to a fixed, obviously fake
 *   secret so `npm run dev` works without ceremony — the same pattern
 *   `orders/order-proof.ts` uses, and for the same reason.
 *
 * ## What this is not
 *
 * It is not a login. Possession of the link authorizes one action (unsubscribe
 * this address) and reveals nothing else; the confirmation page never renders
 * the address in full.
 */

export const UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days
export const UNSUBSCRIBE_TOKEN_FUTURE_SKEW_SECONDS = 300;
export const UNSUBSCRIBE_DEVELOPMENT_SECRET = "development-unsubscribe-secret";

export interface UnsubscribeClaims {
  email: string;
  consentVersion: string;
  issuedAt: number;
}

export type UnsubscribeVerification =
  | { ok: true; claims: UnsubscribeClaims }
  | { ok: false; reason: "malformed" | "tampered" | "expired" | "missing_secret" };

function present(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * The signing secret, or `null` when it is absent where it is required.
 *
 * `requireInProduction` is explicit rather than read from `NODE_ENV` here so the
 * caller (mail composer, token verifier) states its own policy and the rule is
 * testable without mutating the process environment.
 */
export function unsubscribeSecret(options: { requireInProduction?: boolean } = {}): string | null {
  const configured = process.env.UNSUBSCRIBE_SECRET;
  if (present(configured)) return configured!.trim();
  if (options.requireInProduction && process.env.NODE_ENV === "production") return null;
  return UNSUBSCRIBE_DEVELOPMENT_SECRET;
}

function sign(payload: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(payload, "utf8").digest();
}

/** True when a value is safe to place in a `|`-delimited payload. */
function claimSafe(value: string): boolean {
  return value.length > 0 && !value.includes("|") && !/[\r\n]/.test(value);
}

/**
 * Signs claims into a URL-safe token. Returns `null` when the deployment has no
 * secret to sign with (production without `UNSUBSCRIBE_SECRET`), which callers
 * must treat as "cannot produce a working opt-out link" — not as a reason to
 * send a link that will never verify.
 */
export function issueUnsubscribeToken(
  claims: UnsubscribeClaims,
  secret: string | null = unsubscribeSecret({ requireInProduction: true }),
): string | null {
  if (!secret) return null;
  const email = claims.email.trim().toLowerCase();
  if (!claimSafe(email) || !claimSafe(claims.consentVersion)) return null;
  if (!Number.isInteger(claims.issuedAt) || claims.issuedAt <= 0) return null;

  const payload = `${email}|${claims.consentVersion}|${claims.issuedAt}`;
  const encodedPayload = Buffer.from(payload, "utf8").toString("base64url");
  const signature = sign(payload, secret).toString("base64url");
  return `${encodedPayload}.${signature}`;
}

/**
 * Verifies a token. Never throws: this is reachable from an unauthenticated URL,
 * so anything unexpected is a denial.
 */
export function verifyUnsubscribeToken(
  token: string | null | undefined,
  options: {
    now?: number;
    secret?: string | null;
    maxAgeSeconds?: number;
  } = {},
): UnsubscribeVerification {
  if (!token || typeof token !== "string") return { ok: false, reason: "malformed" };

  const secret =
    options.secret === undefined ? unsubscribeSecret({ requireInProduction: true }) : options.secret;
  if (!secret) return { ok: false, reason: "missing_secret" };

  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return { ok: false, reason: "malformed" };
  const encodedPayload = token.slice(0, dot);
  const encodedSignature = token.slice(dot + 1);

  let payload: string;
  let provided: Buffer;
  try {
    payload = Buffer.from(encodedPayload, "base64url").toString("utf8");
    provided = Buffer.from(encodedSignature, "base64url");
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!payload) return { ok: false, reason: "malformed" };

  const expected = sign(payload, secret);
  // Length check first: timingSafeEqual throws on unequal lengths, and a short
  // signature is a malformed token rather than a near miss.
  if (provided.length !== expected.length) return { ok: false, reason: "tampered" };
  if (!timingSafeEqual(provided, expected)) return { ok: false, reason: "tampered" };

  const parts = payload.split("|");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const [email, consentVersion, issuedAtRaw] = parts as [string, string, string];
  if (!claimSafe(email) || !claimSafe(consentVersion)) return { ok: false, reason: "malformed" };

  const issuedAt = Number.parseInt(issuedAtRaw, 10);
  if (!Number.isFinite(issuedAt) || issuedAt <= 0 || !/^\d+$/.test(issuedAtRaw)) {
    return { ok: false, reason: "malformed" };
  }

  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  const maxAge = options.maxAgeSeconds ?? UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS;
  if (issuedAt > nowSeconds + UNSUBSCRIBE_TOKEN_FUTURE_SKEW_SECONDS) {
    return { ok: false, reason: "expired" };
  }
  if (nowSeconds - issuedAt > maxAge) return { ok: false, reason: "expired" };

  return { ok: true, claims: { email, consentVersion, issuedAt } };
}

/**
 * Absolute unsubscribe URL for an email. The locale is part of the path because
 * the page is localized; `siteUrl()` is resolved by the caller so this module
 * stays free of Next imports and unit-testable.
 */
export function buildUnsubscribeUrl(input: {
  baseUrl: string;
  locale: string;
  email: string;
  consentVersion: string;
  issuedAt?: number;
  secret?: string | null;
}): string | null {
  const token = issueUnsubscribeToken(
    {
      email: input.email,
      consentVersion: input.consentVersion,
      issuedAt: input.issuedAt ?? Math.floor(Date.now() / 1000),
    },
    input.secret === undefined ? unsubscribeSecret({ requireInProduction: true }) : input.secret,
  );
  if (!token) return null;
  const base = input.baseUrl.replace(/\/+$/, "");
  const locale = input.locale.replace(/^\/+|\/+$/g, "");
  return `${base}/${locale}/unsubscribe?token=${encodeURIComponent(token)}`;
}
