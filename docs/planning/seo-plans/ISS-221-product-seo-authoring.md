# ISS-221 — Product SEO fields, precedence resolver, and the "SEO" tab

**Severity:** M · **Release:** R2 (with `ISS-229`, `ISS-233`, `ISS-223`) · **Epic:** EPIC-015
**Register row:** [`ISS-221`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO-ADM01`, `F-SEO18`
**Plan status:** reviewed

---

## 1. Goal

An operator can set a product's SEO title, description, canonical, noindex and
OG image from the admin, the resolver reports which level produced each value,
and clearing a field returns the product to inheritance.

## 2. Current state

- `products` (`src/infrastructure/db/schema.ts:248-276`) has `title`, `slug`,
  `description`, `metadata` (internal jsonb), `attributes` (public specs).
  **No SEO columns.**
- The product editor has exactly three tabs — `details`, `images`, `prompts`
  (`src/app/[locale]/admin/products/[id]/edit/page.tsx:205,220,237`).
- `updateProduct` (`src/modules/catalog/service.ts:271`) reconciles product
  scalars + variants + options in one transaction and takes a per-product
  advisory lock; it is called from `updateProductAction`
  (`src/app/actions/admin.ts:125`).
- The capability is **`catalog:manage`** (`src/modules/auth/permissions.ts:12`),
  held by `admin` and `owner`. _(The register said `products:write`; that
  capability does not exist — corrected here and in the register.)_
- Audit rows are written into `adminAuditLog` from settings
  (`src/modules/settings/service.ts:198`) and are the established pattern.
- `buildPageMetadata` emits `title`, `description`, canonical, OG/Twitter
  (`src/modules/seo/metadata.ts`). The PDP calls it from `generateMetadata`
  (`src/app/[locale]/products/[slug]/page.tsx:43`).

## 3. Constraints

- **`NULL` means inherit. Never copy a value in.** Shopify's model: an unset SEO
  title follows `products.title` forever; a copied one goes stale on rename.
  This is the single most important rule in the plan.
- **Precedence is `manual → rule → template → built-in`** and is _shown_ in the
  UI. Rules and templates are `ISS-226`/`ISS-223`; this plan ships the chain's
  first and last links plus the seam for the middle two.
- **`ISS-233` must land first** — the resolver reads the product row, and the
  page must read the same row.
- **`ISS-229` must ship in the same release** — the SEO tab is where a slug
  gets renamed.
- **`ADR-035` (settings classification):** these are _entity_ fields, not
  settings. They belong on `products` with audit rows, not in the settings
  registry.
- **`ADR-003`**: reads go through the module service, not the page.
- **`I18N-01`** + the i18n scanner: every operator string is a catalog key, and
  `tests/unit/settings-registry.test.ts`-style explicit maps beat dynamic keys.
- SEO values are rendered through the Next `Metadata` API — never raw HTML.

## 4. Design

**Decision 1 — columns vs a side table.**
Rejected: `product_seo(product_id, locale, …)`. The storefront is one locale per
route but product _content_ is not yet localized (`ISS-236`); a locale-keyed
table would promise per-locale overrides the resolver cannot honour. Chosen:
nullable columns on `products`, expand-phase migration, no backfill. When
per-locale product copy becomes real (`ISS-236`), a side table can supersede it.

**Decision 2 — resolver shape.**

```ts
// src/modules/seo/resolve.ts — pure, no DB, no Next
export type SeoSource = "manual" | "rule" | "template" | "builtin";
export interface Resolved {
  value: string;
  source: SeoSource;
}

export function resolveProductSeo(input: {
  product: {
    title: string;
    description: string | null;
    seoTitle: string | null;
    seoDescription: string | null;
    canonicalUrl: string | null;
    noindex: boolean;
  };
  rule?: { value: string } | null; // ISS-226 seam — unused until then
  template?: { value: string } | null; // ISS-223 seam
}): { title: Resolved; description: Resolved; canonical: Resolved; noindex: boolean };
```

The middle two inputs are optional so this plan ships without `ISS-223`/`ISS-226`
and gains them without a rewrite. That is the seam, and it is why the precedence
is written down now rather than discovered later.

**Decision 3 — validation at the boundary.**
`UpdateProductSchema` (Zod, already parsed by `updateProduct`) gains the fields.
Bounds: title ≤ 120 chars (soft-warns at 60), description ≤ 320 (warns at 160),
`canonicalUrl` must be root-relative or same-origin absolute, `noindex` boolean.
Store the raw value; the _warning_ is UI-only so an operator can exceed it
deliberately (Google treats both as hints).

**Decision 4 — audit.**
One `adminAuditLog` row per changed field, `entityType: "product"`,
`before`/`after` holding only the changed keys. Reuse the settings pattern; do
not invent a second audit shape.

**Decision 5 — UI placement.**
A fourth tab `seo`, using the existing `KeepMountedTabPanel` container (it keeps
island state alive across tab switches — the images tab depends on that and the
SEO form must not regress it). Inputs are `Field`/`Input`/`Textarea` atoms; the
provenance line reuses the `sourceLabel` vocabulary from
`admin/settings/configuration/page.tsx:38`.

## 5. Steps

| #   | Step                                                                                                                             | Files                                                             | Done when                                                                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1   | Expand-phase migration: `seo_title`, `seo_description`, `canonical_url`, `noindex` (all nullable except `noindex default false`) | `drizzle/00xx_*.sql`, `schema.ts`                                 | `drizzle-kit generate` emits exactly these; no backfill                    |
| 2   | Extend `UpdateProductSchema` + `updateProduct` persistence                                                                       | `src/modules/catalog/service.ts`, schemas                         | Round-trip a value; `NULL` stays `NULL`                                    |
| 3   | Audit rows per changed field                                                                                                     | `src/modules/catalog/service.ts`                                  | One row per field, transaction-atomic with the update                      |
| 4   | Pure resolver + unit tests                                                                                                       | `src/modules/seo/resolve.ts` (new)                                | `{value, source}` for all four levels; `manual` wins; `NULL` falls through |
| 5   | Wire the resolver into the PDP `generateMetadata`                                                                                | `products/[slug]/page.tsx`                                        | Manual title → `<title>`/`og:title`; cleared → product title               |
| 6   | SEO tab UI (fields + provenance + inherited placeholder)                                                                         | `admin/products/[id]/edit/product-seo-form.tsx` (new), `page.tsx` | Tab renders, saves, shows "From: product title" when unset                 |
| 7   | Capability re-check in the action + i18n keys (en, es-MX)                                                                        | `src/app/actions/admin.ts`                                        | `can(actor.role, "catalog:manage")` asserted per action, not layout-only   |
| 8   | Catalog import parity: accept the four columns                                                                                   | `src/modules/catalog/import/parser.ts`                            | A CSV row can set `seoTitle`; missing column = inherit                     |

## 6. Step evaluation against §1

- Steps 1–3 make the value _exist and be trustworthy_; without step 3 the plan
  would create operator-editable SEO with no trail, which `ADR-035` forbids for
  policy-like values.
- Step 4 is the whole goal's second half: without `source`, the UI cannot say
  "this is inherited", and an operator cannot tell a deliberate title from a
  default.
- Step 5 is the only step that changes what a crawler sees.
- Step 6 without step 7 would be a layout-gated UI with an unguarded action —
  the exact failure `ADMIN_SPEC.md` calls out.
- Step 8 is the gap the review found: without it, bulk imports and the admin
  form would disagree about what a product's SEO is.

## 7. Edge cases

| Case                                      | Handling                                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| SEO title set, product renamed            | SEO title wins (it was deliberate). Provenance says `manual`.                                 |
| SEO title blank string vs `NULL`          | Blank input **normalizes to `NULL`** (inherit), never `""` — an empty `<title>` is a defect   |
| Manual title longer than 120              | Rejected at Zod; between 60 and 120 accepted with a UI warning                                |
| `canonicalUrl` pointing off-site          | Rejected unless same-origin; a cross-origin canonical is a footgun, not a feature             |
| Product archived                          | Fields persist; the PDP 404s (`ISS-219`), so they are inert                                   |
| Two admins edit concurrently              | The service already takes `pg_advisory_xact_lock` per product; last writer wins, both audited |
| Import sets a value the form cannot clear | `null` in the import means inherit, documented in the import contract                         |
| Resolver called without a DB row          | Returns `builtin` from the passed product; no throw                                           |

## 8. Test plan

| Level       | File                                                       | Asserts                                                                       |
| ----------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Unit        | `tests/unit/seo-resolve.test.ts` (new)                     | Precedence, `{value, source}`, blank→NULL                                     |
| Unit        | `tests/unit/i18n.test.ts`                                  | New keys exist in both locales; scanner passes                                |
| Unit        | `tests/unit/settings-registry.test.ts` equivalent for copy | — n/a (entity field, not a setting)                                           |
| Integration | `tests/integration/admin-product-seo.test.ts` (new)        | Round-trip, audit row per field, `catalog:manage` enforced, concurrent update |
| E2E         | `tests/e2e/admin-product-seo.spec.ts` (new)                | Set title → served `<title>` changes; clear → reverts; provenance label       |
| E2E         | `tests/e2e/seo-metadata.spec.ts`                           | PDP still emits Product JSON-LD and canonical                                 |

## 9. Rollback

The columns are additive and nullable; reverting the UI leaves them dormant.
Dropping them is a contract-phase migration — **not** part of this issue.

## 10. Acceptance criteria

- `AC-01` Four nullable columns exist via an expand-phase migration; no backfill,
  no `NOT NULL` on the text fields.
- `AC-02` A pure resolver returns `{value, source}` for title, description and
  canonical, applying `manual → rule → template → built-in` with the middle two
  inputs optional.
- `AC-03` Blank input persists as `NULL`, never `""`.
- `AC-04` A catalog title changes `<title>` and `og:title` on the next request;
  clearing it restores the product title.
- `AC-05` Every save writes one `adminAuditLog` row per changed field, in the
  same transaction as the update.
- `AC-06` The action re-checks `can(role, "catalog:manage")`; a customer session
  cannot reach it even if the layout is bypassed.
- `AC-07` The SEO tab shows the inherited value as a placeholder and the active
  provenance level.
- `AC-08` `canonicalUrl` rejects cross-origin targets.
- `AC-09` The catalog importer accepts the four fields; an absent column means
  inherit.
- `AC-10` `npm run catalog:build && npm run catalog:check` pass if any new
  component is registered; every new UI string exists in `en` + `es-MX`.

## 11. Review outcome

The adversarial pass changed three things:

1. **`products:write` → `catalog:manage`.** The register invented a capability.
   Verified against `src/modules/auth/permissions.ts`; the register is corrected.
2. **Catalog-import parity was missing.** The first draft would have shipped an
   admin form that an import silently overwrote (or failed to). Step 8 and
   AC-09 close the gap, because the importer is the second writer of the same
   columns.
3. **Blank-vs-`NULL` was implicit.** "Clearing a field returns inheritance"
   reads as done, but `""` produces `<title></title>` — a real defect. AC-03
   now makes the normalization explicit and testable.
