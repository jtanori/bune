import { isStaff } from "@/modules/auth/permissions";

/**
 * ISS-181 / ACCOUNT-AUDIT U-C02 — can this caller see this order?
 *
 * The API route already implemented this correctly; the page did not, and
 * rendered any order to anyone. That divergence is the whole reason this
 * lives in one place now: there is exactly one rule, and both transports call
 * it. A second implementation would drift again.
 *
 * Every denial is the *same* answer — 404, never 403 — because order numbers
 * are guessable (`ORD-${Date.now().toString(36)}-${4 random chars}`) and a
 * different response for "exists but not yours" confirms existence, which is
 * what makes enumeration worth attempting. The caller decides how to render
 * "not found"; this module only answers whether the order is theirs.
 *
 * Guests are supported deliberately: a buyer who checked out without an
 * account has no session to prove ownership with, and the confirmation page is
 * where they collect their download. They prove it with the order number plus
 * the email they paid with. That is not a strong proof — order number plus
 * email is two facts an attacker who has the email could combine — so this is
 * a "reduce enumeration" control, not an authentication boundary. The strong
 * fix is a signed per-order token in the confirmation email; see ISS-181's
 * residual note.
 */

/** The only two columns authorization depends on. */
export interface AuthorizableOrder {
  userId: string | null;
  guestEmail: string | null;
}

export type OrderAccess =
  | { allowed: true; reason: "staff" | "owner" | "guest_proof" }
  | { allowed: false };

/** Minimal caller shape; avoids coupling this module to the full session type. */
export interface OrderCaller {
  id: string;
  role: string;
}

export interface GuestProof {
  /** Email the buyer paid with, compared case-insensitively. */
  email?: string | null;
}

const DENIED: OrderAccess = { allowed: false };

function normalizeEmail(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

/**
 * @param order     The order row, or null when the number matched nothing.
 * @param caller    The signed-in caller, or null for an anonymous request.
 * @param guestProof Proof supplied by an anonymous caller, if any.
 */
export function canAccessOrder(
  order: AuthorizableOrder | null | undefined,
  caller: OrderCaller | null | undefined,
  guestProof?: GuestProof,
): OrderAccess {
  // A missing order is denied before anything else, so no branch below can
  // accidentally treat "not found" as "not restricted".
  if (!order) return DENIED;

  if (caller && isStaff(caller.role)) {
    return { allowed: true, reason: "staff" };
  }

  if (order.userId) {
    // Owned by an account: only that account (or staff, above) may read it.
    // A guest proof does not override account ownership — otherwise knowing
    // someone's email would be enough to read their account's orders.
    if (caller && caller.id === order.userId) {
      return { allowed: true, reason: "owner" };
    }
    return DENIED;
  }

  // Guest order: the proof must match the address the order was placed with.
  const proofEmail = normalizeEmail(guestProof?.email);
  const orderEmail = normalizeEmail(order.guestEmail);
  if (proofEmail && orderEmail && proofEmail === orderEmail) {
    return { allowed: true, reason: "guest_proof" };
  }

  return DENIED;
}

/**
 * Whether an anonymous caller needs to be prompted for a guest proof, as
 * opposed to being shown a not-found. Both render as 404 to a stranger; this
 * exists so the page can offer the email form instead of a dead end.
 */
export function isGuestProvenable(
  order: Pick<AuthorizableOrder, "userId"> | null | undefined,
): boolean {
  return Boolean(order && !order.userId);
}
