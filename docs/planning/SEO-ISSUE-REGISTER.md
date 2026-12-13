# SEO Issue & Feature Register

**Date:** 2026-12-11
**Branch:** `arena/fa72d569-com` (from `main` @ `50ea5f1`)
**Source:** [`SEO-AUDIT.md`](./SEO-AUDIT.md) findings `F-SEO05`–`F-SEO20`, `F-SEO-ADM01`–`03`
**Owning epic:** **EPIC-015 — First-class SEO authoring** (proposed)
**Procedure:** `AUDIT-PROCEDURE.md` §4/§7; issue bodies must satisfy
`docs/agent-workflow/ISSUE-STANDARD.md`.

> **What this document is.** The single compiled list of everything the SEO audit
> says needs building or fixing — one row per issue, with owner, severity,
> dependencies and acceptance criteria. It is the **plan**, not the tracker:
> per ADR-037 the GitHub issue is the system of record once filed, and this file
> is not kept in sync with issue state. The stable IDs are `ISS-219`…`ISS-234`,
> the next free block (`ISS-218` was the last allocated, #148).
>
> **Not filed with `gh` from this session** — the branch is for the audit work.
> Filing is one `gh issue create` per row using `.github/ISSUE_TEMPLATE/`.

---

## 0. Counts

| Class                                                          | Count  | IDs                                                           |
| -------------------------------------------------------------- | ------ | ------------------------------------------------------------- |
| Epic                                                           | 1      | EPIC-015                                                      |
| Issues (register)                                              | 16     | ISS-219 … ISS-234                                             |
| ↳ appended for user-requested scope                            | 2      | ISS-235 (model expansion, R5), ISS-236 (far-future)           |
| ↳ **total planned**                                            | **18** | ISS-219 … ISS-236                                             |
| ↳ security-adjacent (needs `settings:manage`/`catalog:manage`) | 4      | ISS-221, ISS-223, ISS-226, ISS-229                            |
| ↳ new DB columns / tables                                      | 7      | ISS-221, ISS-224, ISS-226, ISS-228, ISS-229, ISS-231, ISS-233 |

Prior work this supersedes or closes out:

| Existing                             | Action                                                                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| **ISS-194** (suggested, never filed) | Split into ISS-219 (metadata completion), ISS-222 (organization schema), and closed as superseded — sitemap half already shipped. |
| **F-SEO02** (sitemap)                | **Addressed.** Nothing to file.                                                                                                   |
| **ISS-114** (#15, closed)            | Its SEO-AC-01…06 contract is the base this register extends; ISS-224 amends ADR-024.                                              |

---

## 1. Priority at a glance

| Priority | Issues                                               | Theme                                                                                                    |
| -------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **P0**   | ISS-219, ISS-220                                     | Correctness that ships broken today: soft-404, generic legal-page metadata                               |
| **P1**   | ISS-221, ISS-223, ISS-226, ISS-229, ISS-233          | The authoring capability — **must land as one cohort** (schema → UI → settings → redirects → resolution) |
| **P2**   | ISS-222, ISS-224, ISS-225, ISS-227, ISS-228, ISS-231 | Rich results and discovery                                                                               |
| **P3**   | ISS-230, ISS-232, ISS-234                            | Consistency and polish                                                                                   |
| **R5**   | ISS-235                                              | Catalog/product model expansion — **investigation**, no schema decided                                   |
| **—**    | ISS-236                                              | Far-future: deliberately deferred surfaces, unparked only when a precondition is met                     |

**The one sequencing rule that matters:** _do not create SEO fields an operator
can edit without redirects (ISS-229) and a single product read (ISS-233) in the
same release._ The SEO tab is exactly where a slug gets renamed, and
conditional copy is exactly where a second read starts to disagree with the buy
box. Shipping fields without both re-creates the two worst failure modes this
audit found.

---

## 2. Issue register

### ISS-219 — Storefront: missing product URL returns HTTP 200 (soft-404)

|                  |                                  |
| ---------------- | -------------------------------- |
| **Type**         | bug                              |
| **Severity**     | **H** (highest in this register) |
| **Priority**     | P0                               |
| **Findings**     | `F-SEO05`, `F-SEO09`             |
| **Depends on**   | —                                |
| **Verification** | Integration + E2E                |

**Problem.** `GET /en/products/<unknown-slug>` returns **200** with the
locale not-found body and `noindex`. Verified at runtime against real
PostgreSQL 16. Root cause: a route-level `loading.tsx` in
`src/app/[locale]/products/[slug]/` opens the stream before `notFound()` runs,
so the status line is already committed.

**Scope.** Fix the PDP not-found status. In scope: the mechanism and one
regression test. Out of scope: a general 404 audit of other routes (that is
ISS-230's sweep).

**Acceptance criteria.**

- `AC-01` `curl -o /dev/null -w '%{http_code}' /en/products/<missing>` → `404`.
- `AC-02` The 404 body still renders the localized not-found boundary (no bare
  crash, no infinite redirect).
- `AC-03` A valid PDP still streams its skeleton; TTFB does not regress
  (measure before/after).
- `AC-04` The sitemap still lists only real products.

**Test.** Add to `tests/e2e/seo-metadata.spec.ts`: unknown slug → 404; known
slug → 200 and one `#pdp-product-json-ld`.

**Documentation.** `PAGES_SPEC.md` §6 note: route-level streaming commits the
status before guards run.

---

### ISS-220 — SEO: complete page metadata for legal, cart, auth, and account routes

|                  |                                       |
| ---------------- | ------------------------------------- |
| **Type**         | bug                                   |
| **Severity**     | M                                     |
| **Priority**     | P0                                    |
| **Findings**     | `F-SEO06`                             |
| **Depends on**   | — (uses existing `buildPageMetadata`) |
| **Verification** | Unit + E2E                            |

**Problem.** Six legal pages (`terms`, `privacy`, `cookies`, `shipping`,
`refunds`, `accessibility`) and `cart`/`login`/`register` return the layout
default `<title>Commerce Starter</title>`, a generic description, no canonical
and no hreflang. All six legal pages are in the sitemap.

**Scope.** Page metadata + explicit `robots` for the non-indexable routes.
In scope: the nine routes, both locales. Out of scope: per-_document_ metadata
(version/draft — ISS-234) and operator-editable copy (ISS-226).

**Acceptance criteria.**

- `AC-01` No public route returns `<title>Commerce Starter</title>`.
- `AC-02` Each legal page has a document-specific title/description from the
  **resolved legal bundle** (`legal_documents.title`/`summary`, ADR-032 — never
  `messages/*.json`), a canonical, and 3 hreflang entries.
- `AC-03` `cart`, `login`, `register` set `robots: { index: false }` deliberately
  (not merely disallowed in robots.txt).
- `AC-04` `tests/unit/seo.test.ts` gains a route table asserting every public
  route's metadata is non-default.

**Security.** None — public pages.

---

### ISS-221 — SEO authoring: SEO fields, precedence resolver, and product "SEO" tab

|                  |                                                                        |
| ---------------- | ---------------------------------------------------------------------- |
| **Type**         | feature                                                                |
| **Severity**     | M                                                                      |
| **Priority**     | P1                                                                     |
| **Findings**     | `F-SEO-ADM01`, `F-SEO18`, `F-SEO-ADM02` (consumer)                     |
| **Depends on**   | **ISS-229, ISS-233** (ISS-223 consumes this resolver, not the reverse) |
| **Verification** | Unit + Integration + E2E                                               |

**Problem.** There is no way for an operator to set a product's SEO title,
description, canonical, OG image or noindex. Title and description are
`products.title`/`description` and cannot be overridden without a deploy.

**Scope.** The authoring core. In scope: nullable SEO columns (expand-phase
migration), a pure resolver with a documented precedence chain, a fourth
"SEO" tab on `/admin/products/[id]/edit`, audit row per change, provenance
display. Out of scope: templates (ISS-223), conditional rules (ISS-226),
redirects (ISS-229), institutional pages (ISS-226).

**Design constraints (from the audit, not preferences).**

1. **`NULL` means inherit — never a copied snapshot.** Follows Shopify's model:
   rename the product and an unset SEO title follows it. A filled-in copy goes stale.
2. **Precedence is `manual → rule → template → built-in`** and is _shown_ in the
   UI ("this value comes from: manual override / sale rule / product title").
3. Reuse the existing settings provenance vocabulary
   (`stored` / `env default` / `built-in default`, `src/modules/settings`).

**Acceptance criteria.**

- `AC-01` New nullable columns `seo_title`, `seo_description`, `canonical_url`,
  `noindex` on `products`; migration is expand-phase (no backfill, no NOT NULL).
- `AC-02` A pure resolver module (unit-tested) applies the precedence chain and
  returns `{ value, source }` for title, description and canonical.
- `AC-03` The SEO tab saves via a server action that **re-validates capability**
  (`catalog:manage`) and writes one `adminAuditLog` row per changed field.
- `AC-04` Setting a title changes `<title>`/`og:title` on the next request;
  clearing it restores inheritance.
- `AC-05` The tab shows the inherited value as a placeholder and the active
  provenance level.
- `AC-06` **UI**: name the closest `COMPONENT-CATALOG` entry for the form/tab
  (reuse `Field`/`Input`/`Textarea` + `AdminTemplate`); if a new
  component is required, register it with a reason and run
  `npm run catalog:build && npm run catalog:check`.
- `AC-07` i18n: every new string exists in `en` and `es-MX`; the i18n scanner
  passes.

**Security.** Per-action `can(role, "catalog:manage")` re-check (not layout-only),
Zod validation (length bounds, URL shape for canonical, same-origin check),
audit rows, no HTML injection into metadata (the value flows through Next's
`Metadata` API, not raw HTML).

**Verification.** `npx vitest run tests/unit/seo-resolver.test.ts`; integration
test against a migrated disposable DB; E2E: set a title in admin → assert served
`<title>`.

---

### ISS-222 — SEO: Organization + WebSite JSON-LD, `metadataBase`, and title template

|                  |                                                    |
| ---------------- | -------------------------------------------------- |
| **Type**         | feature                                            |
| **Severity**     | M                                                  |
| **Priority**     | P2                                                 |
| **Findings**     | `F-SEO07`                                          |
| **Depends on**   | — (data already in `brandConfig` / `config/legal`) |
| **Verification** | Unit + E2E                                         |

**Problem.** No `Organization` or `WebSite` node anywhere; no `metadataBase`; no
title template, so titles are bare and every page invents its own suffix. `F-SEO07`.

**Scope.** One `@graph` emitted from the locale layout plus `metadataBase` and a
`title.template`. In scope: builders, layout wiring, unit tests. Out of scope:
logo upload (ISS-225 owns the image) and `sameAs` editing (ISS-223 owns settings
provenance; the initial value can come from `brandConfig.socials`, **gated on
non-placeholder profiles** — see the ISS-222 plan).

**Acceptance criteria.**

- `AC-01` Home HTML contains parseable `Organization` (name, url, logo, contact)
  and `WebSite` (url, `potentialAction: SearchAction`) nodes in one `@graph`.
- `AC-02` `sameAs` is emitted only for real, non-placeholder profiles; empty or
  placeholder socials emit no `sameAs` at all.
- `AC-03` `metadataBase` resolves from `siteUrl()`; a title without an explicit
  template renders `"<page> | <brand>"` exactly once (no doubled brand).
- `AC-04` `serializeJsonLd` escaping still applied (no raw `<`).
- `AC-05` Unit test asserts node shapes; E2E asserts the served script parses.

**Documentation.** Amend `docs/specs/PAGES_SPEC.md` §6 with the graph contract.

---

### ISS-223 — SEO: `seo.*` settings group (templates, defaults, variables)

|                  |                                                                    |
| ---------------- | ------------------------------------------------------------------ |
| **Type**         | feature                                                            |
| **Severity**     | M                                                                  |
| **Priority**     | P1                                                                 |
| **Findings**     | `F-SEO-ADM02`, `F-SEO18`; research §4A (Yoast/Rank Math templates) |
| **Depends on**   | ISS-221 (resolver)                                                 |
| **Verification** | Unit + Integration                                                 |

**Problem.** There is no home for a site-wide title template, default
description, or default OG image. The 55-key settings registry has **zero** SEO
keys; putting these in `brandConfig` would mean a redeploy to change a title —
the exact ISS-182 / ADR-035 defect class.

**Scope.** A `seo` group in `src/modules/settings/registry.ts` plus a pure
variable resolver. In scope: `seo.titleTemplate`, `seo.descriptionTemplate`,
`seo.defaultOgImageUrl`, `seo.organizationName`, `seo.organizationLogoUrl`,
`seo.sitemapEnabled`; variables `{name} {price} {savePct} {category} {brand}
{sku} {availability} {year}`. Out of scope: per-product overrides (ISS-221),
conditional fragments (ISS-226).

**Acceptance criteria.**

- `AC-01` Every new setting is an `admin-setting`, tier `business`, with an env
  default, a Zod schema, and flat (dot-free) i18n copy keys in both locales.
- `AC-02` Every change writes one audit row (`action: settings.updated`).
- `AC-03` The variable resolver is pure and unit-tested; an **unknown `{var}`
  fails validation at save time**, not silently at render time.
- `AC-04` Recursive self-reference (`{seoTitle}` inside the title template) is
  rejected.
- `AC-05` `npx tsx scripts/check-settings-audit.ts` passes (setting classified,
  env var documented in both templates, copy keys present).
- `AC-06` `npx vitest run tests/unit/i18n.test.ts tests/unit/settings-registry.test.ts` passes.

**Security.** `settings:manage` required; values are not secrets but are
audit-logged; no HTML allowed in templates (validated).

---

### ISS-224 — SEO: sale price in structured data (`StrikethroughPrice` + validity window)

|                  |                                                    |
| ---------------- | -------------------------------------------------- |
| **Type**         | feature                                            |
| **Severity**     | M                                                  |
| **Priority**     | P2                                                 |
| **Findings**     | `F-SEO15`                                          |
| **Depends on**   | **ADR-024 amendment**; ISS-226 (consumes the flag) |
| **Verification** | Unit + E2E                                         |

**Problem.** `Offer.price` is correctly only `priceInCents`, but that also means
the discount is invisible to Google: no `UnitPriceSpecification` with
`priceType: StrikethroughPrice`, and no `validFrom`/`validThrough`. Reduced
products cannot earn sale/price-drop annotations.

**This is a contract change, not a bug fix.** ADR-024 and ISS-113 say
`compareAtPriceInCents` is display-only so a display price can never be
mistaken for the charged price. The change must _preserve_ that rule and add a
second, explicitly-typed specification.

**Scope.** Amber of ADR-024, a `saleEndsAt` column, and the JSON-LD addition.
In scope: the schema addition, builder change, ADR amendment. Out of scope:
Merchant Center feeds; promo-code pricing (a code is not a sale price).

**Acceptance criteria.**

- `AC-01` ADR-024 amended: "the active price is **only ever** `priceInCents`;
  the strikethrough is a separate, explicitly-typed specification and never
  `Offer.price`."
- `AC-02` A sale (compare-at > price) with a **future** `saleEndsAt` emits
  `priceSpecification` with `priceType: StrikethroughPrice` and
  `Offer.validThrough` in ISO 8601 **with timezone**. (`validFrom` is
  deliberately omitted: there is no sale-start column and no honest substitute.
  `priceValidUntil` does not apply to `PriceSpecification`.)
- `AC-03` No `saleEndsAt`, or one in the past → no sale specification emitted
  (a past `priceValidUntil` suppresses the snippet, so it must not ship).
- `AC-04` `Offer.price` remains exactly `priceInCents` in every case;
  `checkout` still charges `priceInCents` (integration assertion).
- `AC-05` Unit tests cover: active sale, expired sale, no compare-at,
  compare-at lower than price (invalid → ignored).

**Security.** Money is server-authoritative; the JSON-LD must read the same
value the checkout charges (see ISS-233 for the single-read requirement).

---

### ISS-225 — SEO: default OG image generator + favicon/apple-icon

|                  |                                 |
| ---------------- | ------------------------------- |
| **Type**         | feature                         |
| **Severity**     | M                               |
| **Priority**     | P2                              |
| **Findings**     | `F-SEO08`                       |
| **Depends on**   | — (fallback target for ISS-228) |
| **Verification** | E2E                             |

**Problem.** `og:image` count on `/en`, `/en/catalog`, `/en/about` → **0**. No
`opengraph-image` route, no `public/` directory, `/favicon.ico` → **404**. Every
non-product share is a text-only card.

**Scope.** A branded default OG image and icon set. In scope:
`src/app/[locale]/opengraph-image.tsx` (`ImageResponse`), `icon.svg`,
`apple-icon`, and a `buildPageMetadata` default so callers get the image when
they pass none. Out of scope: per-product generated cards (products use their
designated image — ISS-228).

**Acceptance criteria.**

- `AC-01` `/en`, `/en/catalog`, `/en/terms` emit `og:image` and
  `twitter:card=summary_large_image`.
- `AC-02` `/favicon.ico` and `/apple-icon` return 200 with correct content-types.
- `AC-03` The image renders brand name + tagline, is 1200×630, and is
  generated at the edge/runtime without a build-time network call.
- `AC-04` No page emits a broken/relative `og:image` (all absolutized via
  `absoluteUrl`).

---

### ISS-226 — SEO: institutional page SEO authoring + conditional rules

|                  |                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------- |
| **Type**         | feature                                                                                  |
| **Severity**     | M                                                                                        |
| **Priority**     | P1                                                                                       |
| **Findings**     | `F-SEO-ADM03`, `F-SEO18`; research §4B                                                   |
| **Depends on**   | ISS-233 (single read), ISS-221 (resolver), ISS-223 (variables), ISS-224 (sale condition) |
| **Verification** | Unit + Integration + E2E                                                                 |

**Problem (two parts, one surface).**

1. Institutional titles/descriptions exist **only** in `messages/*.json` —
   developer-edited, redeploy to change, no operator translation.
2. There is no way to express "this product is on sale → say `% off` in the
   title", which was the concrete request that started §4B.

**Scope.** A per-page SEO record for institutional routes and a conditional-rule
layer for product copy. In scope: a `page_seo` table keyed `(locale, path)`
(nullable, falls back to i18n copy), admin editor for it, and an ordered
`seo_rule` set bound to product fields, resolved **at request time**.

**Conditions supported** (evaluated against what the schema can prove):
`hasSale` ✓, `isNew` ✓ (`age < N` days, N a documented constant), `isLowStock`
✓ (`availableStock <= storePolicy.inventory.lowStockThreshold`), `productType`
✓, `inCategory` ✓. **`isBackorder` ✗ — not expressible**: reservation throws
`InsufficientStockError` before stock can go negative, and no backorder state
exists. **`isFeatured` ✗ — blocked**, there is no column; `"featured"` is only a
sort order (ISS-190). Do not fake either from `newest`.

**Acceptance criteria.**

- `AC-01` `page_seo` rows override the i18n copy for home/about/contact/FAQ,
  **per locale**, falling back to the i18n string when null. **Legal pages are
  excluded** — their copy is owned by `legal_documents` (ADR-032, ISS-220).
- `AC-02` An operator edits the homepage title in admin; `/en` `<title>` and
  `og:title` change within one request; `es-MX` is unaffected unless edited.
- `AC-03` Conditional fragments are **stored as rules, never as resolved text**;
  a sale ending removes "on sale" from the title on the next request with no
  operator action.
- `AC-04` Rule precedence is shown in the UI and matches ISS-221's chain.
- `AC-05` A conditional fragment can never contradict the buy box — proven by
  ISS-233's single-read test (title % and displayed price derive from one row).
- `AC-06` The `isFeatured` condition is **absent from the UI** and the roadmap
  records the merchandising column as the prerequisite.
- `AC-07` i18n parity + i18n scanner pass; every operator string is a catalog key.

**Security.** `settings:manage` (or a new `seo:manage`) re-checked per action;
Zod validation; audit rows; `page_seo` values render through `Metadata` only.

---

### ISS-227 — SEO: crawler control for `/spec` and robots.txt cleanups

|                  |                                 |
| ---------------- | ------------------------------- |
| **Type**         | bug                             |
| **Severity**     | L                               |
| **Priority**     | P3                              |
| **Findings**     | `F-SEO11`, `F-SEO12`, `F-SEO13` |
| **Depends on**   | —                               |
| **Verification** | Unit + E2E                      |

**Problem.** robots.txt emits a non-standard `Host:` line Google ignores;
`/spec` and `/spec/agent` are public and **not** disallowed (0 matches in
robots.txt) while `runtime.specPublicEnabled` says publication is deliberate;
`openGraph.locale` never sets `alternateLocale`.

**Scope.** Three small, independent corrections.

**Acceptance criteria.**

- `AC-01` `Host:` removed from `robots()` (or a comment explains a Yandex target
  market, which the en/es-MX locale set says it is not).
- `AC-02` A documented decision for `/spec`: **`X-Robots-Tag: noindex` (not
  `Disallow`)** when `runtime.specPublicEnabled` is true, because `Disallow`
  blocks crawling and therefore prevents the header from being read. The
  reasoning is a comment in the handler, not a private convention.
- `AC-03` `buildPageMetadata` sets `openGraph.alternateLocale` to the other
  routed locales; unit test covers `en` ↔ `es-MX`.
- `AC-04` robots.txt still disallows admin/api/checkout/login/account/orders/
  cart/register across both locale prefixes and the unprefixed fallback.

---

### ISS-228 — SEO: image designation (`gallery`/`og`/`seo`) + product OG choice

|                  |                                                            |
| ---------------- | ---------------------------------------------------------- |
| **Type**         | feature                                                    |
| **Severity**     | M                                                          |
| **Priority**     | P2                                                         |
| **Findings**     | `F-SEO-ADM01` (image half); research §4B "prepared images" |
| **Depends on**   | ISS-225 (site default), `productImages`                    |
| **Verification** | Unit + Integration + E2E                                   |

**Problem.** The audit's "prepared images for OG/SEO" case is unexpressible:
`product_images` has only `url`, `alt_text`, `sort_order`. "The first gallery
image" is a poor social card, and nothing distinguishes an OG image from a
colour swatch.

**Scope.** A per-image purpose and a resolved fallback chain. In scope:
`purpose` column (`gallery|og|seo`, default `gallery`), editor control on the
images tab, `og:image` resolution = designated `og` → designated `seo` → first
gallery → site default. Out of scope: AI-generated cards.

**Acceptance criteria.**

- `AC-01` `product_images.purpose` is expand-phase, defaults `gallery`, and is
  indexed only if a query depends on it (document the decision either way).
- `AC-02` The images tab lets an operator mark exactly one image as `og`; a
  second selection **replaces** the first in one transaction, and a partial
  unique index (`where purpose = 'og'`) makes two impossible at the DB level
  anyway.

(The register originally called this "one per product"; the plan promotes it to
a constraint, because a UI-only rule is not a rule.)

- `AC-03` PDP `og:image` uses the designated image; with none designated it
  falls back deterministically through the chain above.
- `AC-04` A designated `og` image requires non-empty `alt_text` (accessibility
  - alt in `og:image:alt`).
- `AC-05` Deleting the designated image falls back cleanly; no broken OG URL.

---

### ISS-229 — SEO: slug-history redirects (308) and redirect management

|                  |                        |
| ---------------- | ---------------------- |
| **Type**         | feature                |
| **Severity**     | M                      |
| **Priority**     | P1                     |
| **Findings**     | `F-SEO19`              |
| **Depends on**   | Ships **with** ISS-221 |
| **Verification** | Integration + E2E      |

**Problem.** `products.slug` is unique and mutable; there is no redirect table,
no `previous_slug`, and no `redirects()` in `next.config.ts`. Renaming a slug
permanently breaks every inbound link, and — per ISS-219 — the old URL answers
**200**, so the loss is silent.

**Scope.** A redirect store, automatic capture on slug change, resolution for
product paths, and admin visibility. In scope: `redirects(from_path, to_path,
status, created_at)` with a unique index on `from_path`, write path in the slug
update action, resolution in the PDP route + a middleware/top-level catch,
`/admin/seo` redirect list. Out of scope: regex/wildcard redirects.

**Acceptance criteria.**

- `AC-01` Renaming a product slug writes exactly one `308` row; the update and
  the redirect are in **one transaction**.
- `AC-02` `/en/old-slug` → 308 → `/en/new-slug` for **each locale prefix**;
  `es-MX` too.
- `AC-03` A slug changed back removes/supersedes the stale redirect (no loops;
  the resolver test covers a 2-hop chain).
- `AC-04` The redirect list is visible and deletable in admin, with the
  originating product linked.
- `AC-05` An archived product's redirect still resolves to whatever the target
  says (or 404s correctly — no 308 chain into a soft-404).
- `AC-06` Manual redirect creation validates: no self-redirect, no duplicate
  `from_path`, `to_path` is root-relative.

**Security.** `catalog:manage` for auto-capture; a redirect cannot target an
external origin (open-redirect prevention is an explicit test).

---

### ISS-230 — SEO: guard the soft-404 class (status sweep + route rule)

|                  |                                                       |
| ---------------- | ----------------------------------------------------- |
| **Type**         | feature (test/harness)                                |
| **Severity**     | M                                                     |
| **Priority**     | P3                                                    |
| **Findings**     | `F-SEO09`                                             |
| **Depends on**   | ISS-219; assertion set C/D additionally needs ISS-220 |
| **Verification** | E2E                                                   |

**Problem.** ISS-219 fixes one instance. The class — a route-level `loading.tsx`
combined with `notFound()`/`redirect()` — will recur, and it is invisible to
unit tests because it only shows in the served status line.

**Scope.** A status-code sweep over every sitemap URL + a documented rule.

**Acceptance criteria.**

- `AC-01` An E2E test walks **every URL in `/sitemap.xml`** and asserts the
  status is one of `200 | 301 | 308` (never `404`/`5xx` for a sitemapped URL —
  the inverse of ISS-219). The URL set is **read from the sitemap**, never
  hardcoded.
- `AC-01b` The title/`noindex` assertions on sitemapped URLs ship as a second
  commit on this issue **after ISS-220**, because six legal pages are `200` with
  a default title until then.
- `AC-02` A second assertion set walks known-bad URLs (`/en/products/<missing>`,
  a random path, a bad locale) and asserts `404`, not `200`.
- `AC-03` `PAGES_SPEC.md` §6 states the rule: route-level streaming commits the
  status before guards run; use in-page `<Suspense>` for skeletons on routes
  that can 404/redirect.
- `AC-04` The sweep fails the build if a sitemap URL 5xxs (it catches outages,
  not only SEO).

---

### ISS-231 — SEO: category landing pages + sitemap entries

|                  |                                     |
| ---------------- | ----------------------------------- |
| **Type**         | feature                             |
| **Severity**     | M                                   |
| **Priority**     | P2                                  |
| **Findings**     | `F-SEO16`                           |
| **Depends on**   | ISS-233 (shared read), `categories` |
| **Verification** | Unit + Integration + E2E            |

**Problem.** `categories` has `slug`, `description`, `parent_id`, `sort_order`
— and **no route uses it as a page**. Category browsing is `/catalog?category=`,
whose canonical deliberately strips the parameter, so a category can never rank.
Paginated catalog pages also collapse to one canonical.

**Scope.** An indexable category route. In scope:
`/[locale]/categories/[slug]` with `CollectionPage` + `BreadcrumbList` +
`ItemList`, intro copy from `categories.description`, pagination with
**self-canonical** page 2+, and sitemap entries. Out of scope: category-level
SEO overrides (that is ISS-221's pattern applied later — note it as follow-up),
and a redesign of the catalog filters.

**Acceptance criteria.**

- `AC-01` `/en/categories/<slug>` returns 200, an own title/description/canonical,
  and 3 hreflang entries; unknown/`isActive=false` slug → 404.
- `AC-02` JSON-LD parses as `CollectionPage` containing an `ItemList` and a
  `BreadcrumbList` (Home → Category → …).
- `AC-03` Pagination: page 1 canonical is the bare category URL; page 2
  self-canonicalises to `?page=2` (not the bare URL).
- `AC-04` Every active category with ≥1 active product appears in `/sitemap.xml`
  with `lastModified` from the newest product.
- `AC-05` An empty active category **renders** an honest empty state and is
  **excluded** from the sitemap (decided: a zero-result page wastes crawl
  budget). Not a 404, not sitemapped — both asserted.

---

### ISS-232 — SEO: title ↔ `<h1>` consistency test

|                  |                                                 |
| ---------------- | ----------------------------------------------- |
| **Type**         | feature (test)                                  |
| **Severity**     | L (audit called it M→S)                         |
| **Priority**     | P3                                              |
| **Findings**     | `F-SEO17`                                       |
| **Depends on**   | ISS-220 (so no route still has a default title) |
| **Verification** | E2E                                             |

**Problem.** Metadata and the rendered `<h1>` are produced independently and
nothing asserts they agree. Mismatch is Google's most common rewrite trigger
("title and H1 disagree"), so the site is taking a silent quality tax.

**Acceptance criteria.**

- `AC-01` For each public route, the test extracts `<title>` (minus a brand
  suffix) and asserts its primary phrase appears in the `<h1>` — with a small
  explicit allowlist for legitimate divergences (metadata is written for the
  SERP, the H1 for the reader) documented in the test.
- `AC-02` Exactly one `<h1>` per public page.
- `AC-03` Failures name the route and both strings.

---

### ISS-233 — SEO: single product read per PDP (`cache()`) — precondition for conditional copy

|                  |                                                    |
| ---------------- | -------------------------------------------------- |
| **Type**         | feature (refactor)                                 |
| **Severity**     | M                                                  |
| **Priority**     | P1 (precondition)                                  |
| **Findings**     | `F-SEO20`                                          |
| **Depends on**   | — ; **must precede ISS-221/226 conditional rules** |
| **Verification** | Unit + Integration                                 |

**Problem.** `generateMetadata` runs its own product query and `ProductPage`
runs a second, independent `loadProductPageData(slug)`; both are
`force-dynamic`. Two round-trips per PDP, and the head and body can disagree if
price or stock changes between reads. Harmless today; **material** the moment
conditional SEO copy ("on sale", "% off") derives from price.

**Scope.** One shared, request-scoped read. In scope: wrap the load in React
`cache()` (or a request-scoped loader) and have both consumers use it. Out of
scope: caching across requests (ISS-162 owns CDN/ISR).

**Acceptance criteria.**

- `AC-01` `generateMetadata` and the page body consume the same resolved object
  (one query per request; asserted in an integration/spy test).
- `AC-02` TTFB does not regress; it should improve (record before/after).
- `AC-03` The not-found path still short-circuits before the image lookup
  (`ISS-219` removes the route-level `loading.tsx`; this refactor must not
  reintroduce a second lookup on the miss).
- `AC-04` No behaviour change in rendered output for an unchanged product
  (golden HTML diff on the seeded PDP, metadata excluded).

---

### ISS-234 — SEO: legal document metadata (version / draft visibility)

|                  |           |
| ---------------- | --------- |
| **Type**         | feature   |
| **Severity**     | L         |
| **Priority**     | P3        |
| **Findings**     | `F-SEO10` |
| **Depends on**   | ISS-220   |
| **Verification** | Unit      |

**Problem.** Legal documents carry a `version` and a mandatory draft banner,
none of which reaches the head; a crawler cannot tell a draft from a reviewed
policy.

**Scope.** Surface the version and the modified date in a `WebPage` node, for
**published** documents only. `og:type` stays `website` (a policy page is not an
article). In scope: metadata only. Out of scope: legal review of the copy,
`Article`/`Legislation` markup.

**Acceptance criteria.**

- `AC-01` A **published** legal page carries a parseable `WebPage` node with
  `dateModified` (the bundle's `updatedAt`) and its version in the description.
- `AC-02` A **draft** legal page carries **no** `dateModified` — it must not
  assert a date it does not have.
- `AC-03` No regression to the draft banner or the escaped rendering; the
  canonical URL does not change per version.

---

### ISS-235 — SEO: catalog/product model expansion (featured, brand, GTIN/MPN, category)

|                  |                                               |
| ---------------- | --------------------------------------------- |
| **Type**         | investigation (feature)                       |
| **Severity**     | M — scope deliberately unresolved             |
| **Priority**     | R5                                            |
| **Findings**     | `F-SEO14` (`brand`/`gtin`/`mpn`), `F-SEO21`   |
| **Depends on**   | — (unblocks ISS-226's `isFeatured` condition) |
| **Verification** | Written decision record (no code)             |

**Problem.** The catalog cannot express modern merchandise. "Featured" is a
sort order, not a curated property (`browse-filters.ts`, ISS-190); there is no
`brand`, no `gtin`/`mpn`, and no "primary category" concept. Google's merchant
listing needs `brand` + `gtin`/`mpn` + `category`.

**Why investigation, not implementation.** There is **no known data source**
for GTIN/MPN, and brand lives in free-form `attributes`. Adding columns first
would produce fields nobody can fill — the exact failure this issue exists to
prevent. The user's instruction was explicit: _investigate further_.

**Scope.** Measure the data, then decide. In scope: a written record answering
five questions (featured shape — boolean vs curated list with a time window;
brand — column vs table vs absent; GTIN/MPN source; primary category; product
condition). Out of scope: any migration, any feed (ISS-236).

**Acceptance criteria.**

- `AC-01` A decision record answers all five questions with cited evidence
  (a measurement, a sample import row, or a code reference).
- `AC-02` `isFeatured` (or the curated alternative) is decided **including**
  whether time-boxing and ordering are needed.
- `AC-03` `brand` is decided as column, table, or deliberately absent.
- `AC-04` `gtin`/`mpn` are decided with a named data source, or explicitly
  declined.
- `AC-05` Every accepted decision becomes its own implementation issue with ACs
  and a rollback note.
- `AC-06` No migration is merged under this issue.
- `AC-07` Any accepted column names the catalog importer as a second writer.

**Security.** None — no surface changes. Accepted columns inherit
`catalog:manage` and the existing audit pattern.

---

### ISS-236 — SEO: far-future deferred surfaces (reviews, per-locale copy, feeds, wildcards)

|                  |                                                     |
| ---------------- | --------------------------------------------------- |
| **Type**         | backlog (parking lot)                               |
| **Severity**     | L                                                   |
| **Priority**     | far-future — not scheduled                          |
| **Findings**     | `F-SEO22`; audit §11 "deliberately not in register" |
| **Depends on**   | per-surface preconditions (see below)               |
| **Verification** | None — nothing is implemented                       |

**Problem.** Four SEO surfaces were **deliberately** excluded from ISS-219–235.
Left unrecorded they read as oversights and get re-litigated.

**Scope.** A parking lot with a reason and a precondition per surface:

| Surface                     | Precondition to open                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Reviews / `AggregateRating` | A real review system (verified purchase, moderation, visible UI). Fabricated ratings violate Google policy. |
| Per-locale product copy     | A human translation workflow and a locale-aware product read.                                               |
| Merchant Center feed        | ISS-235 accepted **and** its columns populated.                                                             |
| Wildcard/regex redirects    | ≥3 operator requests, or a legacy-site migration. Prefix matchers only, never raw regex.                    |

**Acceptance criteria.**

- `AC-01` All four surfaces are listed with the reason for exclusion.
- `AC-02` Each has a named, testable precondition to reopen.
- `AC-03` A "no fabricated structured data" rule is stated, with reviews as the
  worked example.
- `AC-04` Nothing here is implemented; promoting a surface means filing a
  separate scheduled issue.

**Note.** `isFeatured` was parked here in an earlier draft and was moved to
ISS-235: it is _blocked_, not _deferred by choice_. Mixing the two makes the
parking lot useless as a signal.

---

## 2a. Filed issues (GitHub is the record — ADR-037)

EPIC-015 is **[#248](https://github.com/jtanori/com/issues/248)**. The 18 child
issues were filed 2026-12-11, each carrying its plan's goal, constraints,
acceptance criteria and review outcome:

| Issue   | GitHub                                            | Plan                                                     |
| ------- | ------------------------------------------------- | -------------------------------------------------------- |
| ISS-219 | [#249](https://github.com/jtanori/com/issues/249) | `seo-plans/ISS-219-pdp-not-found-status.md`              |
| ISS-220 | [#250](https://github.com/jtanori/com/issues/250) | `seo-plans/ISS-220-page-metadata-completion.md`          |
| ISS-230 | [#251](https://github.com/jtanori/com/issues/251) | `seo-plans/ISS-230-status-guard.md`                      |
| ISS-233 | [#252](https://github.com/jtanori/com/issues/252) | `seo-plans/ISS-233-single-pdp-read.md`                   |
| ISS-221 | [#253](https://github.com/jtanori/com/issues/253) | `seo-plans/ISS-221-product-seo-authoring.md`             |
| ISS-229 | [#254](https://github.com/jtanori/com/issues/254) | `seo-plans/ISS-229-slug-redirects.md`                    |
| ISS-223 | [#255](https://github.com/jtanori/com/issues/255) | `seo-plans/ISS-223-seo-settings-templates.md`            |
| ISS-224 | [#256](https://github.com/jtanori/com/issues/256) | `seo-plans/ISS-224-sale-structured-data.md`              |
| ISS-226 | [#257](https://github.com/jtanori/com/issues/257) | `seo-plans/ISS-226-institutional-and-conditional-seo.md` |
| ISS-228 | [#258](https://github.com/jtanori/com/issues/258) | `seo-plans/ISS-228-image-designation.md`                 |
| ISS-225 | [#259](https://github.com/jtanori/com/issues/259) | `seo-plans/ISS-225-default-og-image.md`                  |
| ISS-222 | [#260](https://github.com/jtanori/com/issues/260) | `seo-plans/ISS-222-organization-schema.md`               |
| ISS-231 | [#261](https://github.com/jtanori/com/issues/261) | `seo-plans/ISS-231-category-landing-pages.md`            |
| ISS-232 | [#262](https://github.com/jtanori/com/issues/262) | `seo-plans/ISS-232-title-h1-consistency.md`              |
| ISS-227 | [#263](https://github.com/jtanori/com/issues/263) | `seo-plans/ISS-227-crawler-control.md`                   |
| ISS-234 | [#264](https://github.com/jtanori/com/issues/264) | `seo-plans/ISS-234-legal-doc-metadata.md`                |
| ISS-235 | [#265](https://github.com/jtanori/com/issues/265) | `seo-plans/ISS-235-catalog-product-model-expansion.md`   |
| ISS-236 | [#266](https://github.com/jtanori/com/issues/266) | `seo-plans/ISS-236-deferred-seo-surfaces.md`             |

**Link direction.** The epic's child checklist and the per-issue back-links are
recorded _inside the issue bodies_ (each body names `#248`). GitHub rejected
subsequent edits to the epic body and comments with this token
(`Resource not accessible by integration`, HTTP 403 on `PATCH /issues/248` and
`POST /issues/:n/comments`), so the checklist below is the durable copy. When a
token with `issues: write` is available, paste it into #248.

---

## 3. Dependency graph

```
        ISS-219 (soft-404) ──► ISS-230 (class guard)
             │
        ISS-233 (single read) ◄── must precede conditional rules
             │
   ┌─────────┴──────────┐
   │                    │
ISS-221 (fields+resolver) │
   │        │            │
   │        └──► ISS-229 (redirects)   [same release as 221]
   │                    │
ISS-223 (settings/templates)
   │                    │
   └──────► ISS-226 (institutional + conditional rules) ◄── ISS-224 (sale markup)
                        │
                   ISS-228 (image designation) ──► ISS-225 (default OG image)
                        ▲
                   ISS-226 also needs ISS-233 (one read) for conditional copy

ISS-224 (sale markup) also needs ISS-233 — the markup must read the price the
buy box reads, and it adds a variant column that ISS-221's resolver may consume.

Independent, any time: ISS-220, ISS-222, ISS-227, ISS-231, ISS-232, ISS-234
Investigation → ISS-235 (featured/brand/GTIN) ──unblocks ISS-226's `isFeatured`
Far-future → ISS-236 (reviews, per-locale copy, Merchant feeds, wildcard redirects)
```

**Release grouping**

| Release              | Contents                                    | Why                                                |
| -------------------- | ------------------------------------------- | -------------------------------------------------- |
| **R1 — correctness** | ISS-219, ISS-220, ISS-230                   | Ships a known-broken status code; no schema change |
| **R2 — authoring**   | ISS-233, ISS-221, ISS-229, ISS-223          | One cohort: read, fields, redirects, templates     |
| **R3 — conditional** | ISS-224, ISS-226, ISS-228, ISS-225          | Copy that depends on state; sale markup            |
| **R4 — discovery**   | ISS-222, ISS-231, ISS-232, ISS-227, ISS-234 | Rich results and internal linking                  |
| **R5 — model**       | ISS-235 (investigation only)                | Decides featured/brand/GTIN before any migration   |
| **— — far future**   | ISS-236                                     | Blocked on preconditions, not scheduled            |

Each release is a **cohort**: the plans are written per issue, but R2 in
particular is only safe to ship whole (the sequencing rule above).

---

## 4. What is deliberately **not** in this register

Stated so it is not re-litigated as a "missed" item:

| Excluded                                                 | Why                                                                                                           | Where it would come from    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Reviews / `AggregateRating` markup                       | Needs a real reviews feature (ISS-195). Emitting ratings without verified reviews is a spam-policy violation. | **ISS-236**                 |
| Per-locale product copy (translated titles/descriptions) | Locale-first routing; per-locale product content is a content-model change, not an SEO field.                 | **ISS-236**                 |
| Merchant Center feed generation                          | A different system that also needs `brand`/`gtin`/`mpn` to exist first.                                       | **ISS-236** (after ISS-235) |
| `isFeatured` as an SEO condition                         | **No column exists.** "Featured" is a sort order (ISS-190). Blocked on a merchandising model.                 | **ISS-235** (investigation) |
| Wildcard/regex redirects                                 | 308 per-slug covers the real failure mode; pattern redirects are a CDN/safety concern.                        | **ISS-236**                 |
| Multi-currency price markup                              | Prices are per-variant currency already; a multi-currency PDP is a separate feature.                          | —                           |

---

## 5. Filing checklist (when this is taken off paper)

Per ADR-037 the issue body is the record; this file is the plan.

1. Create **EPIC-015** with a child checklist of the 18 issues.
2. File each issue from `.github/ISSUE_TEMPLATE/feature.md` (ISS-219 and
   ISS-220 use `bug.md`), linking its plan in `docs/planning/seo-plans/` and
   carrying the **plan's** acceptance criteria verbatim (the plan supersedes this
   row where they differ — see §7 of `seo-plans/REVIEW.md`).
3. Label: `type:feature` / `type:bug`, `status:ready` only for P0/P1, `seo`,
   plus `area:admin` for ISS-221/223/226/228/229.
4. Do **not** file ISS-221 without ISS-229 and ISS-233 already Open — the release
   grouping in §3 is the mitigation, the cross-reference is the reminder.
5. Update `docs/planning/EPICS.md` with EPIC-015 and the `ISS-219+` allocation
   note (the range is free as of `50ea5f1`).
6. Keep this file as the audit's plan artifact; do not add a status column to it
   (ADR-037 forbids the mirror).
7. `ISS-235` files as an **investigation** (no implementation); `ISS-236` files
   as a **parking lot** and stays open indefinitely by design.

---

## 6. Traceability

| Finding     | Issue(s)                                                 |
| ----------- | -------------------------------------------------------- |
| F-SEO05     | ISS-219                                                  |
| F-SEO06     | ISS-220                                                  |
| F-SEO07     | ISS-222                                                  |
| F-SEO08     | ISS-225                                                  |
| F-SEO09     | ISS-219, ISS-230                                         |
| F-SEO10     | ISS-234                                                  |
| F-SEO11     | ISS-227                                                  |
| F-SEO12     | ISS-227                                                  |
| F-SEO13     | ISS-227                                                  |
| F-SEO14     | ISS-231 (`category`), **ISS-235** (`brand`/`gtin`/`mpn`) |
| F-SEO21     | ISS-235 (catalog model expansion)                        |
| F-SEO22     | ISS-236 (deferred surfaces parking lot)                  |
| F-SEO15     | ISS-224                                                  |
| F-SEO16     | ISS-231                                                  |
| F-SEO17     | ISS-232                                                  |
| F-SEO18     | ISS-221, ISS-223                                         |
| F-SEO19     | ISS-229                                                  |
| F-SEO20     | ISS-233                                                  |
| F-SEO-ADM01 | ISS-221, ISS-228                                         |
| F-SEO-ADM02 | ISS-223                                                  |
| F-SEO-ADM03 | ISS-226                                                  |

**Note on `F-SEO14`.** The audit's finding bundled four things that do not
belong in one issue: `category` (a page — ISS-231), and `brand`/`gtin`/`mpn`
(columns with **no known data source** — ISS-235). Folding the columns into
ISS-221's migration, as an earlier draft of this register suggested, would have
added permanently empty fields. ISS-235 exists to answer that first.

**`F-SEO21`/`F-SEO22`** are the IDs used by the plans for the catalog-model
expansion and the far-future parking lot; the audit's own numbering stops at
`F-SEO20`, so these two are assigned here and are the only IDs in this register
not defined in `SEO-AUDIT.md`.
