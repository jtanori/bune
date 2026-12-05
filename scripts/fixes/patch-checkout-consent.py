#!/usr/bin/env python3
"""Fix 07 — Hoist consent resolution above cart/provider work (G-C05).

Idempotent patcher. Usage:
    python3 scripts/fixes/patch-checkout-consent.py [--dry-run]

After PR #72, `createCheckoutSession` calls `requireCheckoutConsent`, then does
`getCart` + `paymentService.isConfigured`, and only resolves the legal bundle
*lazily inside* `createOrder` — which runs once per attempt, so a cancelled
retry reads the bundle up to three times. A missing bundle still fails closed,
so this is ordering/cost, not a hole. The patch resolves the bundle once, up
front, before any cart or provider work.
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
DRY = "--dry-run" in sys.argv
TARGET = ROOT / "src/modules/checkout/service.ts"

HEAD_OLD = """  requireCheckoutConsent(input);
  const cart = await cartService.getCart(input.cartId);"""
HEAD_NEW = """  requireCheckoutConsent(input);
  // Audit G-C05: resolve readiness once, before any cart/provider work. A
  // missing bundle fails closed here instead of after stock is touched, and
  // cancelled retries reuse this snapshot instead of re-reading the bundle.
  const consent = await resolveCheckoutConsent(await readLegalBundle(input.locale));
  const cart = await cartService.getCart(input.cartId);"""

CREATE_OLD = """  const createOrder = async (idempotencyKey: string) => {
    // Only a new attempt needs current readiness and a new acceptance snapshot.
    // Existing orders (including settled replays) keep their original consent;
    // policy edits/outages cannot retroactively make a paid order un-replayable.
    const consent = resolveCheckoutConsent(await readLegalBundle(input.locale));
    return orderService.checkout({ ...checkoutInput, consent, idempotencyKey });
  };"""
CREATE_NEW = """  // Only new attempts create an order; the consent snapshot above is captured
  // once per submission so cancelled retries cannot pick up a policy edit.
  const createOrder = async (idempotencyKey: string) =>
    orderService.checkout({ ...checkoutInput, consent, idempotencyKey });"""

text = TARGET.read_text()
if "Audit G-C05" in text:
    print("   = src/modules/checkout/service.ts  [skip: already hoisted]")
    raise SystemExit(0)

missing = [label for label, needle in
           (("requireCheckoutConsent head", HEAD_OLD), ("createOrder closure", CREATE_OLD))
           if needle not in text]
if missing:
    print(f"   ! src/modules/checkout/service.ts: anchor missing ({', '.join(missing)}) — patch by hand")
    raise SystemExit(1)

text = text.replace(HEAD_OLD, HEAD_NEW, 1).replace(CREATE_OLD, CREATE_NEW, 1)
if DRY:
    print("   + src/modules/checkout/service.ts  (hoist consent; dry-run)")
else:
    TARGET.write_text(text)
    print("   + src/modules/checkout/service.ts  (consent hoisted above cart/provider work)")
