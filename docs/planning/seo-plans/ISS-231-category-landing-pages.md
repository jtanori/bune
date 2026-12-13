# ISS-231 — Category landing pages and sitemap entries

**Severity:** M · **Release:** R4 · **Epic:** EPIC-015
**Register row:** [`ISS-231`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO16`
**Plan status:** reviewed

---

## 1. Goal

Every active category with products is an indexable page with its own title,
canonical, `CollectionPage` markup and sitemap entry — instead of a query
parameter that canonicalises away.

## 2. Current state

`categories` (`schema.ts:228-246`) stores `name`, `slug`, `description`,
`parent_id`, `is_active`, `sort_order` — **and no route renders it as a page**.

- `find "src/app/[locale]" -type d -name "categor*"` → nothing.
- Category browsing is `/catalog?category=<slug>`; the catalog canonical is the
  bare `/en/catalog` (`catalog/page.tsx:34-47`, doc comment: _"filter query
  params are intentionally excluded so faceted URLs do not fragment
  indexability"_).
- `sitemap.ts` emits 11 static + products; **no category URLs**.
- Pagination exists: `src/lib/pagination.ts` (`MAX_PAGE`, `pageNumber`), and
  `catalog-pagination.tsx` renders it.
- The data loader `src/app/[locale]/catalog/catalog-data.ts:26` already returns
  `{ rows, categories, filters, totalCount, range, hasActiveFilters }` and
  filters by `category`.

## 3. Constraints

- **Do not fork the browse implementation.** `loadCatalogData` is the one
  loader; a second query module would drift from the catalog's filtering and
  pagination rules (`ADR-039` bounds).
- **`ISS-233`-style single read** for metadata + page (one category read).
- **`DESIGN-SYSTEM_SPEC` §4.10** — the category page reuses `CommerceScreen`
  catalog props rather than a new screen contract, unless a contract change is
  justified.
- **Pagination canonical rule:** page 1 self-canonicalises to the bare URL;
  page 2+ must **not** canonicalise to page 1 (that hides the deeper pages).
- **Empty categories must be honest** — not a 404 for an active category, and
  not indexed if it has no products.

## 4. Design

**Decision 1 — reuse `loadCatalogData` by injecting the category filter.**
The route calls the same loader with `{ category: slug, page }` merged over
query params. Rejected: a `loadCategoryData` module — it would re-implement
filters and pagination.

**Decision 2 — route shape.** `/[locale]/categories/[slug]`. Rejected:
`/catalog/c/[slug]` (nests under a filter page whose canonical strips the
segment) and `/[locale]/c/[slug]` (opaque, worse for users reading URLs).

**Decision 3 — canonical per page.**

```
page 1           → {siteUrl}/{locale}/categories/{slug}
page N > 1       → {siteUrl}/{locale}/categories/{slug}?page=N   (self)
filtered (?q, ?sort, ?attr_*) → canonical to the unfiltered category page 1
```

This mirrors the catalog's facet rule while preserving pagination identity —
the distinction the audit flagged (the catalog collapses both today).

**Decision 4 — markup.** `CollectionPage` containing an `ItemList` of products
plus a `BreadcrumbList` (Home → Category; parent chain if `parent_id` is set).
Intro copy comes from `categories.description` (already a public column).

**Decision 5 — sitemap inclusion rule.** Include a category iff `is_active` and
it has ≥1 non-archived product. An active-but-empty category **renders** (honest
empty state) but is **not** sitemapped — listing a zero-result page wastes crawl
budget and reads as thin content.

## 5. Steps

| #   | Step                                                                                                | Files                                 | Done when                                            |
| --- | --------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------- |
| 1   | `categories/[slug]/page.tsx` + `generateMetadata` using `loadCatalogData` with an injected category | new route                             | 200, own title, canonical, 3 hreflang                |
| 2   | Unknown / inactive slug → `notFound()` (with the `ISS-219` streaming rule respected)                | route                                 | 404                                                  |
| 3   | Pagination with the canonical rule from §4                                                          | route + existing `catalog-pagination` | Page 2 self-canonical                                |
| 4   | `CollectionPage` + `ItemList` + `BreadcrumbList` JSON-LD                                            | route                                 | Parses; positions sequential                         |
| 5   | Sitemap: categories with ≥1 product, `lastModified` from newest product                             | `src/app/sitemap.ts`                  | Category URLs appear; empty ones do not              |
| 6   | Parent chain in breadcrumb when `parent_id` set                                                     | route                                 | Home → Parent → Child                                |
| 7   | Internal links: catalog category cards and PDP breadcrumb point at the new route                    | catalog + PDP                         | No remaining `?category=` links from navigational UI |

## 6. Step evaluation against §1

- Step 1 alone makes it indexable; 2–3 are what keep it from _fragmenting_
  (filters canonicalising to themselves would recreate the problem in reverse).
- Step 5 is the only step that makes it discoverable — a page nobody links to
  and no sitemap lists is invisible.
- Step 7 matters more than it looks: leaving `?category=` links in navigation
  means two URLs serve the same category, and the old one canonicalises to
  `/catalog` — splitting signals.
- Step 6 is cheap and prevents a flat breadcrumb on a real hierarchy.

## 7. Edge cases

| Case                                      | Handling                                                                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Category slug unknown                     | 404                                                                                                                           |
| Category inactive (`is_active=false`)     | 404 (not indexed, not linked)                                                                                                 |
| Active category, zero products            | Renders honest empty state; **excluded** from sitemap                                                                         |
| Category has an archived-only product set | Treated as empty for sitemap purposes                                                                                         |
| `page` beyond the end                     | Clamped by `pageNumber`; honest "out of range" state (catalog already has one)                                                |
| Filtered URL (`?q=`, `?attr_x=`)          | Canonical to unfiltered page 1 (facet rule)                                                                                   |
| Deep pagination (`?page=40000`)           | Bounded by `MAX_PAGE`; not sitemapped beyond page 1                                                                           |
| Category renamed                          | **Not covered here** — needs a redirect like `ISS-229`. Filed as a follow-up note: extend the redirect capture to categories. |
| Duplicate name, different slug            | Allowed; distinct URLs                                                                                                        |

## 8. Test plan

| Level       | File                                            | Asserts                                                                                                                                                                                                              |
| ----------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | `tests/unit/sitemap-categories.test.ts` (new)   | Inclusion rule (active + ≥1 product); exclusion of empty. **Fixture requirement:** the seed must contain one active-populated, one active-empty and one inactive category, or the test asserts nothing (review F-06) |
| Unit        | `tests/unit/seo.test.ts` (extend)               | Category metadata shape; canonical per page                                                                                                                                                                          |
| Integration | `tests/integration/category-page.test.ts` (new) | Loader reuse; filters apply; out-of-range is honest                                                                                                                                                                  |
| E2E         | `tests/e2e/category-landing.spec.ts` (new)      | 200 + JSON-LD parses; page 2 self-canonical; inactive → 404                                                                                                                                                          |

## 9. Rollback

Route + sitemap entries only. Removing the route leaves `?category=` links
(which still work) and the sitemap line goes away.

## 10. Acceptance criteria

- `AC-01` `/{locale}/categories/{slug}` is 200 with its own title, description,
  canonical and 3 hreflang entries; unknown/inactive → 404.
- `AC-02` JSON-LD parses as `CollectionPage` with an `ItemList` and a
  `BreadcrumbList`.
- `AC-03` Page 1 canonical is the bare category URL; page 2 self-canonicalises;
  filtered URLs canonical to unfiltered page 1.
- `AC-04` Active categories with ≥1 non-archived product appear in `/sitemap.xml`
  with `lastModified` from the newest product.
- `AC-05` Active-but-empty categories render an honest empty state and are
  **absent** from the sitemap (decided, tested).
- `AC-06` Navigational UI (catalog cards, PDP breadcrumb) links to the new route;
  no remaining `?category=` link in navigation.
- `AC-07` The route respects the `ISS-219` streaming rule (no soft-404).

## 11. Review outcome

The adversarial pass changed three things:

1. **The first draft introduced a `loadCategoryData` module.** Reviewing
   `catalog-data.ts` showed it already does everything needed; a second loader
   would have forked filtering and pagination and drifted within a release.
   Step 1 now reuses the loader with an injected filter.
2. **Pagination canonical was missing.** The plan initially canonicalised every
   page to the category root — which is precisely the defect the audit called
   out for the catalog. AC-03 now distinguishes page 1 from page N.
3. **Category renames were silently out of scope.** `ISS-229` captures product
   slugs only. Rather than let a category rename break links quietly, the plan
   records the gap explicitly as a follow-up so it is a decision, not an
   oversight.
