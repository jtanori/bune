# ISS-226 — Institutional page SEO authoring and conditional rules

**Severity:** M · **Release:** R3 · **Epic:** EPIC-015
**Register row:** [`ISS-226`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO-ADM03`, `F-SEO18`
**Plan status:** reviewed

---

## 1. Goal

Operators can override the SEO copy of institutional pages per locale, and can
express conditional product copy ("show a discount in the title while on sale")
that resolves at request time and never contradicts the page.

## 2. Current state

- Institutional titles/descriptions live **only** in `messages/{en,es-MX}.json`
  (`Home.heroTitle`, `Pages.aboutTitle`, …), consumed by `generateMetadata` in
  `home/page.tsx:42`, `about`, `contact`, `faq`, and — after `ISS-220` — the
  legal routes. Changing one is a source edit + deploy.
- Products have no conditional copy mechanism. `ISS-221` ships a resolver with
  `rule` and `template` seams that are currently `null`.
- What the schema can prove today: `compareAtPriceInCents` + (`ISS-224`)
  `saleEndsAt`, `products.createdAt`, `inventoryLevels.availableStock`,
  `products.productType`, `categories`, `products.isArchived`.
- **What it cannot prove: `isFeatured`.** `"featured"` is a _sort mode_
  (newest-first, `browse-filters.ts:77-84`); there is no column. Blocked —
  `ISS-235` owns the merchandising model.

## 3. Constraints

- **`ADR-035`** — page SEO is policy an operator owns; it belongs in the DB with
  audit rows, **not** in `messages/*.json` (which would be a redeploy) and not in
  `brandConfig`.
- **`I18N-01`** — overrides are per locale; an `es-MX` override must exist
  independently of `en`.
- **`ADR-032`** — legal pages are **excluded** from overridable copy: their
  wording is owned by the legal pack (`ISS-220` reads the bundle). This plan
  covers home/about/contact/FAQ only.
- **Never store resolved text** (the central lesson of §4B): a rule that writes
  "On sale" into the title keeps saying it after the sale ends.
- **`ISS-233` is a hard dependency** — conditional price copy must read the same
  row the buy box reads. `ISS-221` (resolver seam), `ISS-223` (variables) and
  `ISS-224` (the sale condition's `saleEndsAt`) must precede it.
- Conditional copy must not contradict the visible page (Google demotes it).

## 4. Design

**Decision 1 — storage for page overrides.**

```sql
page_seo (
  id uuid pk, locale varchar(20) not null,
  path text not null,                     -- '/', '/about', '/contact', '/faq'
  title text null, description text null,
  unique (locale, path)
)
```

Rejected: nullable columns per page in a config table — does not extend to new
routes. Rejected: a JSON blob in `app_settings` — loses per-page audit
granularity and unique constraint.

**Decision 2 — rules are rows, resolution is code.**

```sql
seo_rule (
  id uuid pk,
  entity_type text not null,        -- 'product' | 'page'
  entity_id   uuid null,            -- null = applies to all of entity_type
  condition   text not null,        -- 'hasSale' | 'isNew' | 'isLowStock' |
                                    -- 'productType' | 'inCategory'
  condition_arg text null,          -- e.g. 'booking', category slug
  target      text not null,        -- 'title' | 'description'
  fragment    text not null,        -- 'On sale — {savePct}% off'
  priority    int not null default 0,
  enabled     boolean not null default true
)
```

Resolution (extends `ISS-221`'s resolver, which already has the seam):

```
manual override → enabled rules by priority → template → built-in
```

**Decision 3 — the condition set, and the two that are excluded.**
Five conditions implemented, each provable from a column:

| Condition     | Predicate                                                   | Source                                |
| ------------- | ----------------------------------------------------------- | ------------------------------------- |
| `hasSale`     | `compareAt > price AND saleEndsAt > now()`                  | `ISS-224`                             |
| `isNew`       | `products.createdAt > now() - INTERVAL 'NEW_DAYS days'`     | documented constant (`NEW_DAYS = 30`) |
| `isLowStock`  | `availableStock <= storePolicy.inventory.lowStockThreshold` | `src/config/policy.ts:17,33`          |
| `productType` | `products.productType = arg`                                | column                                |
| `inCategory`  | product's category slug = arg                               | FK                                    |

**Excluded, and why:**

- **`isFeatured`** — no column; `"featured"` is a _sort mode_
  (`src/modules/catalog/browse-filters.ts:77-84`). Blocked on `ISS-235`.
- **`isBackorder`** — **not expressible.** `reserveStock`
  (`src/modules/inventory/service.ts:59`) throws `InsufficientStockError` when
  `available < required`, and stock can never go negative, so "available < 0"
  is unreachable. Offering the condition would create a rule that can never
  match — worse than a missing one, because it looks like a capability.

**Decision 4 — fragments, not full titles.** A rule supplies a _fragment_
(`" — {savePct}% off"`), composed into the template result. A rule that supplies
a whole title would compete with the manual override and produce two sources of
truth for the same string.

**Decision 5 — one read.** The resolver is called from `generateMetadata` and
from the page through the `ISS-233` shared loader; the rule inputs (price,
stock, createdAt) are on that same object. **The test for this is AC-05.**

## 5. Steps

| #   | Step                                                                     | Files                                 | Done when                                                   |
| --- | ------------------------------------------------------------------------ | ------------------------------------- | ----------------------------------------------------------- |
| 1   | Expand-phase migrations: `page_seo`, `seo_rule`                          | `drizzle/`, `schema.ts`               | Tables + uniques exist                                      |
| 2   | `pageSeo` read path: override → i18n fallback, per locale                | `src/modules/seo/page-seo.ts` (new)   | Unit-tested fallback chain                                  |
| 3   | Editorial admin: `/admin/seo/pages` list + edit for 4 routes × 2 locales | new page                              | Saves; provenance label; `settings:manage` gated            |
| 4   | Rule CRUD + preview ("this rule currently produces: …")                  | `/admin/seo/rules` (new)              | Preview matches the resolver output exactly (same function) |
| 5   | Condition evaluators (five), pure                                        | `src/modules/seo/conditions.ts` (new) | Unit table per condition                                    |
| 6   | Wire into `resolveProductSeo` and the institutional `generateMetadata`   | `resolve.ts`, 4 route files           | Manual → rule → template → built-in observable              |
| 7   | Audit rows for page/rule changes                                         | actions                               | One row per change                                          |
| 8   | Guard: a condition not in the evaluator registry cannot be saved         | Zod enum from the registry            | Four rejection tests                                        |

## 6. Step evaluation against §1

- Steps 1–3 deliver the institutional half; step 2's fallback is what makes it
  safe to ship empty (no override ⇒ today's copy, unchanged).
- Step 4's _preview_ is the feature that makes rules usable: a condition that
  fires on 3 products out of 400 must be visible before it goes live.
- Step 6 is the only step that changes output.
- Step 8 prevents the excluded `isFeatured` from re-entering through an API call
  or an import — a UI-only exclusion is not an exclusion.

## 7. Edge cases

| Case                                                       | Handling                                                                |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| Override with a blank title                                | Normalizes to `NULL` (inherit), as in `ISS-221`                         |
| `es-MX` override absent, `en` present                      | Per-locale: `es-MX` renders the i18n copy, not the English override     |
| Two rules both firing on `title`                           | Both fragments compose in priority order; visible in the preview        |
| Rule references `{savePct}` but the product is not on sale | Condition `hasSale` prevents the fragment; variable never renders empty |
| `{savePct}` on a product without `saleEndsAt`              | `ISS-224` says "not a sale"; condition false; no fragment               |
| A rule whose `entity_id` product is deleted                | Rule orphaned; list shows "target missing"; resolution skips it         |
| `isLowStock` when stock is unknown/null                    | Condition is false (not "unknown-ish true") — documented                |
| Rules changing while a crawler holds a page                | Dynamic route; next fetch correct                                       |
| Legal pages                                                | Not offered as overridable; asserted in the admin list                  |

## 8. Test plan

| Level       | File                                              | Asserts                                                                             |
| ----------- | ------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Unit        | `tests/unit/seo-page-seo.test.ts` (new)           | Override/fallback per locale; blank→null                                            |
| Unit        | `tests/unit/seo-conditions.test.ts` (new)         | Five conditions, true/false/n-a; `isFeatured` and `isBackorder` unrepresentable     |
| Unit        | `tests/unit/seo-resolve.test.ts` (extend)         | Full precedence with a rule present                                                 |
| Integration | `tests/integration/admin-seo-rules.test.ts` (new) | CRUD, audit, capability                                                             |
| E2E         | `tests/e2e/seo-institutional.spec.ts` (new)       | Homepage override visible per locale                                                |
| E2E         | `tests/e2e/seo-conditional.spec.ts` (new)         | Sale ends (row updated) ⇒ "on sale" disappears; title % equals the rendered price % |

## 9. Rollback

Tables additive. Reverting the read path restores i18n copy for pages and no
rules for products. Rule rows remain but are unread.

## 10. Acceptance criteria

- `AC-01` `page_seo` overrides home/about/contact/FAQ per locale; null falls
  back to the existing i18n copy.
- `AC-02` Editing the homepage title in admin changes `/en` `<title>` and
  `og:title` on the next request; `es-MX` is unaffected until edited.
- `AC-03` Rules are stored as rules; ending a sale removes "on sale" copy with
  no operator action.
- `AC-04` The rule preview is produced by the same function that renders, and a
  test asserts equality.
- `AC-05` Conditional copy and the buy box derive from **one** product read
  (`ISS-233`); a test asserts the % in the title equals the % the page renders.
- `AC-06` `isFeatured` **and** `isBackorder` are not savable conditions (API,
  UI, import) — the Zod enum is derived from the evaluator registry.
- `AC-07` Legal pages are not overridable.
- `AC-08` Every change writes an audit row; actions re-check `settings:manage`.
- `AC-09` i18n parity + scanner green for all new operator strings.

## 11. Review outcome

The adversarial pass changed three things:

1. **Rules originally stored a resolved string.** Reviewing the sale scenario
   showed the title would keep saying "on sale" after the end date — the plan
   now stores fragments and resolves per request (AC-03).
2. **Legal pages were included in the overridable set.** That directly
   contradicts `ISS-220`'s ADR-032 constraint (legal wording is pack-owned).
   Excluded, with AC-07 asserting it so it cannot creep back.
3. **The rule preview was initially "render a sample".** Sampling drifts from
   production. AC-04 now requires the preview to call the _same_ resolver, and
   tests equality — a preview that lies is worse than none.
