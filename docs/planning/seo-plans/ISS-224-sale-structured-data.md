# ISS-224 — Sale price in structured data (`StrikethroughPrice` + validity window)

**Severity:** M · **Release:** R3 · **Epic:** EPIC-015
**Register row:** [`ISS-224`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO15`
**Plan status:** reviewed

---

## 1. Goal

A product on sale is marked up as an active price plus a typed strikethrough
price with a bounded validity window — **without** ever letting a display price
become `Offer.price`.

## 2. Current state

`src/modules/seo/json-ld.ts`:

```ts
function offerNode(offer) {
  return { "@type": "Offer", price: toPrice(offer.priceInCents),
           priceCurrency: offer.currency,
           availability: … };
}
```

Doc comment: _"`compareAtPriceInCents` is a display-only 'was' price and is never
emitted as an Offer price (SEO-AC-02)."_

`productVariants.compareAtPriceInCents` exists
(`src/infrastructure/db/schema.ts:291`) and is used only for display
(`src/modules/catalog/browse.ts`, `marketing-prompts.ts` detects a sale when
`compareAtPriceInCents > priceInCents`).

**There is no sale-end column anywhere.** `ADR-024` states the Metadata +
JSON-LD decision; `SEO-AC-02` in `docs/specs/PAGES_SPEC.md` §6 is the contract
that says display price ≠ offer price.

## 3. Constraints

- **This is a contract change.** `ADR-024` and `ISS-113` deliberately keep the
  strikethrough out of structured data so a display price can never be mistaken
  for the charged price. The amendment must **preserve** that rule.
- **Money is server-authoritative** (`ADR-007`): `priceInCents` is what checkout
  charges; the markup must read the same value.
- **`priceValidUntil` in the past suppresses the snippet** (Google). Emitting a
  sale without a future end date is worse than not emitting it.
- **`ISS-233`** must land first so the price the markup sees is the price the
  buy box renders.
- Existing unit tests assert the exact `Offer` key set
  (`tests/unit/seo.test.ts`: `["@type","availability","price","priceCurrency"]`)
  — they will need to change **deliberately**, which is the signal that this is
  a contract change and not a tweak.

## 4. Design

**Decision 1 — where does the sale end date live?**
Rejected: a global "sales end at" setting — sales end per product.
Rejected: reuse `compareAtPriceInCents` presence as the sale signal — it has
none, so a permanent "was" price would emit an endless sale.
Chosen: `product_variants.saleEndsAt timestamptz null`. A sale is
`compareAtPriceInCents > priceInCents AND saleEndsAt > now()`. Absent or past
end date ⇒ no sale markup. `validFrom` is omitted (optional; Google wants both,
but an unknown start is better than a fabricated one) — this is a deliberate
deviation and must be stated in the ADR amendment.

**Decision 2 — markup shape** (per Google Search Central, merchant listing):

```jsonc
"offers": {
  "@type": "Offer",
  "price": 39.99,                       // ALWAYS priceInCents
  "priceCurrency": "USD",
  "availability": "https://schema.org/InStock",
  "priceSpecification": {               // additive, never replaces price
    "@type": "UnitPriceSpecification",
    "priceType": "https://schema.org/StrikethroughPrice",
    "price": 59.00,                     // compareAt
    "priceCurrency": "USD"
  },
  "validThrough": "2026-12-31T23:59:59+00:00"   // on Offer: price is the sale
}
```

Both properties go on `Offer` because `Offer.price` is the active sale price;
`priceValidUntil` is _not_ applicable to `PriceSpecification`, which is why
`validThrough` is used.

**Decision 3 — the guard test is the contract test.**
`offerNode` gains an invariant assertion (unit-tested): for every emitted offer,
`offers.price === priceInCents / 100` regardless of inputs. If that ever fails,
the amendment was violated, not merely refactored.

**Decision 4 — ADR amendment text (drafted, to be reviewed with the issue).**

> **Amendment 2026-12-XX (ISS-224).** `Offer.price` remains derived **only**
> from `priceInCents`; no display field may ever populate it (SEO-AC-02,
> unchanged). A reduced price MAY be expressed as a _separate_
> `UnitPriceSpecification` with `priceType: StrikethroughPrice`, and only while
> `saleEndsAt` is in the future, in which case `Offer.validThrough` carries the
> end date. Absent a future end date, no strikethrough is emitted. `validFrom`
> is omitted until a sale-start field exists.

## 5. Steps

| #   | Step                                                                                           | Files                                               | Done when                                           |
| --- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------- |
| 1   | Draft + adopt the ADR-024 amendment **(before code)**                                          | `docs/adr/ADR-024-seo-structured-data.md`           | Amendment merged with the issue reference           |
| 2   | Expand-phase migration: `saleEndsAt timestamptz null` on `product_variants`                    | `drizzle/`, `schema.ts`                             | Column exists, nullable, no backfill                |
| 3   | Admin: sale end date field on the variant editor (optional, only meaningful with a compare-at) | `admin/products/[id]/edit/product-details-form.tsx` | Field saves; clears to null                         |
| 4   | `offerNode` gains an optional sale spec + `validThrough`, gated on `saleEndsAt > now()`        | `src/modules/seo/json-ld.ts`                        | Active sale → spec; no/past end → none              |
| 5   | Invariant: `price` always `priceInCents`                                                       | same                                                | Unit test asserts across inputs                     |
| 6   | Pass `saleEndsAt` through the PDP data loader                                                  | `product-data.ts`, `products/[slug]/page.tsx`       | JSON-LD sees it                                     |
| 7   | Update the existing key-set test **deliberately** with a comment pointing at the amendment     | `tests/unit/seo.test.ts`                            | Test documents the contract, not the implementation |

## 6. Step evaluation against §1

- Step 1 is not ceremony: without the amendment the code change contradicts a
  written rule, and the next reviewer would (correctly) revert it.
- Step 3 is what makes step 4 possible for an operator. Without a UI, the column
  is a DBA-only feature — which is the `F-SEO-ADM` defect class again.
- Step 4 alone would emit sales for permanent strikethroughs; the `saleEndsAt`
  gate is the difference between a correct feature and an endless false sale.
- Step 5 converts the contract into an executable assertion — the only form of
  "we will not regress this" that survives.
- Step 7 is deliberate: the existing test asserts the _old_ contract, and
  changing it without a pointer would look like the test was weakened.

## 7. Edge cases

| Case                                           | Handling                                                                                                |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `compareAt <= price`                           | Not a sale; no spec (already the display rule)                                                          |
| `saleEndsAt` null                              | No spec — never invent an end date                                                                      |
| `saleEndsAt` in the past                       | No spec                                                                                                 |
| `saleEndsAt` exactly now                       | Treated as ended (`>` comparison, documented)                                                           |
| Sale ends while a crawler holds a cached page  | `force-dynamic`; next fetch is correct                                                                  |
| Multi-variant product, one on sale             | Per-variant offers; only those variants carry the spec                                                  |
| Currency mismatch between price and compare-at | Impossible (same row); asserted                                                                         |
| Price changed without updating the end date    | Still a sale until the date; the admin shows a warning when `compareAt` is set and `saleEndsAt` is null |

## 8. Test plan

| Level       | File                                                     | Asserts                                                                                                            |
| ----------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Unit        | `tests/unit/seo.test.ts` (extend)                        | `price` invariant; spec emitted only for a future end; past/null end omits it; key set updated with a comment      |
| Unit        | `tests/unit/seo-sale-spec.test.ts` (new, optional split) | Edge table above. Dates are `now ± 1h`, never exactly `now` — a test on the boundary races the clock (review F-05) |
| Integration | `tests/integration/admin-product.test.ts` (extend)       | `saleEndsAt` round-trips; checkout charges `priceInCents`                                                          |
| E2E         | `tests/e2e/seo-metadata.spec.ts` (extend)                | Sold-in PDP JSON-LD parses with the spec                                                                           |

## 9. Rollback

The column is additive. Reverting `offerNode` restores the previous markup; the
column becomes dormant. The ADR amendment would need a second amendment —
noted as the cost of the decision.

## 10. Acceptance criteria

- `AC-01` ADR-024 is amended before code lands, stating that `Offer.price` is
  only ever `priceInCents` and the strikethrough is a separate typed spec.
- `AC-02` Active sale (compare-at > price **and** `saleEndsAt` in the future)
  emits `priceSpecification` (`priceType: StrikethroughPrice`) and
  `validThrough` in ISO 8601 with timezone.
- `AC-03` Null or past `saleEndsAt` emits **no** sale specification.
- `AC-04` `Offer.price` equals `priceInCents` in every case (invariant test).
- `AC-05` Checkout still charges `priceInCents`; no money path reads the
  strikethrough.
- `AC-06` The admin exposes a sale end date and warns when `compareAt` is set
  without one.
- `AC-07` `tests/unit/seo.test.ts`'s key-set assertion is updated with a comment
  referencing the amendment (not silently deleted).

## 11. Review outcome

The adversarial pass changed two things:

1. **`priceValidUntil` was the first choice and is wrong.** Google documents
   that `priceValidUntil` does not apply to `PriceSpecification`; with the spec
   present, the correct property is `validThrough` on the offer/spec. The plan
   corrected the property before it became a subtle "rich results show nothing"
   bug.
2. **`validFrom` was initially required.** Google recommends both ends of the
   window. But there is no sale-start column, and fabricating one (e.g. the
   `updated_at`) would make the markup claim something untrue. The plan now
   omits it deliberately **and says so in the amendment**, rather than leaving
   a silent deviation.
