#!/usr/bin/env python3
"""Fix 07 — co-locate checkout consent with the side effect it guards (G-C05).

Idempotent patcher. Usage:
    python3 scripts/fixes/patch-checkout-consent.py [--dry-run]

Before this patch `createCheckoutSession` resolved the legal bundle *inside*
`createOrder`, so a cancelled retry read the bundle once per attempt (up to 3
extra DB reads). The first attempt at this fix hoisted the whole *resolution*
above the cart read — and broke a real durability contract:

    a paid order whose policy later went live-unready must still replay.
    `checkout-consent.test.ts` > "handles paid replay after legal becomes
    live-unready without rewriting consent" caught it in CI.

`resolveCheckoutConsent` throws `legal_unavailable`, so hoisting it makes a
settled replay un-replayable. The correct shape is to hoist only the *read*
(`readLegalBundle` never throws — an outage returns `databaseAvailable:false`)
and keep the *resolution* lazy, inside `createOrder`, where it only runs for a
new order. One read, no regressions. This script applies that shape and also
repairs the over-eager variant if it is already present.
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
DRY = "--dry-run" in sys.argv
TARGET = ROOT / "src/modules/checkout/service.ts"
LABEL = "src/modules/checkout/service.ts"

READ_AND_RESOLVE = """  // Audit G-C05: resolve readiness once, before any cart/provider work. A
  // missing bundle fails closed here instead of after stock is touched, and
  // cancelled retries reuse this snapshot instead of re-reading the bundle.
  const consent = await resolveCheckoutConsent(await readLegalBundle(input.locale));"""

HOISTED_READ = """  // Audit G-C05: read the bundle exactly once, up front, so cancelled retries
  // cannot re-read it per attempt. readLegalBundle never throws (an outage
  // returns databaseAvailable:false), so hoisting the read is safe; the
  // *resolution* stays lazy below, because a settled replay must never be
  // blocked by a policy edit or outage that happened after the customer paid.
  const legalBundle = await readLegalBundle(input.locale);"""

LAZY_RESOLVE_OLD = """  // Only new attempts create an order; the consent snapshot above is captured
  // once per submission so cancelled retries cannot pick up a policy edit.
  const createOrder = async (idempotencyKey: string) =>
    orderService.checkout({ ...checkoutInput, consent, idempotencyKey });"""

LAZY_RESOLVE_NEW = """  // Only new attempts create an order, so only they need current readiness and
  // a fresh acceptance snapshot. Existing orders — including settled replays —
  // keep their original consent: policy edits and outages must not retroactively
  // make a paid order un-replayable. The bundle itself was read once above.
  const createOrder = async (idempotencyKey: string) =>
    orderService.checkout({
      ...checkoutInput,
      consent: resolveCheckoutConsent(legalBundle),
      idempotencyKey,
    });"""

HEAD_OLD = """  requireCheckoutConsent(input);
  const cart = await cartService.getCart(input.cartId);"""

HEAD_NEW = """  requireCheckoutConsent(input);
""" + HOISTED_READ + """
  const cart = await cartService.getCart(input.cartId);"""

SETTLED_REGRESSION_NOTE = """    // Only a new attempt needs current readiness and a new acceptance snapshot.
    // Existing orders (including settled replays) keep their original consent;
    // policy edits/outages cannot retroactively make a paid order un-replayable.
    const consent = resolveCheckoutConsent(await readLegalBundle(input.locale));"""

text = TARGET.read_text()
original = text
notes = []

# Repair path: the over-eager variant that hoisted resolution above the cart.
if READ_AND_RESOLVE in text:
    text = text.replace(READ_AND_RESOLVE, HOISTED_READ, 1)
    notes.append("demoted hoisted resolution back to a hoisted read")
if LAZY_RESOLVE_OLD in text:
    text = text.replace(LAZY_RESOLVE_OLD, LAZY_RESOLVE_NEW, 1)
    notes.append("resolution restored inside createOrder")

# Fresh path: untouched service.
if "Audit G-C05" not in text and HEAD_OLD in text and SETTLED_REGRESSION_NOTE in text:
    text = text.replace(HEAD_OLD, HEAD_NEW, 1)
    text = text.replace(SETTLED_REGRESSION_NOTE, "    const consent = resolveCheckoutConsent(legalBundle);", 1)
    notes.append("read hoisted above cart work; resolution kept lazy")

if text == original:
    if "Audit G-C05" in original:
        print(f"   = {LABEL}  [skip: already correct]")
        raise SystemExit(0)
    print(f"   ! {LABEL}: no known shape matched — patch by hand")
    raise SystemExit(1)

if DRY:
    print(f"   + {LABEL}  ({'; '.join(notes)}; dry-run)")
else:
    TARGET.write_text(text)
    print(f"   + {LABEL}  ({'; '.join(notes)})")
