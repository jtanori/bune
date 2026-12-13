# SEO Audit — Whole Site (Public + Admin Configuration Surface)

**Date:** 2026-12-11
**Branch audited:** `arena/fa72d569-com` (from `main` @ `50ea5f1`)
**Procedure:** [`docs/planning/AUDIT-PROCEDURE.md`](./AUDIT-PROCEDURE.md) §1 (surface) + §2 (global, categories 3/6/11) + §1.7 (surface/contract discipline)
**Truth sources:** `docs/adr/ADR-024-seo-structured-data.md` (Accepted),
`docs/specs/PAGES_SPEC.md` §6 (SEO contract, SEO-AC-01…06),
`docs/planning/STOREFRONT-AUDIT.md` §2.5 (`F-SEO01`…`F-SEO04`),
`docs/planning/GLOBAL-AUDIT.md` §13 rows 8–10.
**Method:** static code review **plus runtime measurement** against a production
build (`npm run build` → `next start`) backed by a real PostgreSQL 16.16 using
the documented sandbox toolchain (`docs/guides/SANDBOX-TOOLCHAINS.md` §2–§3:
`@embedded-postgres/linux-x64@16.16.0-beta.19`, migrations via `runMigrations()`,
seeds via `runSeeds()` → `scripts/seed.ts` → `seed-legal.ts`). Every runtime
claim below was captured from the served HTML, not inferred.
**Status:** `Implemented (unverified)` — audit only, no code changed.

> Prior findings are canonical and are **referenced, not re-filed** (§5 of the
> procedure). New IDs introduced here are `F-SEO05`…`F-SEO12` and `F-SEO-ADM01`…`03`.

---

## 0. Executive summary

The SEO plumbing in this codebase is genuinely good, and most of what the
2026-12-05 storefront audit called out is now shipped and measured working.
`buildPageMetadata` produces correct canonical + hreflang + OG/Twitter on every
page that calls it; the sitemap is hreflang-complete; robots.txt is precise;
Product/Breadcrumb/ItemList/FAQPage JSON-LD all parse and validate at runtime.

What is left is not plumbing — it is **three specific holes and one missing
admin capability**:

1. **The PDP soft-404.** A missing product returns **HTTP 200** with a
   `noindex` page-not-found body. That is the single most consequential SEO
   defect on the site: Google counts soft-404s as index bloat and they are
   indistinguishable from real pages to any crawler that does not honour
   `robots`. It reproduces on real PostgreSQL and is deterministic.
2. **Institutional metadata stopped two-thirds of the way.** Home/about/contact/
   FAQ are done, but the **six legal pages** still return the layout default
   `<title>Commerce Starter</title>`, and login/register/cart/account carry it
   too. On a storefront that ships statutory identity + legal packs, six
   indexable, sitemapped pages with one generic title is a real miss.
3. **`Organization` / `WebSite` JSON-LD was claimed and never built.** F-SEO03
   promised "FAQPage + Organization JSON-LD". FAQPage shipped; Organization did
   not. Also absent: `metadataBase`, a title template, and any OG image — so
   Google's site-logo and sitelinks-search-box surfaces are unaddressed, and
   every social share with a public page is text-only.
4. **There is no admin surface for SEO — at all.** No product override fields,
   no settings, no per-page control. The product editor has exactly three tabs
   (Details / Images / Prompts); there is no SEO column on `products`; there is
   no SEO key anywhere in the 55-key settings registry. Title and description
   are **hardcoded i18n copy** and can only be changed by a developer + redeploy.
   This is the direct answer to "do we have something in the admin to
   update/configure the SEO on each page": **no, nothing.**

| Severity         | Count | IDs                                                                                                                                      |
| ---------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **C** (critical) | 0     | —                                                                                                                                        |
| **H** (high)     | 1     | F-SEO05                                                                                                                                  |
| **M** (medium)   | 14    | F-SEO06, F-SEO07, F-SEO08, F-SEO09, F-SEO14, F-SEO15, F-SEO16, F-SEO17, F-SEO18, F-SEO19, F-SEO20, F-SEO-ADM01, F-SEO-ADM02, F-SEO-ADM03 |
| **L** (low)      | 4     | F-SEO10, F-SEO11, F-SEO12, F-SEO13                                                                                                       |

Counts include the 2026-12-11 second pass, which added findings `F-SEO14`–`F-SEO20`
from platform research and the conditional-SEO evaluation (§4A–4B).

**Verdict:** 🟡 **Yellow** — the shipped SEO _foundation_ is correct and better
than most commerce starters; the _completeness_ (soft-404, six generic pages,
organization schema, OG image) and the _operator control plane_ (none) are not.
Nothing here is a data-loss or access bug, so nothing is C. The soft-404 is H
because a crawler-visible correctness promise is broken on the highest-value
page type in the catalog.

**Extended 2026-12-11 (second pass).** The authoring surface is broader than the
first pass measured. Researching how Shopify, Yoast/Rank Math and Google's own
published rules handle per-page SEO produced **seven more findings**, two of
which are large:

- **`F-SEO16` — categories have no indexable page.** `categories` has slug,
  description and a parent tree; there is no route and no sitemap entry behind
  it, and the catalog canonical strips the category parameter. The highest-volume
  organic surface in a store has no destination.
- **`F-SEO14/15` — the product schema cannot express modern commerce.** No
  `brand`/`gtin`/`mpn`/`category` (merchant-listing eligibility capped), and the
  reduced price is deliberately kept out of structured data (correct for the
  active price, but it also means no sale annotation — that is a **contract**
  change, not a bug).

The conditional-SEO idea (featured / reduced price / prepared images) is
**buildable for sale price and images, blocked for "featured"** — there is no
`isFeatured` column; "featured" is only a sort order. Full evaluation in §4B.

---

## 1. What was measured (runtime evidence)

Route table captured from `next start` against real PostgreSQL 16.16.
`hl` = count of `<link rel="alternate" hreflang>` tags. `ld` = count of real
(non-RSC-payload) `application/ld+json` blocks.

| Route                                    | Status                  | `<title>`                                   | desc    | canonical | hl  | robots    | ld  | `@type`s                                 |
| ---------------------------------------- | ----------------------- | ------------------------------------------- | ------- | --------- | --- | --------- | --- | ---------------------------------------- |
| `/en`                                    | 200                     | Engineered for Physical & Digital Commerce. | ✓       | ✓         | 3   | —         | 0   | —                                        |
| `/en/about`                              | 200                     | About Commerce Starter                      | ✓       | ✓         | 3   | —         | 0   | —                                        |
| `/en/contact`                            | 200                     | Contact Us                                  | ✓       | ✓         | 3   | —         | 0   | —                                        |
| `/en/faq`                                | 200                     | Frequently Asked Questions                  | ✓       | ✓         | 3   | —         | 1   | FAQPage, Question, Answer                |
| `/en/terms`                              | 200                     | **Commerce Starter**                        | default | **—**     | 0   | —         | 0   | —                                        |
| `/en/privacy`                            | 200                     | **Commerce Starter**                        | default | **—**     | 0   | —         | 0   | —                                        |
| `/en/cookies`                            | 200                     | **Commerce Starter**                        | default | **—**     | 0   | —         | 0   | —                                        |
| `/en/shipping`                           | 200                     | **Commerce Starter**                        | default | **—**     | 0   | —         | 0   | —                                        |
| `/en/refunds`                            | 200                     | **Commerce Starter**                        | default | **—**     | 0   | —         | 0   | —                                        |
| `/en/accessibility`                      | 200                     | **Commerce Starter**                        | default | **—**     | 0   | —         | 0   | —                                        |
| `/en/catalog`                            | 200                     | Product Catalog                             | ✓       | ✓         | 3   | —         | 1   | ItemList, ListItem                       |
| `/en/products/minimalist-wool-hoodie`    | 200                     | Minimalist Wool Hoodie                      | ✓       | ✓         | 3   | —         | 1   | Product, Offer, BreadcrumbList, ListItem |
| `/en/products/does-not-exist-zzz`        | **200**                 | Commerce Starter                            | default | —         | 0   | `noindex` | 0   | —                                        |
| `/en/cart`                               | 200                     | **Commerce Starter**                        | default | —         | 0   | —         | 0   | —                                        |
| `/en/checkout` (empty cart)              | 307 → `/en/cart`        | —                                           | —       | —         | —   | —         | —   | —                                        |
| `/en/login`                              | 200                     | **Commerce Starter**                        | default | —         | 0   | —         | 0   | —                                        |
| `/en/register`                           | 200                     | **Commerce Starter**                        | default | —         | 0   | —         | 0   | —                                        |
| `/en/account` (signed out)               | 307 → `/en/login`       | —                                           | —       | —         | —   | —         | —   | —                                        |
| `/en/status`                             | 200                     | Service status                              | ✓       | ✓         | 3   | —         | 0   | —                                        |
| `/en/es-MX-missing`                      | 404                     | Commerce Starter                            | default | —         | 0   | `noindex` | 0   | —                                        |
| `/es-MX`                                 | 200                     | Diseñado para Comercio Físico y Digital.    | ✓       | ✓         | 3   | —         | 0   | —                                        |
| `/es-MX/terms`                           | 200                     | **Commerce Starter**                        | default | —         | 0   | —         | 0   | —                                        |
| `/es-MX/faq`                             | 200                     | Preguntas Frecuentes                        | ✓       | ✓         | 3   | —         | 1   | FAQPage, Question, Answer                |
| `/es-MX/products/minimalist-wool-hoodie` | 200                     | Minimalist Wool Hoodie                      | ✓       | ✓         | 3   | —         | 1   | Product, Offer, BreadcrumbList, ListItem |
| `/nonexistent`                           | 307 → `/en/nonexistent` | —                                           | —       | —         | —   | —         | —   | —                                        |

**Supporting artifacts:**

- `/sitemap.xml` → 200, **28 `<url>`** (11 static × 2 locales + 3 products × 2
  locales), **56 `xhtml:link`** hreflang entries, **6 `<lastmod>`** (products
  only). Every product and every institutional page is present. `/status`,
  `/unsubscribe`, `/owner-setup`, `/login`, `/register`, `/cart`, `/checkout`,
  `/account` are correctly **excluded**.
- `/robots.txt` → 200. `Allow: /`; disallows `/admin`, `/api`, `/checkout`,
  `/login`, `/account`, `/orders`, `/cart`, `/register` across `en`, `es-MX`
  **and** the unprefixed fallback; `Host:` and `Sitemap:` absolute.
- `/spec` (OpenAPI JSON) and `/spec/agent` (markdown agent pack) are **public and
  not disallowed** in robots.txt — see F-SEO12.

---

## 2. Prior findings — status

| ID          | Claim                                         | Status at `50ea5f1`     | Evidence                                                                                                                                                                     |
| ----------- | --------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F-SEO01** | Only 2 of 14 pages have metadata              | **Partially addressed** | Home/about/contact/FAQ + catalog + PDP + status have `generateMetadata`; 6 legal pages, cart, login, register, account do not (§1). Remaining scope re-filed as **F-SEO06**. |
| **F-SEO02** | Sitemap omits institutional pages             | **Addressed**           | 11 static routes × 2 locales + products, hreflang-complete (`sitemap.ts:20-36`).                                                                                             |
| **F-SEO03** | No FAQPage / Organization JSON-LD             | **Partially addressed** | FAQPage shipped (`faq/page.tsx:36-48`, runtime ✓). **Organization + WebSite still absent** → re-filed as **F-SEO07**.                                                        |
| **F-SEO04** | OG images depend on unrendered product images | **Advanced**            | Product images now exist end-to-end; PDP emits `og:image`. But home/catalog/about/contact/faq still have **no** `og:image` → **F-SEO08**.                                    |

GLOBAL-AUDIT §13 rows 8–10 are therefore **not fully paid off**: row 10 says
"FAQPage + Organization", and only half of it exists.

---

## 3. Findings

### F-SEO05 · Missing product returns HTTP 200 (soft-404) — **H**

**Evidence (runtime, real PostgreSQL):**

```
GET /en/products/does-not-exist-zzz  ->  HTTP 200
<title>Commerce Starter</title>
<meta name="robots" content="noindex">
body: "Page not found" (the locale not-found boundary)
```

Contrast: `/en/es-MX-missing` → **404**, `/es-MX/nonexistent` → **404**.

**Cause.** `src/app/[locale]/products/[slug]/loading.tsx` exists, so Next opens
the response stream before the page resolves. `ProductPage` then calls
`notFound()` (`products/[slug]/page.tsx:73`) after bytes have flushed, and the
status line is already committed as `200`. Next injects `noindex` for its
not-found boundary, which is the only thing keeping this from being an
indexation bug rather than a hygiene bug.

**Consequence.** Every expired product URL (renamed slug, archived-then-deleted
product, typo, inbound stale link) answers `200 OK` with a generic page. Google
reports these as _Soft 404_ and holds them in the index; crawl budget is spent
re-crawling pages that will never come back; `noindex` is a hint honoured by
major engines but **not** by every agent, scraper, or downstream consumer of the
status code. The site also cannot distinguish "product gone" from "product
served" in logs, monitoring, or CDN cache keys.

**Fix (S).** Keep the skeleton but stop the flush before the status is decided:
`await` the data load in the route before rendering the boundary, or move the
skeleton behind `<Suspense>` inside the page rather than as a route-level
`loading.tsx`, and confirm `notFound()` runs before the first flush. Acceptance:
`curl -o /dev/null -w '%{http_code}' /en/products/<missing>` returns `404`, and
the PDP E2E asserts it.

**Owner:** ISS-194 (SEO completion). **Test:** add to
`tests/e2e/seo-metadata.spec.ts`; the harness already exists.

---

### F-SEO06 · Six legal pages + 4 auth/flow pages have no page metadata — **M**

**Evidence.** `/en/{terms,privacy,cookies,shipping,refunds,accessibility}` and
`/es-MX/terms` all render the **layout default**
`<title>Commerce Starter</title>` with
`<meta name="description" content="Production-ready modular e-commerce starter">`,
**no canonical**, and **no hreflang** (§1). `cart`, `login`, `register` share the
same default. Only `admin/setup` and `unsubscribe` set `robots` explicitly.

The legal routes are thin wrappers:

```tsx
// src/app/[locale]/terms/page.tsx  (identical shape for all six)
export default async function TermsPage({ params }) {
  const { locale } = await params;
  return <LegalDocumentPage locale={locale} documentKey="terms" />;
}
```

`LegalDocumentPage` renders the versioned bundle but exports no metadata, so the
title/description never reach the route.

**Consequence.** Six indexable, sitemapped pages share one title and one
description — duplicate-title clusters, no canonical, no hreflang, so the
`es-MX` and `en` legal documents compete with each other and with the homepage
for brand queries. Legal pages are also exactly the pages trust-motivated
searchers land on ("refunds", "shipping"), and they currently show a title that
says nothing about the document.

**Fix (S).** Add `generateMetadata` to each legal route (or hoist it into
`LegalDocumentPage`'s caller) using `buildPageMetadata` with the document's own
title/subtitle keys and `path: "/<documentKey>"`. Add `robots: { index: false }`
(not `noindex` + link, but a deliberate choice) to `cart`, `login`, `register`
— they are in `robots.txt` already but `noindex` is the durable signal if a URL
is ever shared directly. **Acceptance:** no public route returns
`<title>Commerce Starter</title>`; unit test asserts every legal route exports
metadata.

---

### F-SEO07 · `Organization` / `WebSite` JSON-LD missing; no `metadataBase`, no title template — **M**

**Evidence.**

```bash
grep -rn "Organization\|WebSite\|SearchAction" src   # -> 0 hits
grep -rn "metadataBase" src                          # -> 0 hits
grep -rn "template:" src/app src/modules/seo         # -> 0 hits
```

Current titles are emitted **bare** (`<title>About Commerce Starter</title>`),
not `About Commerce Starter | <brand>`; `metadata.ts:23` documents a title
template that does not exist. Brand identity for Google's knowledge panel /
site-logo and for the sitelinks search box is entirely absent, even though
`brandConfig` already holds name, email, phone, address and socials
(`src/config/brand.ts`), and `src/config/legal.ts` resolves the statutory
identity — the data an `Organization` node needs is already in the repo.

**Consequence.** No logo, no `sameAs` social association, no sitelinks search
box eligibility, no `WebSite.url` entity for Google to attach. This is a
_missing rich-result surface_, not a broken one — hence M, not H.

**Fix (S).** Add `organizationJsonLd()` and `websiteJsonLd({ searchAction })` to
`src/modules/seo/json-ld.ts` (pure + unit-tested pattern already exists), and
emit one `@graph` from `src/app/[locale]/layout.tsx`. Add `metadataBase: new
URL(siteUrl())` and `title.template: "%s | " + brandConfig.name` in the locale
layout. **Acceptance:** home HTML contains a parseable `Organization` and
`WebSite` node; unit test asserts the `sameAs` and `potentialAction` shapes.

---

### F-SEO08 · No OG/Twitter image anywhere except PDP — **M**

**Evidence.** `og:image` count: `/en` → 0, `/en/catalog` → 0, `/en/about` → 0.
PDP → 1 (from product images). No `src/app/**/opengraph-image.*` file exists.
No `public/` directory exists at all (so no favicon either).

**Consequence.** Every share of the homepage, catalog, about, contact, FAQ and
all legal pages renders as a text-only card. For a storefront whose primary
acquisition channel is link-sharing, this is a visible quality gap and a click-
through cost on every non-product URL.

**Fix (S).** Add `src/app/[locale]/opengraph-image.tsx` (Next `ImageResponse`)
rendering brand name + tagline + optional product title, and an `icon.svg`/
`favicon.ico`. Pass it as the default `images` in `buildPageMetadata` when the
caller supplies none. **Acceptance:** `/en`, `/en/catalog`, `/en/terms` all emit
`og:image` and `twitter:card=summary_large_image`.

---

### F-SEO09 · `loading.tsx` skeletons are the mechanism behind F-SEO05; two more routes share the risk — **M**

**Evidence.** `find src/app -name loading.tsx` →
`products/[slug]`, `catalog`, and three `admin/my-*`. Only the PDP combines a
route-level `loading.tsx` with a `notFound()` call. `catalog/loading.tsx` is
safe today only because catalog never 404s.

**Consequence.** This is the class, not the instance. Any future route that adds
a `loading.tsx` _and_ a `notFound()`/`redirect()` will silently produce a
soft-404 or a soft-redirect with the same shape. The defect will be invisible in
unit tests and only appear in the served status line.

**Fix (S).** Document the rule in `PAGES_SPEC.md` §6 (route-level streams commit
the status before guards run; use in-page `<Suspense>` for skeletons), and add a
one-line runtime assertion in the E2E suite that walks every sitemap URL and
asserts `status in (200, 301, 308, 404)`. **Acceptance:** a new route with a
`loading.tsx` cannot be added without the status assertion failing.

---

### F-SEO10 · No per-document metadata on legal pages makes the version/draft state invisible to crawlers — **L**

**Evidence.** Legal documents carry `version` and a mandatory draft banner
(`legal-document-page.tsx`); none of that reaches the head. `og:type` is
`website` for legal documents.

**Consequence.** Minor: the draft/version state is a trust signal that could be
surfaced in structured data (`Legislation`/`Article` with `dateModified`). Not
required for indexation.

**Fix (S).** Optional; fold into F-SEO06's metadata pass. Low priority.

---

### F-SEO11 · `Host:` directive in robots.txt is non-standard and ignored by Google — **L**

**Evidence.** `/robots.txt` emits `Host: http://localhost:3000/`. `Host` is a
Yandex extension; Google ignores it.

**Consequence.** Harmless but misleading — an operator reading robots.txt may
believe it does something. The `Sitemap:` line is the one that matters and is
correct.

**Fix (S).** Remove `host` from `robots()` return, or keep it only if Yandex is
a target market (it is not, per the es-MX/en locale set).

---

### F-SEO12 · `/spec` and `/spec/agent` are public and not disallowed — **L**

**Evidence.** `/spec` → 200 `application/json` (OpenAPI 3.1); `/spec/agent` →
200 markdown. `grep -c spec robots.txt` → **0**. The registry has
`runtime.specPublicEnabled`, so publication is a deliberate operator setting —
but when it _is_ public, nothing tells crawlers how to treat it.

**Consequence.** These are documentation surfaces. They are not harmful to index
(as human-readable API docs they can even be useful), but they will rank for
`"Commerce Starter API"`-shaped queries with a JSON blob and compete with the
real storefront. Also note the OpenAPI `servers[].url` renders the **configured**
origin, which is correct.

**Fix (S).** Either add `/spec` to `robots.ts` disallow when
`runtime.specPublicEnabled` is true, or emit `X-Robots-Tag: noindex` on the two
routes. Decide the intent and encode it.

---

### F-SEO13 · `openGraph.locale` uses `en_US` for a store that ships `en` + `es-MX`; no `alternateLocale` — **L**

**Evidence.** `metadata.ts:56` maps a region-less `en` to `en_US` (correct, and
unit-tested). But `buildPageMetadata` never sets `openGraph.alternateLocale`, so
a Spanish-reading share of an `en` page is not told the `es-MX` variant exists.

**Consequence.** OG language alternation is advisory; low impact.

**Fix (S).** Set `alternateLocale` to the other routed locales in
`buildPageMetadata`. One line + one test.

---

## 4. Admin configuration surface — the direct answer

**Question:** _"Do we have something in the admin to update/configure the SEO on
each page?"_

**Answer: No. There is no SEO surface in the admin whatsoever — not for
products, not for pages, not in settings.**

Mechanical evidence:

```bash
# Every SEO-ish token across the whole admin surface:
grep -rniE "seo|meta[ _-]?title|meta[ _-]?description|og[:_-]?image|canonical|noindex|sitemap|robots" \
  "src/app/[locale]/admin" src/components/settings src/modules/settings
# -> only admin/setup/page.tsx (its own robots meta) and one comment in registry.ts
```

- **Product editor** (`/admin/products/[id]/edit`) has exactly three tabs —
  `details`, `images`, `prompts` (`page.tsx:205,220,237`). The details form
  exposes title, slug, description, productType, category, isArchived, variants,
  options and attributes. **No SEO title, no SEO description, no canonical
  override, no OG image, no noindex toggle.**
- **Schema.** `products` has `title`, `slug`, `description`, `metadata` (jsonb,
  internal), `attributes` (public specs). There is **no** `seo_title`,
  `seo_description`, `canonical_url`, or `noindex` column, and no
  `page_seo`/`seo_overrides` table.
- **Settings registry** — 55 keys across business/operations/developer tiers.
  **Zero** SEO keys. `grep -in "seo\|canonical\|sitemap\|ogImage"` over
  `registry.ts` returns only an unrelated comment.
- **Catalog import** (`parser.ts`) accepts `slug`, `title`, `description`,
  `categorySlug`, price/stock/etc. **No SEO columns** — so even the bulk path
  cannot set an SEO title.
- **Institutional pages** cannot be edited at all: title/description come from
  `messages/{en,es-MX}.json` (`Home.heroTitle`, `Pages.aboutTitle`, …). Changing
  a page title is a source edit + redeploy, and it is **not translated for the
  operator** (it is developer copy).

### What this means

The SEO copy for every page is **global i18n strings**, which is a defensible
default for a starter — but it means:

1. An operator **cannot** write a per-product SEO title/description, which is the
   single highest-value SEO control a store owner has (product pages are where
   revenue queries land).
2. An operator **cannot** noindex a single page, fix a duplicate, or change a
   homepage title without a developer and a deploy.
3. There is **no provenance** for SEO copy (unlike every other operator-facing
   value — see ADR-035, which classifies settings as secret / config-var /
   admin-setting and requires DB-backed policy to be audit-logged).

This is a **feature gap against the product's own contract**: `PAGES_SPEC.md`
§6 defines the SEO _rendering_ contract precisely, and ISS-194 owns "SEO
completion", but nothing in the admin spec or the settings registry claims an
SEO _authoring_ surface — so it was never built.

### Proposed admin surface (spec, not built)

| ID              | Gap                                                                                                                                                                                                                | Severity |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| **F-SEO-ADM01** | No per-product SEO overrides (title, description, canonical, OG image, noindex). Storefront falls back to `products.title`/`description` today, which is a _good_ default — the gap is the absence of an override. | **M**    |
| **F-SEO-ADM02** | No SEO settings group in `/admin/settings/configuration` (site-wide title template, default description, default OG image, `Organization` identity source, sitemap toggle).                                        | **M**    |
| **F-SEO-ADM03** | No per-page SEO for institutional pages — title/description live only in `messages/*.json`, developer-edited and untranslated for operators.                                                                       | **M**    |

**Recommended shape** (consistent with the existing system, per ADR-035):

1. **Schema (expand-phase migration):** add nullable `seo_title`,
   `seo_description`, `canonical_url`, `noindex` to `products`; nullable
   `seo_og_image_url` if OG overrides are wanted. Nullable = zero backfill, and
   the builders already do `?? products.title` / `?? products.description`.
2. **Product editor:** a fourth tab `seo` beside details/images/prompts, with a
   live length hint (title ≤ 60, description ≤ 160) and a "use product title"
   placeholder showing the inherited value — the same _provenance_ pattern the
   settings screen already uses (`sourceLabel`: set in admin / env default /
   built-in default).
3. **Settings:** an `seo` group in the registry — `seo.titleTemplate`,
   `seo.defaultDescription`, `seo.organizationName`, `seo.organizationLogoUrl`,
   `seo.sitemapEnabled`. Every one is a `business` tier `admin-setting` with an
   env default and an audit row on change, exactly like
   `module.generatedDeliverables`.
4. **Institutional pages:** either a thin `page_seo` table keyed by
   `(locale, path)` with a settings-managed editor, **or** — cheaper and
   consistent with ADR-018 (content management) — extend the existing legal
   pack pattern to a copy pack. Decide deliberately; do not leave it in JSON
   files by accident.
5. **Rendering:** `generateMetadata` resolution order becomes
   `row.seoTitle ?? buildFromProduct ?? i18nCopy`, and
   `serializeJsonLd`/`buildPageMetadata` stay untouched (they are already
   correct). **Acceptance:** an operator sets an SEO title in admin, the PDP
   `<title>` and `og:title` change within one request, and an audit row appears.

**Do not** put SEO copy in `storeConfig`/`brandConfig` (a redeploy to change a
title would re-create the ISS-182 defect class that ADR-035 exists to prevent).

---

## 4A. How other platforms do it (evaluation input)

Researched against the three dominant patterns in commerce SEO authoring, plus
Google's own published rules — because a design that ignores either produces
metadata Google discards.

### Shopify — per-entity fields, blank means "inherit"

Every product, collection, page and blog post has a **Search engine listing**
panel with exactly two free-text fields (page title ≤70 chars, meta description
≤320 chars, recommended 60/160). The load-bearing behaviour is what a **blank**
field does: Shopify stores _nothing_ and at render time falls back to the
product title (first ~70 chars) and the description (first ~320 chars, HTML
stripped). Consequences that changed my recommendation:

- **A blank SEO title tracks the product name.** Rename the product and the
  title follows. If Shopify had copied the title into the SEO field at save
  time, every rename would leave a stale title behind. _This project's
  proposed `seo_title` column must keep that property:_ `NULL` = inherit,
  never a copied value.
- **Blank is not "cleared"** — a blank CSV cell hands the page back to the
  fallback rather than emptying the field. That is exactly the provenance model
  this codebase already uses for settings (`stored` / `env default` /
  `built-in default`), so the admin UX should show the inherited value in the
  field's placeholder, not pre-fill it.
- Shopify has **no native SEO control for the auto-generated `/products` and
  `/collections` index pages**; merchants work around it in theme code. A
  first-class implementation should not inherit that hole.
- Google overrides both fields routinely: the title link is generated from
  `<title>`, `<h1>`, `og:title`, prominent text and inbound anchor text, and
  the description is "one candidate among several". Both are **hints, not
  instructions** — which is why the admin must show a _rendered preview_, not
  a character counter alone.

### Yoast / Rank Math — template variables + per-page override

The WordPress pattern is a **template with variables resolved per URL at render
time** (`%title% %sep% %sitename%`, plus `%category%`, `%sku%`, `%price%`,
`%price_min%`, `%price_max%`, `%availability%`, `%vendor%`, `%excerpt%`), set
once per content type, with a per-page override box that beats the template.
The transferable lessons:

- **The brand/separator belong in the template, never typed into each title.**
  This project has neither today (`F-SEO07`). Hand-typed brand suffixes are
  the documented cause of "boilerplate title" rewrites.
- **Variables must be resolved, not snapshotted** — otherwise a price or
  category change leaves stale copy in the metadata.
- **`%seo_title%` must not be usable inside the template that produces it**
  (circular). Any variable system here needs the same guard.
- Variable-driven titles need a **rendered preview per product**, because one
  template fits one product and clips another.

### Google — the rules that decide whether any of this survives

| Rule                                                       | Source behaviour                                                                                                                                                                                     | Consequence for this design                                                                                               |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Title is a _hint_; Google rewrites it                      | Generated from `<title>`, `<h1>`, `og:title`, prominent text, anchors, `WebSite` data                                                                                                                | Keep title and `<h1>` semantically aligned (`F-SEO17`)                                                                    |
| Over-long titles are rewritten                             | >70 chars ≈ 99.9% rewritten; >60 ≈ 76%; 51–60 ≈ 39–42%. Measured in **pixels** (~580 desktop / ~485 mobile), not characters                                                                          | Admin needs a pixel-width preview, not just a counter                                                                     |
| Boilerplate / duplicate titles are rewritten               | Same template suffix on every product reads as template output                                                                                                                                       | Brand suffix from template, one per page, never hand-typed                                                                |
| Keyword stuffing is rewritten                              | Repeated variants in one title                                                                                                                                                                       | (Linter should flag; not a hard block)                                                                                    |
| Description is one candidate among several                 | Used only when it is more accurate than page content                                                                                                                                                 | Template descriptions must be _specific_, or they will be discarded                                                       |
| Sale price is structured data, not display                 | `Offer.price` = active price; strikethrough = `UnitPriceSpecification` with `priceType: StrikethroughPrice`; sale window via `validFrom` + `validThrough`/`priceValidUntil` (ISO 8601 with timezone) | **This project emits the strikethrough price nowhere** (`F-SEO15`); `compareAtPriceInCents` is display-only _by contract_ |
| `priceValidUntil` in the past suppresses the snippet       | —                                                                                                                                                                                                    | A sale-end date is required before emitting sale pricing                                                                  |
| Merchant listings want `brand` + `gtin`/`mpn` + `category` | Product snippets need `brand`; merchant listings need `gtin`/`mpn`                                                                                                                                   | **None of these columns exist** (`F-SEO14`)                                                                               |
| Product markup must be in the initial HTML                 | JS-injected markup weakens Shopping crawls                                                                                                                                                           | Already true — PDP JSON-LD is server-rendered ✓                                                                           |

**Verdict from the research:** the right shape for this project is
**"Shopify fields + Yoast templates + this repo's own provenance model"** —
DB-backed overrides that are `NULL` by default (inherit), a settings-defined
template layer for the defaults, and a rendered preview. Not a static default
string per page type, and not a copied snapshot.

---

## 4B. Evaluation of the conditional-SEO idea (featured / sale / images)

The request is to let a product's SEO derive from its **state** — featured,
reduced price, prepared OG images — not just its record fields. Evaluated
honestly against what the schema can support today:

| Condition you named               | Schema support **today**                                                                                 | What is needed before a rule can fire                                                                                                                                         | Verdict                                                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Has a reduced price**           | `productVariants.compareAtPriceInCents` exists (display-only by ISS-113); `Offer.price` = `priceInCents` | A sale-end date (for `priceValidUntil`) and consent to emit `StrikethroughPrice`. Money stays server-authoritative: the JSON-LD must read the same value checkout charges.    | **Buildable now, with a date field.** Rules: `hasSale` → "On sale" suffix; `savePct` variable; strikethrough spec. |
| **Has prepared SEO/OG images**    | `productImages` (url, alt, sortOrder) + `productImageUrl()` resolver; PDP already emits `og:image`       | Nothing structural. Needs a **per-image SEO designation** (`purpose/kind`: `gallery` vs `og` vs `seo`), because "the first gallery image" is a bad default for a social card. | **Buildable now.** Without the designation, a rule can only guess.                                                 |
| **Is featured**                   | **No `isFeatured` column.** `"featured"` is a _sort mode_ = newest-first (ISS-190 decision 2)            | A real merchandising flag (boolean + `featuredFrom/Until`), or the condition is unexpressible.                                                                                | **Blocked — schema.** Do not fake it from `sort`/`newest`.                                                         |
| Is new / low stock / on backorder | `createdAt`, `inventoryLevels.availableStock` exist                                                      | Nothing structural.                                                                                                                                                           | **Buildable now.**                                                                                                 |
| Is a booking / digital product    | `products.productType` exists                                                                            | Nothing structural; changes the title noun and schema type (`Service`/`DigitalDocument`).                                                                                     | **Buildable now.**                                                                                                 |
| Is in category X                  | `categories` (name, slug, description, parentId) exist                                                   | Nothing structural.                                                                                                                                                           | **Buildable now.**                                                                                                 |
| Has reviews / rating              | **No reviews table** (explicitly out of scope, ISS-195)                                                  | Would need the reviews feature first.                                                                                                                                         | **Deferred — out of scope.**                                                                                       |

**Three design rules the evaluation produced — these are constraints, not
preferences:**

1. **Conditions must be resolved server-side, never stored as resolved text.**
   If "On sale" is written into `seo_title` when the sale starts, it is still
   there when the sale ends. Store **rules** (which condition, which template
   fragment) and resolve at request time — the same rule that makes Shopify's
   blank field correct.
2. **Rules resolve in a fixed precedence chain**, and the chain must be
   inspectable in the admin ("this title came from: manual override → sale rule
   → template → product title"). Undocumented precedence is how SEO systems
   become unauditable.
3. **Conditional copy must never contradict the visible page.** Google demotes
   a title that promises a sale the page does not show. Every conditional
   fragment therefore has to be derived from the same query that renders the
   buy box — not from a second, independent read. That is a real risk in this
   codebase because `generateMetadata` and the page currently issue **two
   separate product queries** (`F-SEO23`).

**Recommended precedence (per page type):**

```
1. Manual override        products.seo_title (NULL = skip)          — operator
2. Conditional rule       e.g. hasSale → "{name} — {savePct}% off"  — operator-defined, resolved live
3. Template               seo.productTitleTemplate (settings)       — operator-defined, with variables
4. Built-in default       products.title                            — code
```

Each level is nullable, so the operator configures exactly as much as they want
and **inherits the rest** — the property that makes the Shopify model durable.

---

## 5. Per-surface evaluation

| Surface                 | Metadata                                                   | Canonical/hreflang                  | Structured data                        | Verdict                   |
| ----------------------- | ---------------------------------------------------------- | ----------------------------------- | -------------------------------------- | ------------------------- |
| Home                    | ✓ own title/desc                                           | ✓                                   | **✗** (no Organization/WebSite)        | 🟡                        |
| Catalog                 | ✓                                                          | ✓ (facet params correctly excluded) | ✓ ItemList                             | 🟢                        |
| PDP                     | ✓ title/desc/OG image                                      | ✓                                   | ✓ Product+Offer+Breadcrumb in `@graph` | 🟢                        |
| PDP 404                 | **✗ soft-404, HTTP 200**                                   | —                                   | —                                      | 🔴                        |
| About / Contact / FAQ   | ✓                                                          | ✓                                   | ✓ FAQPage (faq)                        | 🟢                        |
| Legal ×6                | **✗ layout default**                                       | **✗**                               | ✗                                      | 🔴                        |
| Cart / Login / Register | **✗ layout default**                                       | —                                   | —                                      | 🟡 (disallowed in robots) |
| Status                  | ✓, excluded from sitemap                                   | ✓                                   | —                                      | 🟢                        |
| Sitemap                 | 28 URLs, 56 hreflang, 6 lastmod, correct exclusions        |                                     |                                        | 🟢                        |
| robots.txt              | precise 8-route × 3-prefix policy; `Host` non-standard (L) |                                     |                                        | 🟢                        |
| Admin                   | **no SEO surface at all**                                  |                                     |                                        | 🔴                        |

---

## 6. Prioritised roadmap

### Sprint 0 — correctness (hours)

| #   | Item                                                                                   | Findings | Effort |
| --- | -------------------------------------------------------------------------------------- | -------- | ------ |
| 0.1 | Fix PDP soft-404 → real 404                                                            | F-SEO05  | S      |
| 0.2 | Metadata for the six legal pages + cart/login/register                                 | F-SEO06  | S      |
| 0.3 | Document the `loading.tsx` + `notFound()` rule; add status assertion over sitemap URLs | F-SEO09  | S      |

### Sprint 1 — completeness (1–2 days)

| #   | Item                                                               | Findings      | Effort |
| --- | ------------------------------------------------------------------ | ------------- | ------ |
| 1.1 | `Organization` + `WebSite` JSON-LD, `metadataBase`, title template | F-SEO07       | S      |
| 1.2 | Default OG image via `ImageResponse` + favicon/apple-icon          | F-SEO08       | S      |
| 1.3 | `alternateLocale`; drop `Host`; decide `/spec` policy              | F-SEO11/12/13 | S      |

### Sprint 2 — admin control plane (the actual ask)

| #   | Item                                                           | Findings    | Effort |
| --- | -------------------------------------------------------------- | ----------- | ------ |
| 2.1 | `products` SEO columns + migration (expand phase)              | F-SEO-ADM01 | S      |
| 2.2 | Product editor "SEO" tab with inherited-value provenance       | F-SEO-ADM01 | M      |
| 2.3 | `seo.*` admin settings group + audit rows                      | F-SEO-ADM02 | M      |
| 2.4 | Institutional page SEO authoring (table or copy pack — decide) | F-SEO-ADM03 | M      |
| 2.5 | SEO resolution order in `generateMetadata` + tests             | all three   | M      |

---

## 7. Suggested issue specs

The consolidated, prioritised issue list is **§12 (ISS-A … ISS-P)**. It
supersedes the two-issue sketch from the first pass and the original
`ISS-194` scope:

- **ISS-194 (existing) — close out.** `F-SEO02` (sitemap) is addressed; the
  metadata and Organization work moves to **ISS-B** and **ISS-H**.
- **ISS-A … ISS-C (P0)** — soft-404 and the metadata/legal-page completion.
- **ISS-D … ISS-G (P1)** — the SEO authoring capability (§11, F-01…F-04, F-08).
- **ISS-H … ISS-M (P2)** — rich results, OG image, category pages, schema.
- **ISS-N … ISS-P (P3)** — consistency and polish.

## 8. Evidence index

```bash
# revision
git rev-parse --short HEAD                     # 50ea5f1

# real database (docs/guides/SANDBOX-TOOLCHAINS.md §2–3)
npm i @embedded-postgres/linux-x64@16.16.0-beta.19
initdb -D /tmp/pgdata -U commerce --auth=trust --encoding=UTF8
pg_ctl -D /tmp/pgdata -o "-p 5433 -k /tmp" -l /tmp/pg.log start
# CREATE DATABASE via the postgres JS client (no psql binary)
npx tsx -e 'import { runMigrations } from "./src/infrastructure/db/migrate"; runMigrations();'
npx tsx --conditions=react-server -e 'import { runSeeds } from "./src/infrastructure/db/seed"; runSeeds();'
npx tsx scripts/seed.ts && npx tsx src/infrastructure/db/seed-legal.ts

# build + serve
npm run build && npx next start -p 3000

# per-route metadata table (status, title, description, canonical, hreflang, robots, JSON-LD @types)
curl -s http://localhost:3000/en/terms | grep -E '<title>|canonical|hreflang|robots'
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/en/products/does-not-exist-zzz   # -> 200  (F-SEO05)
curl -s http://localhost:3000/sitemap.xml | grep -c '<url>'                                   # -> 28
curl -s http://localhost:3000/robots.txt
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/spec                             # -> 200  (F-SEO12)

# admin surface absence
grep -rniE "seo|meta[ _-]?title|meta[ _-]?description|og[:_-]?image|canonical|noindex|sitemap|robots" \
  "src/app/[locale]/admin" src/components/settings src/modules/settings
find src/app -name loading.tsx
grep -n 'id: "' "src/app/[locale]/admin/products/[id]/edit/page.tsx"   # details, images, prompts only
grep -cE '^\s+key: "' src/modules/settings/registry.ts               # 55 keys, none seo.*
```

**Unit tests already green:** `npx vitest run tests/unit/seo.test.ts` → 18/18
pass (JSON-LD builders, escaping, canonical/hreflang, sitemap shape, newsletter).

**Limitation.** No browser used; all metadata claims are from served HTML over
HTTP (which is what a crawler sees). The OG image _rendering_ (F-SEO08) is a
recommendation, not a measured failure — no `opengraph-image` route exists to
measure. Nothing here required credentials we did not have.

---

## 9. Strengths — do not break these

- **`buildPageMetadata` is correct and pure.** Canonical + per-locale hreflang +
  `x-default` + OG/Twitter + `summary_large_image` switching, all unit-tested.
  The catalog canonical correctly **excludes** facet query params.
- **`serializeJsonLd` escapes `<`**, so merchant-supplied product text can never
  break out of the script tag. That is a real XSS hardening most starters miss.
- **JSON-LD pricing is disciplined:** `Offer.price` derives only from
  `priceInCents`; `compareAtPriceInCents` is never emitted as a price
  (SEO-AC-02). This is the kind of rule that prevents Google Merchant penalties.
- **`Product` + `BreadcrumbList` ship as one `@graph`** — the production-grade
  shape, verified parsing at runtime.
- **The sitemap is hreflang-complete and correctly excludes** `/status`,
  `/unsubscribe`, `/owner-setup`, auth and checkout routes.
- **robots.txt expands locale prefixes properly** (`/en/admin`, `/es-MX/admin`,
  `/admin`) instead of only the unprefixed path.
- **One sitemap source of truth (`siteUrl()`)** feeds metadata, sitemap, robots
  and JSON-LD, so the canonical origin cannot drift between them.
- **i18n parity:** every public title/description exists in both `en` and
  `es-MX` (`Preguntas Frecuentes`, `Diseñado para Comercio Físico y Digital`).

---

## 11. Features required for first-class SEO authoring

Ordered by what unlocks the rest. `F-01…F-04` are the authoring core; `F-05…F-08`
are the lever that makes it accurate; `F-09…F-12` are guardrails and discovery.

### Tier A — the authoring core

| #         | Feature                                                                                                                                                       | What "done" looks like                                                                                                                                                                       | Depends on                               |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| **F-01**  | **Per-product SEO override** — `seo_title`, `seo_description`, `canonical_url`, `noindex`, plus `seo_og_image`                                                | A fourth "SEO" tab on the product editor. **All fields nullable; blank = inherit** (Shopify rule). Saving a title changes `<title>`/`og:title` on the next request; an audit row is written. | F-SEO-ADM01, F-SEO19                     |
| **F-02**  | **Template + variable layer** — `{name}`, `{price}`, `{savePct}`, `{category}`, `{brand}`, `{sku}`, `{availability}`, `{year}` resolved **at request time**   | Settings hold one template per page type; a product with no manual override and no rule gets the resolved template. Variables never resolvable recursively.                                  | F-02b                                    |
| **F-02b** | **Template resolver (pure module)** — parse, validate unknown variables, resolve from a typed context                                                         | Unit-tested resolver: unknown `{var}` fails at save time, not silently in production. Circular self-reference rejected.                                                                      | —                                        |
| **F-03**  | **Conditional rules** — `when hasSale` / `isNew` / `isFeatured` / `isLowStock` / `isBackorder` / `productType` / `inCategory` → title or description fragment | Rules stored as rows (ordered), resolved server-side per request. **Never persisted as resolved text.** Admin shows the active rule and its output.                                          | F-01, F-02, F-SEO15, `isFeatured` column |
| **F-04**  | **Precedence chain + provenance** — manual → rule → template → built-in                                                                                       | The SEO tab states exactly which level produced the current value ("from: sale rule"). Reuses the `stored/env default/built-in default` pattern already in settings.                         | F-01…F-03                                |

### Tier B — the levers (accuracy and trust)

| #        | Feature                                                                                                                                                   | What "done" looks like                                                                                                                                           | Depends on               |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| **F-05** | **SEO/OG image designation** — per-image `purpose` (`gallery`/`og`/`seo`) with a resolved fallback chain                                                  | Social card picker in the product editor; OG uses the designated image, else first gallery image, else site default. Alt text required for the designated image. | F-SEO08, `productImages` |
| **F-06** | **Rendered previews** — SERP (desktop + mobile, pixel width), OG card, Twitter card                                                                       | Live preview beside each field; pixel-width truncation visible, not a character counter.                                                                         | F-01, F-02               |
| **F-07** | **Catalog-wide SEO report** (`/admin/seo`) — missing/duplicate/over-long titles, missing descriptions, products without OG image, pages with no canonical | Sortable, filterable, exportable. Feeds a `check-seo` script usable in CI.                                                                                       | F-01, F-05               |
| **F-08** | **Redirect management** — slug-change auto-redirect + manual redirect CRUD, surfaced per entity                                                           | Renaming a slug creates a 308; the admin lists it; manual redirects are editable.                                                                                | F-SEO19                  |

### Tier C — institutional pages, discovery, and machine reading

| #        | Feature                                                                         | What "done" looks like                                                                                                                                                                              | Depends on  |
| -------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| **F-09** | **Per-page SEO for institutional routes** (home/about/contact/FAQ/legal)        | A page-SEO record keyed `(locale, path)` — or a copy pack per ADR-018 — editable in admin, defaulting to the existing i18n copy. **Decide the storage; do not leave it in JSON files by accident.** | F-SEO-ADM03 |
| **F-10** | **Category landing pages** with `CollectionPage` + intro copy + sitemap entries | Category URL is indexable, self-canonical when paginated, and appears in the sitemap.                                                                                                               | F-SEO16     |
| **F-11** | **Organization / WebSite / metadataBase / title template**                      | One `@graph` from the locale layout; site logo, `sameAs`, sitelinks search box eligible.                                                                                                            | F-SEO07     |
| **F-12** | **Default OG image generator** (`ImageResponse`) + favicon/apple-icon           | Every non-product page shares a branded card; products use their designated image.                                                                                                                  | F-SEO08     |

**Explicitly out of the feature list** (so it is not silently "planned"):
reviews/`AggregateRating` (needs ISS-195), multi-language per-product
translations (the routing is locale-first; per-locale product copy is a content
model change), and Merchant Center feed generation (a different system — the
site should expose correct _page_ markup, not pretend to be a feed).

---

## 12. Issues to solve (from the audit findings)

The compiled, filed-ready list — with issue IDs `ISS-219`…`ISS-234`, EPIC-015,
dependencies, release grouping and per-issue acceptance criteria — lives in
**[`SEO-ISSUE-REGISTER.md`](./SEO-ISSUE-REGISTER.md)**. This section keeps the
priority summary only; the register is the source for issue bodies.

| Priority | Issues                                               | Theme                                                         |
| -------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| **P0**   | ISS-219, ISS-220                                     | Ships broken today: PDP soft-404, generic legal-page metadata |
| **P1**   | ISS-221, ISS-223, ISS-226, ISS-229, ISS-233          | The authoring capability — one cohort                         |
| **P2**   | ISS-222, ISS-224, ISS-225, ISS-227, ISS-228, ISS-231 | Rich results and discovery                                    |
| **P3**   | ISS-230, ISS-232, ISS-234                            | Consistency and polish                                        |

**Sequencing rule.** `ISS-233` (single product read) must precede conditional
copy; `ISS-221` (fields) ships in the same release as `ISS-229` (redirects).
Shipping SEO fields without redirects re-creates the silent link-loss in
`F-SEO19`; conditional copy without a single read re-creates `F-SEO20`.

## 13. Research references

- Shopify: SEO title/description fields, blank-means-inherit, 70/320 char
  limits, `/products` index has no native control
  ([Arvio analysis](https://arvio.a.xyz/blog/shopify-title-and-meta-description),
  [community thread on auto-generated pages](https://community.shopify.com/t/seo-title-and-desc-for-automated-pages/205085)).
- Yoast / Rank Math template variables and per-page override
  ([Yoast snippet variables](https://yoast.com/help/list-available-snippet-variables-yoast-seo/),
  [Rank Math variables](https://inevidimka.com/blog/rank-math-seo-titles/)).
- Google: [title links](https://developers.google.com/search/docs/appearance/title-link)
  (rewrite triggers, length/pixel behaviour),
  [merchant listing structured data](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing)
  (`StrikethroughPrice`, `validFrom`/`validThrough`/`priceValidUntil`, `brand`/`gtin`),
  [product snippet](https://developers.google.com/search/docs/appearance/structured-data/product-snippet).

---

## 14. Audit log

| Date       | Revision  | Verdict                                                                                                                                 |
| ---------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-11 | `50ea5f1` | 🟡 Yellow — F-SEO02 addressed; F-SEO01/03/04 partially; new H (soft-404) and no admin SEO surface                                       |
| 2026-12-11 | `50ea5f1` | **Register compiled** — 16 issues + EPIC-015 in [`SEO-ISSUE-REGISTER.md`](./SEO-ISSUE-REGISTER.md)                                      |
| 2026-12-11 | `50ea5f1` | **Extended** — added §4A platform research, §4B conditional-SEO evaluation, findings F-SEO14–20, features F-01–F-12, issues ISS-A–ISS-P |
