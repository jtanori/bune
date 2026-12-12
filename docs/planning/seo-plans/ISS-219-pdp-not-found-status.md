# ISS-219 — PDP missing product returns HTTP 200 (soft-404)

**Severity:** H (highest in the SEO register) · **Release:** R1 · **Epic:** EPIC-015
**Register row:** [`ISS-219`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO05`, `F-SEO09`
**Plan status:** reviewed

---

## 1. Goal

`GET /{locale}/products/{unknown-slug}` responds **404**, and a valid product
still streams its skeleton with no TTFB regression.

## 2. Current state

Measured on a production build against real PostgreSQL 16.16, 2026-12-11:

```
GET /en/products/does-not-exist-zzz  ->  HTTP 200
<title>Commerce Starter</title>
<meta name="robots" content="noindex">
body: "Page not found"
GET /en/es-MX-missing                ->  HTTP 404      (control)
GET /es-MX/nonexistent               ->  HTTP 404      (control)
```

Cause: `src/app/[locale]/products/[slug]/loading.tsx` exists, so Next opens the
response stream when the route segment suspends. `ProductPage` calls
`notFound()` at `src/app/[locale]/products/[slug]/page.tsx:73`, _after_ the
first bytes have flushed, so the status line is already `200`. Next still
injects `noindex` for its not-found boundary, which hides the defect from
crawlers that honour `robots` but not from the status code.

`src/app/[locale]/products/[slug]/loading.tsx` is the only route-level
`loading.tsx` that sits above a `notFound()` call. `catalog/loading.tsx` and
the three `admin/my-*/loading.tsx` files have no guard in their page body.

## 3. Constraints

- **ADR-041 (nonce-based CSP)** — the page reads `x-nonce` from `headers()`;
  it is `force-dynamic`. The fix must not force it static.
- **ADR-039** — pagination bounds are unrelated; do not touch list logic.
- **`ISS-233`** will later restructure this same load. A cheap fix now must not
  conflict with the shared-read refactor; prefer a fix that survives it.
- No change to the rendered 404 body (it is localized and tested).

## 4. Design

Three options, evaluated:

| Option                                 | Mechanism                                                                                                       | Verdict                                                                                                                               |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Delete `loading.tsx`**            | No stream → `notFound()` runs before flush → 404                                                                | Works, but removes the skeleton entirely. Rejected: it trades a status bug for a visible UX regression on every PDP.                  |
| **B. Move the skeleton into the page** | Route stays non-streaming; `<Suspense>` wraps the slow subtree _inside_ the page so `notFound()` resolves first | **Chosen.** Preserves streaming where it matters, fixes the status, and is exactly the shape ISS-233 needs (load → decide → render).  |
| **C. Middleware status rewrite**       | Inspect the path and rewrite the status                                                                         | Rejected: the middleware cannot know whether a product exists without a DB call on the Edge, which `ADR-043` forbids for good reason. |

**Chosen shape for B:**

```tsx
// page.tsx — no route-level loading.tsx
export default async function ProductPage({ params }) {
  const data = await loadProductPageData(slug);   // awaited BEFORE any JSX
  if (!data) notFound();                          // status still 404-able
  return (
    <>
      <ProductHead ... />
      <Suspense fallback={<ProductSkeleton />}>
        <SlowSubtree data={data} />
      </Suspense>
    </>
  );
}
```

The skeleton moves from a route file to a component
(`src/components/pdp/pdp-skeleton.tsx`) so it is still rendered — just not as a
route boundary.

## 5. Steps

| #   | Step                                                                                                 | Files                                          | Done when                                                                |
| --- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------ |
| 1   | Extract the current skeleton markup into a component                                                 | `src/components/pdp/pdp-skeleton.tsx` (new)    | Renders standalone in isolation                                          |
| 2   | Rewrite the route: await the data load, then guard, then render `<Suspense>` around the slow subtree | `src/app/[locale]/products/[slug]/page.tsx`    | Route has no top-level `await` before the guard that flushes             |
| 3   | Delete the route-level boundary                                                                      | `src/app/[locale]/products/[slug]/loading.tsx` | `find "src/app/[locale]/products" -name loading.tsx` → empty             |
| 4   | Confirm the guard also covers archived products (`isArchived` filter is in the loader, not the page) | `product-data.ts`                              | Archived slug → 404                                                      |
| 5   | Measure TTFB before/after                                                                            | —                                              | `curl -w '%{time_starttransfer}'` recorded for 10 runs, median not worse |

## 6. Step evaluation against §1

- Steps 1–3 are the mechanism: without 2 and 3 the status stays 200.
- Step 4 closes a sibling hole the same guard owns — an archived product is a
  missing product, and `loadProductPageData` already filters `isArchived`, so
  this is confirmation, not new logic.
- Step 5 is the only thing standing between B and option A's regression: without
  a measurement, "we kept the skeleton" is a claim, not a fact.

## 7. Edge cases

| Case                                         | Handling                                                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Unknown slug                                 | 404 (the goal)                                                                                                        |
| Archived product slug                        | 404 — same guard, asserted separately                                                                                 |
| Product archived _between_ metadata and page | 404 on the page render; metadata returns `{}` (already does)                                                          |
| Slug that was renamed                        | 404 **today**; becomes a 308 once `ISS-229` lands. This plan does not create the redirect — it makes the miss honest. |
| Malformed slug (`..`, `%00`, 300 chars)      | Route param is a string lookup; no injection path, 404 like any unknown                                               |
| Valid product, slow DB                       | Skeleton still renders (inside `<Suspense>`), status still 200                                                        |
| DB down entirely                             | Existing error boundary; out of scope here — asserted by `ISS-230`                                                    |

## 8. Test plan

| Level  | File                                      | Asserts                                                                                                        |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| E2E    | `tests/e2e/seo-metadata.spec.ts` (extend) | AC-01 (unknown → 404), AC-02 (body is the localized boundary), AC-05 (valid → 200, one `#pdp-product-json-ld`) |
| E2E    | same                                      | AC-06: archived slug → 404                                                                                     |
| Manual | —                                         | AC-03 TTFB median before/after, recorded in the issue                                                          |

## 9. Rollback

Single commit, no schema change. Revert restores `loading.tsx` and the 200
behaviour; nothing else depends on the file's absence.

## 10. Acceptance criteria

- `AC-01` Unknown product slug → **404**, in both locales.
- `AC-02` The 404 body is the localized not-found boundary (no bare crash, no
  redirect loop).
- `AC-03` A valid PDP still shows a skeleton during the slow subtree and its
  TTFB median does not regress versus the recorded baseline.
- `AC-04` `find "src/app/[locale]/products" -name loading.tsx` → empty.
- `AC-05` A valid PDP is 200 with exactly one `#pdp-product-json-ld`.
- `AC-06` An archived product slug is 404 (not 200, not 500).
- `AC-07` `docs/specs/PAGES_SPEC.md` §6 records the rule: route-level streaming
  commits the status before guards run.

## 11. Review outcome

The adversarial pass changed two things:

1. **Option A was the obvious fix and is wrong.** "Delete `loading.tsx`" passes
   AC-01 and silently deletes a shipped UX affordance. The plan now makes the
   TTFB/skeleton measurement an acceptance criterion so option B cannot be
   judged by status code alone.
2. **The edge-case table initially stopped at "slug unknown".** Reviewed
   against the loader it became clear `loadProductPageData` owns the archive
   filter — meaning an archived product is an _unknown_ product and shares the
   guard. Without AC-06 that case would have shipped untested and a future
   `ISS-229` redirect would have pointed 308s at a soft-404.
