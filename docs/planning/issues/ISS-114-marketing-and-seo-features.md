# ISS-114: Implement System-Wide Marketing & SEO Features

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P1 (High)
- **Labels**: `marketing`, `seo`, `frontend`

## Problem
The application needs built-in, production-grade SEO and marketing hooks to drive organic traffic and capture leads.

## Scope & Value/Cost Analysis
1. **Technical SEO (Critical Value / Low Cost)**:
   - Implement `src/app/sitemap.ts` and `src/app/robots.ts` for search engine indexing.
   - Implement JSON-LD Structured Data (`Product`, `Offer`, `BreadcrumbList`) in product and catalog pages.
   - Add OpenGraph (OG) and Twitter Card metadata generation dynamically via Next.js `generateMetadata`.
2. **Newsletter Lead Capture (High Value / Low Cost)**:
   - Create `newsletter_subscribers` table in the database.
   - Wire the Footer newsletter form to a Server Action that securely inserts the email.
3. **Exclude for now (High Cost)**:
   - Promo codes / Discount engine (Deferred to v2).
   - Abandoned cart recovery emails (Deferred to v2).

## Acceptance Criteria
- [ ] `sitemap.xml` and `robots.txt` correctly generated at runtime based on `store.config.ts`.
- [ ] Rich snippets preview correctly (Product JSON-LD) for PDP and Catalog pages.
- [ ] Newsletter signup form successfully saves to the database with duplicate email protection.

## Verification
~~~bash
npm run typecheck
npx playwright test tests/e2e/seo-metadata.spec.ts
~~~
