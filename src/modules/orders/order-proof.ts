import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * ISS-181 / ACCOUNT-AUDIT U-C02 — a signed token that proves a caller placed a
 * given order.
 *
 * ## Why a signed token instead of "order number + email"
 *
 * The audit's suggested guest proof was order number plus the email the buyer
 * paid with. That is weak in the specific way that matters: the email address
 * is not a secret, and the order number is guessable
 * (`ORD-${Date.now().toString(36)}-${4 chars}`). Together they are two
 * low-entropy facts, and anyone who has both — a forwarded receipt, a shared
 * inbox, a support thread — can read the order. It also cannot be checked
 * without asking the buyer to type their email into a form on a page they were
 * redirected to, which degrades the one moment the storefront should feel
 * finished.
 *
 * A token signed with a server secret solves both: it is unguessable, it needs
 * no interaction, and it is scoped to exactly one order.
 *
 * ## Design
 *
 * - Payload is `<orderId>.<issuedAtSeconds>`. The order **id** (a UUID) is
 *   signed, not the order number: the id is not enumerable even if the number
 *   is guessed, and it cannot be swapped for another order.
 * - MAC is HMAC-SHA256 over the payload, hex.
 * - Verification is constant-time and rejects a token for a different order.
 * - An expiry is checked, but generously: the confirmation page is re-visited
 *   from an email weeks later, so the token is valid as long as the link in the
 *   confirmation email ought to be. `ORDER_PROOF_TTL_SECONDS` can tighten it.
 *
 * ## What this is not
 *
 * It is not authentication of the *person*; it is proof of possession of a
 * link the merchant sent. That is the correct threat model for a receipt page:
 * the risk being mitigated is enumeration by a stranger, not a buyer handing
 * their own receipt to someone else.
 */

const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 180; // 180 days

/**
 * The signing secret. Deliberately fails closed in production rather than
 * falling back to a constant — a hardcoded default would make every token
 * forgeable, and a token nobody can forge is the entire point.
 */
function secret(): string {
  const value = process.env.ORDER_PROOF_SECRET ?? process.env.BETTER_AUTH_SECRET;
  if (value && value.length > 0) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "ORDER_PROOF_SECRET (or BETTER_AUTH_SECRET) must be set to sign order proofs.",
    );
  }
  // Development/test only. Deterministic so a dev can reload the page.
  return "development-order-proof-secret";
}

function ttlSeconds(): number {
  const raw = process.env.ORDER_PROOF_TTL_SECONDS;
  if (!raw) return DEFAULT_TTL_SECONDS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TTL_SECONDS;
}

function mac(payload: string): string {
  return createHmac("sha256", secret()).update(payload, "utf8").digest("hex");
}

/** Issue a proof for an order id. Safe to embed in a URL. */
export function issueOrderProof(orderId: string, now: number = Date.now()): string {
  const issuedAt = Math.floor(now / 1000);
  const payload = `${orderId}.${issuedAt}`;
  // Base64url so the token has no characters needing escaping in a link.
  return Buffer.from(`${payload}.${mac(payload)}`, "utf8").toString("base64url");
}

/**
 * Whether `proof` authorizes access to `orderId`.
 *
 * Returns false for anything malformed — a bad token is a denial, never a
 * crash, because this is reachable from an unauthenticated URL.
 */
export function verifyOrderProof(
  proof: string | null | undefined,
  orderId: string,
  now: number = Date.now(),
): boolean {
  if (!proof || !orderId) return false;

  let decoded: string;
  try {
    decoded = Buffer.from(proof, "base64url").toString("utf8");
  } catch {
    return false;
  }

  const parts = decoded.split(".");
  if (parts.length !== 3) return false;

  const [signedOrderId, issuedAtRaw, providedMac] = parts as [string, string, string];

  // Bind the token to this order before doing any crypto: a valid token for
  // order A must never authorize order B.
  if (signedOrderId !== orderId) return false;

  const expectedMac = mac(`${signedOrderId}.${issuedAtRaw}`);
  const a = Buffer.from(providedMac, "utf8");
  const b = Buffer.from(expectedMac, "utf8");
  if (a.length !== b.length) return false;
  if (!timingSafeEqual(a, b)) return false;

  const issuedAt = Number.parseInt(issuedAtRaw, 10);
  if (!Number.isFinite(issuedAt)) return false;
  const nowSeconds = Math.floor(now / 1000);
  // Reject a token from the future by more than clock skew: it would otherwise
  // never expire.
  if (issuedAt > nowSeconds + 300) return false;
  if (nowSeconds - issuedAt > ttlSeconds()) return false;

  return true;
}

/** Cookie name holding a set of proofs for orders this browser placed. */
export const ORDER_PROOF_COOKIE = "commerce_order_proofs";

/**
 * The proofs are stored as one cookie holding a comma-separated list, because
 * a browser may place more than one order (and tests create several). Bounded
 * so the cookie cannot grow without limit.
 */
const MAX_PROOFS = 8;

export function parseProofCookie(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(-MAX_PROOFS);
}

export function appendProofCookie(
  existing: string | null | undefined,
  proof: string,
): string {
  const proofs = parseProofCookie(existing);
  if (proofs.includes(proof)) return proofs.join(",");
  // Keep only the most recent: an old proof also expires, and a small cookie
  // survives every proxy in the chain.
  const next = [...proofs, proof].slice(-MAX_PROOFS);
  return next.join(",");
}

/** True when any stored proof authorizes this order. */
export function hasValidStoredProof(
  raw: string | null | undefined,
  orderId: string,
  now: number = Date.now(),
): boolean {
  return parseProofCookie(raw).some((proof) => verifyOrderProof(proof, orderId, now));
}
