import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ISS-180 guards on the checkout action's *source*.
 *
 * The behaviour needs a live database to prove end to end, which the
 * integration suite does. But two of the failure modes here are
 * structural — they are one line away at all times, and both were nearly
 * missed while writing the fix:
 *
 *   1. reading identity from a form field instead of the session. That turns
 *      an identity fix into an impersonation hole, and it *passes* any test
 *      that only checks "the order got a userId".
 *   2. dropping `guestEmail` once `userId` is set. The order then belongs to
 *      the right person but the receipt and the payment-provider customer
 *      email go nowhere, because `customerEmail` is read from
 *      `order.guestEmail` (checkout/service.ts:195). Nothing fails loudly.
 *
 * A static assertion is the honest tool for these: they are invariants about
 * how the action is written, not about a value it returns.
 */
const source = readFileSync(
  path.resolve(process.cwd(), "src/app/actions/commerce.ts"),
  "utf8",
);

/** The `checkoutAction` body, so assertions cannot drift onto other actions. */
function checkoutActionBody(): string {
  const start = source.indexOf("export async function checkoutAction");
  expect(start).toBeGreaterThan(-1);
  const end = source.indexOf("\n}\n", start);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("Unit: checkout identity comes from the session (ISS-180)", () => {
  it("resolves the buyer with getCurrentUser", () => {
    expect(checkoutActionBody()).toContain("const buyer = await getCurrentUser()");
  });

  it("passes the resolved id as userId", () => {
    expect(checkoutActionBody()).toContain("userId: buyer?.id");
  });

  it("never reads a userId out of the form", () => {
    // The impersonation guard. `getCurrentUser()` is the only permitted source.
    expect(checkoutActionBody()).not.toMatch(/formData\.get\(\s*["']userId["']/);
  });

  it("still sends guestEmail so receipts are addressed", () => {
    // Regression: an earlier draft set `guestEmail: buyer ? undefined : email`,
    // which is correct about ownership and wrong about contact. Signed-in
    // buyers would have received no receipt at all.
    expect(checkoutActionBody()).toContain("guestEmail: email");
    expect(checkoutActionBody()).not.toMatch(/guestEmail:\s*buyer\s*\?/);
  });

  it("keeps the cart session-scoped", () => {
    // Deliberate: add/update/remove all resolve the cart from the cookie
    // session, so checkout using the user cart alone would empty a signed-in
    // buyer's basket at the last step.
    expect(checkoutActionBody()).toContain("cartService.getOrCreateGuestCart(sessionId)");
  });
});

describe("Unit: checkout consent is still read before identity (G-C05)", () => {
  it("calls requireCheckoutConsent at the top of the action", () => {
    const body = checkoutActionBody();
    const consentAt = body.indexOf("requireCheckoutConsent");
    const buyerAt = body.indexOf("getCurrentUser");
    expect(consentAt).toBeGreaterThan(-1);
    expect(buyerAt).toBeGreaterThan(-1);
    // G-C05 requires consent to be settled before any cart or provider work.
    // Adding the identity lookup must not move it below that line.
    expect(consentAt).toBeLessThan(buyerAt);
  });
});
