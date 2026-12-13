# ISS-233 — One product read per PDP (precondition for conditional SEO)

**Severity:** M · **Release:** R2 (precondition for R3) · **Epic:** EPIC-015
**Register row:** [`ISS-233`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO20`
**Plan status:** reviewed

---

## 1. Goal

A single PDP request issues exactly one product read, and `generateMetadata` and
the page body consume the same resolved object.

## 2. Current state

Two independent reads per request, both on a `force-dynamic` route:

```
src/app/[locale]/products/[slug]/page.tsx:43-68   generateMetadata → own
                                                  select products + productImages
src/app/[locale]/products/[slug]/page.tsx:73      ProductPage → loadProductPageData(slug)
```

`loadProductPageData` (`src/app/[locale]/products/[slug]/product-data.ts`)
already performs the relational read (product + variants + inventory + images +
options) in one statement. The metadata path does a _second_, narrower query
for `title`/`description`/images.

Consequence today: ~2× round-trips per PDP (TTFB), and a head/body that can
disagree if price or stock changes between them. Harmless while metadata is
static text; **material** the moment `ISS-226` derives "on sale" / "% off" copy
from price.

## 3. Constraints

- **`ADR-003`** — reads belong to the module; the page must not inline SQL.
- **`ADR-041`** — the route reads `x-nonce` from `headers()`, so it stays
  dynamic. This plan must not attempt to make it static (`ISS-162` owns
  caching).
- **`ISS-219`** changes the same function's control flow (await → guard →
  render). Land `ISS-219` first; this plan builds on its shape.
- Request-scoped only. Cross-request caching is explicitly out of scope.

## 4. Design

**Option A — React `cache()`.** Wrap `loadProductPageData` in `cache()` so the
two callers in one request share one promise.

```ts
export const loadProductPageData = cache(async (slug: string) => { … });
```

**Option B — pass data down.** Fetch once in the route and pass to both the
metadata builder and the page. **Impossible:** `generateMetadata` receives only
`params`/`searchParams` — it cannot receive props from the page.

**Option C — a request-scoped container** (`AsyncLocalStorage`). **Rejected:**
unnecessary machinery; `cache()` is the platform primitive for exactly this.

**Chosen: A.** One line at the module boundary, no call-site change, and it
composes with `ISS-219`'s awaited load.

**Metadata must then derive from the same object**, which means the narrow
query at `page.tsx:43-68` is **deleted**, not kept. That deletion is the actual
work; `cache()` is the mechanism.

**One subtlety:** `cache()` deduplicates only within a single render pass. If
`generateMetadata` and the page render in separate passes, the cache misses and
the double read returns. Verified behaviour is pass-scoped; the plan therefore
asserts the query count rather than trusting the primitive (see §8).

## 5. Steps

| #   | Step                                                                                                    | Files                      | Done when                                       |
| --- | ------------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------- |
| 1   | Wrap the loader in `cache()`                                                                            | `product-data.ts`          | Two callers in one pass resolve one promise     |
| 2   | Delete the narrow query in `generateMetadata`; build metadata from the shared object's product + images | `products/[slug]/page.tsx` | No `db.select` remains in the file              |
| 3   | Keep the not-found short-circuit ahead of the image work (`ISS-219` shape)                              | same                       | Unknown slug → no image query                   |
| 4   | Add a query counter for the test (instrument the db client under a test flag, or assert via a spy)      | `tests/integration` helper | Count is observable without production overhead |
| 5   | Record TTFB before/after (10-run median)                                                                | —                          | Recorded in the issue                           |

## 6. Step evaluation against §1

- Steps 1–2 together are the goal; either alone leaves two reads.
- Step 3 protects the 404 path from becoming _more_ expensive after removing the
  narrow query — without it, the shared load runs before the guard on a miss.
- Step 4 is what makes AC-01 a fact. `cache()` deduplicating is documented, but
  the _pass boundary_ is an implementation detail; a counter test is the only
  honest assertion.
- Step 5 exists because "one read is faster" is a claim; the metadata query also
  fetched images, so the net effect is measured, not assumed.

## 7. Edge cases

| Case                                                   | Handling                                                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `generateMetadata` and page in different render passes | Query count stays 2 → test fails → forces the explicit shared-read shape rather than silent acceptance |
| Unknown slug                                           | Load returns null once; page 404s; no second lookup                                                    |
| Product with 0 images                                  | Shared object carries `images: []`; metadata omits `og:image` rather than `undefined`                  |
| Concurrent requests                                    | `cache()` is request-scoped; no cross-request bleed                                                    |
| Product changes mid-request                            | Now impossible within one request — the head and body share one row (this is the reliability win)      |
| Preview/draft rendering (if ever added)                | Out of scope; `cache()` key is the slug only — revisit then                                            |

## 8. Test plan

| Level       | File                                              | Asserts                                                                            |
| ----------- | ------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Integration | `tests/integration/pdp-single-read.test.ts` (new) | Exactly 1 product query per PDP render; 0 on the not-found path beyond the initial |
| E2E         | `tests/e2e/seo-metadata.spec.ts`                  | PDP output unchanged (title, canonical, JSON-LD, one `#pdp-product-json-ld`)       |
| Manual      | —                                                 | TTFB median before/after recorded                                                  |

## 9. Rollback

Delete the `cache()` wrapper and restore the narrow query. No schema, no data.

## 10. Acceptance criteria

- `AC-01` One PDP request issues **exactly one** product read (asserted, not
  assumed).
- `AC-02` `generateMetadata` contains no `db` import.
- `AC-03` The not-found path performs no image lookup.
- `AC-04` Rendered output for an unchanged product is identical except for
  request-scoped values (nonce, request id) — golden-diff asserted.
- `AC-05` TTFB median does not regress; the measurement is recorded.

## 11. Review outcome

The adversarial pass changed one thing, and it is the reason this plan exists as
a separate issue rather than a refactor note:

1. **"Wrap it in `cache()`" was the entire first draft.** Reviewing against how
   the framework actually deduplicates showed that `cache()` is pass-scoped and
   the win is not guaranteed — so AC-01 asks for a **query count**, not for the
   presence of `cache()`. A plan that asserted the mechanism instead of the
   outcome would go green while still issuing two queries.
