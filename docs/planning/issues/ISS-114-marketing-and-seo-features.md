# ISS-114: Implement System-Wide Marketing & SEO Features

- **Status**: Done (2026-12-04) — CI evidence: run [47254192103](https://github.com/jtanori/com/actions/runs/47254192103) (all six gates ✓; Gate 4 newsletter integration, Gate 6 SEO E2E), PR #42
- **Epic**: `EPIC-011`
- **Priority**: P1 (High)
- **Labels**: `marketing`, `seo`, `frontend`
- **GitHub**: #15
- **Depends on**: none (first actionable child of EPIC-011)
- **Blocks**: ISS-117 Phase 3 (newsletter viewer requires the `newsletter_subscribers` table)

## Problem
The application needs built-in, production-grade SEO and marketing hooks to drive organic
traffic and capture leads. Today there is no `sitemap.xml`, no `robots.txt`, no structured
data, no per-page OpenGraph metadata, and the footer newsletter form is a client-side stub
that discards submissions.

## Current-state audit (2026-12-03, main @ 495a061)

| Piece | State today |
|---|---|
| `src/app/sitemap.ts` / `robots.ts` | **Absent** |
| Per-page metadata | Only the base `export const metadata` in `src/app/[locale]/layout.tsx`; PDP and catalog pages export no `generateMetadata`, no OG/Twitter tags, no JSON-LD |
| Newsletter form | `src/components/sections/newsletter-section.tsx` is `"use client"` and fakes success (`setSubmitted(true)`); **no server action, no table, no validation** |
| Feature flag | `storeConfig.features.enableNewsletter` exists (`src/config/store.config.ts`, default `true`) — the form already respects it |
| i18n | `Home.newsletter{Title,Subtitle,Placeholder,Button,Success}` keys exist in en + es-MX; no error/duplicate states |
| Base URL helper | `siteUrl()` is a private function in `src/app/actions/commerce.ts:106` — must be extracted for reuse |
| Migrations | Next free number: `0005` |

## Scope & Value/Cost Analysis
1. **Technical SEO (Critical Value / Low Cost)** — Phase 1 below.
2. **Newsletter Lead Capture (High Value / Low Cost)** — Phase 2 below.
3. **Exclude for now (High Cost)**: promo codes / discount engine, abandoned-cart recovery
   emails (both deferred to v2).

## Implementation plan

### Phase 1 — Technical SEO
1. **Extract** `siteUrl()` into `src/modules/seo/site-url.ts` (single source; `commerce.ts`
   imports it — no behavior change).
2. **`src/app/sitemap.ts`** (Next.js MetadataRoute): enumerate non-archived products from the
   DB → one entry per PDP (`/{locale}/products/{slug}` for each routed locale per
   `src/i18n/routing.ts`), `lastModified` from `products.updated_at`, plus static routes
   (home, catalog). Emit `alternates.languages` for hreflang parity.
3. **`src/app/robots.ts`**: allow public routes; `Disallow: /admin, /api, /checkout, /login`;
   reference the sitemap URL; honor `NEXT_PUBLIC_APP_URL`.
4. **JSON-LD builders** — pure module `src/modules/seo/json-ld.ts` (no DB/Next imports →
   unit-testable): `productJsonLd({title, description, images, offers:[{priceInCents,
   currency, availability}], breadcrumb})`, `breadcrumbListJsonLd(items)`, `itemListJsonLd`
   for catalog. Availability derived from variant `availableStock`
   (`InStock`/`OutOfStock`); prices from `price_in_cents` only (sale price stays display-only
   per ISS-113 — do **not** emit `compare_at_price` as an Offer price).
5. **Wire into pages**: PDP `generateMetadata` (title/description/OG/Twitter/canonical +
   `<Script type="application/ld+json">` Product+Offer+BreadcrumbList); catalog
   `generateMetadata` (OG + ItemList JSON-LD optional). Locale-aware titles via existing i18n.

### Phase 2 — Newsletter backend
1. **Migration `0005`**: `newsletter_subscribers(id uuid pk, email varchar(255) not null,
   source varchar(100) not null default 'footer', created_at, updated_at)` + **unique index on
   `lower(email)`** (duplicate protection at the DB level, matching the `users.email` pattern).
2. **`subscribeNewsletterAction`** server action (`src/app/actions/contact.ts` or a new
   `newsletter.ts`): zod email validation → insert with `onConflictDoUpdate` (no-op on the
   unique index) → return `{ status: "subscribed" | "duplicate" }`; honeypot hidden field
   (`website`) that silently drops bot submissions; never log the email address.
3. **Wire `NewsletterSection`**: replace the fake `setSubmitted` with the server action;
   render error/duplicate states (new i18n keys, both locales); keep the feature-flag gate.

### Phase 3 — Verification & docs
E2E spec, i18n parity, Doc-Touch (below). No new dependencies.

## Expected behavior
- `GET /en/sitemap.xml` (and per-locale variants as routed) returns valid XML with PDP URLs
  and hreflang alternates; `GET /robots.txt` serves the policy above.
- PDP HTML contains a valid `application/ld+json` Product block with Offer prices equal to
  `price_in_cents`, plus OG/Twitter meta tags; rich-snippet validators parse it.
- Newsletter submit persists exactly one row per unique email (case-insensitive); duplicates
  report the duplicate state without a 500; honeypot submissions are dropped silently.

## Security considerations
- Email input: zod-validated, length-capped; parameterized inserts only (drizzle).
- No PII in logs (email never logged, per log-hygiene rule); honeypot for bot mitigation.
- Sitemap/robots expose only non-archived, public routes — never `/admin`, `/api`, order
  pages, or booking internals.
- Newsletter consent: success copy states what the subscriber receives; a one-click
  unsubscribe path is **out of scope for v1** but must be noted in the admin-facing docs
  (ISS-117 Phase 3 viewer lists subscribers; removal is manual SQL until then).

## Acceptance criteria (stable IDs)
- [x] **SEO-AC-01**: `sitemap.xml` is generated at runtime from DB state (non-archived
      products, both routed locales, `lastModified` set) and `robots.txt` serves the policy
      above; both honor `NEXT_PUBLIC_APP_URL`.
- [x] **SEO-AC-02**: PDP renders Product+Offer+BreadcrumbList JSON-LD that validates
      (rich-snippets test); Offer `price` equals `price_in_cents` (sale price never emitted
      as the offer price).
- [x] **SEO-AC-03**: PDP and catalog emit OG + Twitter card metadata and canonical URLs via
      `generateMetadata`, locale-aware.
- [x] **SEO-AC-04**: Newsletter submission persists to `newsletter_subscribers` with
      case-insensitive duplicate protection (DB unique index + upsert), duplicate-safe UX,
      and honeypot drop.
- [x] **SEO-AC-05**: The form respects `storeConfig.features.enableNewsletter` (hidden when
      false) and all new copy exists in en + es-MX (ISS-106 scanner green).
- [x] **SEO-AC-06**: `siteUrl()` is extracted to a shared module with `commerce.ts` refactored
      to import it (no duplicated base-URL logic).
- [x] **SEO-AC-07**: Unit + integration + E2E tests below are green; CI run recorded per
      EVIDENCE-STANDARD.

## Test requirements
- **Unit** (`tests/unit/seo.test.ts`): JSON-LD builders (offer price/availability mapping,
  breadcrumb ordering, catalog ItemList), sitemap URL construction (locale prefixes,
  hreflang), email normalization for dedupe.
- **Integration** (`tests/integration/newsletter.test.ts`): insert → duplicate same email
  (different case) → single row + duplicate status; invalid email rejected; honeypot filled →
  no row.
- **E2E** (`tests/e2e/seo-metadata.spec.ts`): fetch `/en/sitemap.xml` + `/robots.txt` (200,
  content-type/shape); PDP HTML contains `ld+json` Product block and `og:title`; newsletter
  submit shows success state (and DB row asserted in the same suite's cleanup if feasible).

## Verification
~~~bash
npm run typecheck && npm run lint
npm run test:unit && npm run test:integration
npx playwright test tests/e2e/seo-metadata.spec.ts
bash scripts/verify.sh   # all six gates; CI run is the recorded evidence
~~~
Prerequisites: none beyond the standard CI stack (Postgres 16 + MinIO + Mailpit).

## Required evidence (per EVIDENCE-STANDARD)
- CI run URL with all six gates ✓ (Gate 4 covers newsletter integration; Gate 6 the SEO spec).
- Captured `sitemap.xml`/`robots.txt` output snippet in the PR evidence comment.
- Rich-snippet validation screenshot or parsed-JSON assertion output for the PDP JSON-LD.

### Evidence (recorded 2026-12-04)
- **CI**: run [47254192103](https://github.com/jtanori/com/actions/runs/47254192103) on PR #42 —
  all steps `success`, including Gate 4 (newsletter integration, live Postgres/MinIO/Mailpit) and
  Gate 6 (Playwright, `tests/e2e/seo-metadata.spec.ts`). Local gates: typecheck ✓, lint ✓,
  unit 137/137 ✓ (18 new SEO unit tests), integration newsletter 5/5 + seeded-users 4/4 on local
  Postgres 16 ✓, production build ✓ (`/sitemap.xml` dynamic `ƒ`, `/robots.txt` static `○`).
- **robots.txt** (prod smoke, excerpt): `User-Agent: *` / `Allow: /` / locale-expanded
  `Disallow: /en/admin`, `/es-MX/admin`, `/admin`, … / `Sitemap: http://localhost:3000/sitemap.xml`.
- **sitemap.xml** (prod smoke, excerpt): `/en` + `/es-MX` + `/en|es-MX/catalog` + per-product
  entries for both locales with `xhtml:link hreflang` alternates and `<lastmod>` on product URLs.
- **PDP JSON-LD** (parsed-JSON assertion, prod smoke): `@context: https://schema.org`,
  `@graph` = Product (`Minimalist Wool Hoodie`, sku `HOODIE-BLK-M`, Offer `price: 120`,
  `priceCurrency: USD`, `availability: .../InStock` — derived from `price_in_cents` only; sale
  price never emitted) + BreadcrumbList (positions 1,2,3). Catalog emits ItemList (33 entries,
  absolute locale-prefixed URLs). OG/canonical verified: `og:locale` `en_US`/`es_MX`, canonical +
  `hreflang` alternates incl. `x-default`. Full snippets in the PR #42 body.

## Doc-Touch (ADR-030, same commit)
- `docs/specs/PAGES_SPEC.md` — SEO section (metadata contract, JSON-LD placement).
- `docs/domains/catalog-inventory.md` — newsletter table cross-reference (or new
  `docs/domains/marketing.md` if the table doc grows beyond a paragraph).
- `README.md` — features/verification sections.
- `docs/architecture/DOMAIN-MAP.md` — new `modules/seo` entry.

## Completion checklist
- [x] Phase 1 merged with SEO-AC-01/02/03/06 evidenced.
- [x] Phase 2 merged with SEO-AC-04/05 evidenced.
- [x] Phase 3 E2E + docs green; `scripts/verify.sh` captured on a CI run.
- [x] Spec flipped to Done with the CI run URL (run 47254192103); GitHub #15 body synced.
- [ ] GitHub #15 **closed** — deferred to the maintainer (standing order: agent does not close issues).
