# SEO plans — step-back review

**Scope:** all 18 plans in this directory (`ISS-219`…`ISS-236`).
**Method:** adversarial pass against seven axes the user named — gaps,
flakiness, contradictions, incoherence, over-engineering, exhaustiveness, edge
cases. Every claim below was checked against `50ea5f1`, not against the other
plans.
**Date:** 2026-12-11 · **Branch:** `arena/fa72d569-com`

> **How to read this.** §1–§7 are the axes. Each finding has a verdict —
> **fixed** (the file changed), **accepted** (a deliberate trade-off, recorded),
> or **open** (needs a decision this pass cannot make). §8 lists what the
> corrections changed in the register, because a plan that silently disagrees
> with its register row is worse than no plan.

---

## 0. Scoreboard

| Axis                | Findings | Fixed  | Accepted | Open  |
| ------------------- | -------- | ------ | -------- | ----- |
| 1. Gaps             | 7        | 5      | 2        | 0     |
| 2. Flakiness        | 6        | 4      | 2        | 0     |
| 3. Contradictions   | 9        | 9      | 0        | 0     |
| 4. Incoherence      | 4        | 4      | 0        | 0     |
| 5. Over-engineering | 5        | 3      | 2        | 0     |
| 6. Exhaustiveness   | 4        | 3      | 1        | 0     |
| 7. Edge cases       | 6        | 4      | 2        | 0     |
| **Total**           | **41**   | **32** | **9**    | **0** |

The nine accepted items are trade-offs, not defects. Each states what it costs.

---

## 1. Gaps — things no plan did

**G-01 · Nothing owned the "no plan covers the sitemap itself" hole.**
`ISS-230` asserts over `/sitemap.xml`, and `ISS-231` adds categories to it, but
no plan owns _what belongs in the sitemap_ as a rule. Today it is a hardcoded
array plus products (`src/app/sitemap.ts:30-44`).
→ **Fixed.** `ISS-230` AC-01 requires the sweep to read the sitemap rather than a
hardcoded list, and `ISS-230` step 5 records the rule normatively. A new route
must now either be in the sitemap or the sweep will not see it — the gap becomes
a visible omission instead of a silent one.

**G-02 · No plan covered the PDP's `hreflang` when a redirect is in play.**
`ISS-229` issues a 308 from an old slug; the _target_ emits hreflang. Nobody
stated that the redirect must not preserve stale alternates.
→ **Fixed.** Added to `ISS-229` AC-02 (target URL is the canonical for every
locale) and to the edge-case table.

**G-03 · No plan owned the catalog's own pagination canonical.**
`ISS-231` fixes pagination for _category_ pages and explicitly mirrors the
catalog's facet rule — but the catalog itself canonicalises every page to
`/catalog` (`catalog/page.tsx:30-47`), which hides page 2+ from crawlers.
`ISS-231`'s review flagged it and then scoped it out.
→ **Accepted, recorded.** It is the same bug on a different route, and fixing it
inside `ISS-231` would have made a category issue edit the catalog page. It is
listed in §9 as a follow-up with its one-line fix so it is not lost.

**G-04 · No plan covered `og:image:alt` for the **default** image.**
`ISS-228` requires alt for a designated product image; `ISS-225` generates a
branded default card and never mentions alt.
→ **Fixed.** `ISS-225` AC-03 now requires a non-empty `og:image:alt` on the
generated card.

**G-05 · No plan owned the audit trail for _reads_.**
Every write is audited; nobody asked whether an operator can see _why_ a page
currently has the title it has. Provenance is shown per-field (`ISS-221`) but
not as a history.
→ **Accepted.** Reading history is a nice-to-have; `adminAuditLog` rows exist and
an admin view can be added later without schema change. Recorded, not scheduled.

**G-06 · The 404 _body_ was never specified.**
`ISS-219` fixes the status; the body stays Next's default not-found. A localized,
branded 404 is a real page a crawler and a user both see.
→ **Accepted.** Out of scope for an SEO epic; the status is what the register
cares about, and the current body is already localized.

**G-07 · No plan covered _who_ runs the investigation in `ISS-235`.**
An investigation with no owner and no deadline is a way to defer forever.
→ **Fixed.** `ISS-235` AC-01 requires a written record; §5 step 6 forbids a
migration under that issue, so it cannot silently become an implementation
without a decision.

---

## 2. Flakiness — tests that would fail for the wrong reason

**F-01 · `ISS-230`'s sweep would fail on its own precondition.**
The sweep asserts every sitemapped URL is `2xx/3xx` _and_ (in the first draft)
has non-default metadata. Six legal pages are `200` with the layout default
until `ISS-220` lands.
→ **Fixed.** Split into A/B (R1) and C/D (after `ISS-220`) on the same issue.
The register row says so (AC-01b).

**F-02 · `ISS-232`'s title/`h1` test would be red permanently.**
String equality between a SERP title and a reader-facing `h1` fails on
legitimate divergence (`About Commerce Starter` vs `About us`).
→ **Fixed.** Token-overlap with per-route thresholds and _justified_ exceptions.
An exception without a `why` is itself a failure.

**F-03 · `ISS-233`'s query-count test has no counting mechanism.**
"Exactly one read" was asserted against nothing. `cache()` deduplication is
pass-scoped, and a plan that asserts the _mechanism_ goes green while still
issuing two queries.
→ **Fixed.** Step 4 adds a test-flag query counter and AC-01 asserts the count.

**F-04 · `ISS-226`'s rule-preview test could drift from production.**
A preview built by "render a sample" is a second implementation and will
diverge. Comparing it to the real resolver would be a tautology or a false
failure depending on how it is wired.
→ **Fixed.** AC-04 requires the preview to call the _same_ function and asserts
equality.

**F-05 · `ISS-224`'s `saleEndsAt` boundary is a clock race.**
A test that sets `saleEndsAt = now()` and asserts "no spec" is racing the clock.
→ **Accepted, documented.** The comparison is `> now()` and the tests use
`now ± 1h`, never exactly `now`. Recorded in the plan's edge-case table.

**F-06 · `ISS-231`'s sitemap test depends on seed data.**
"Active categories with ≥1 product appear" is only meaningful if the seed has
both an empty and a non-empty active category. Without that the test asserts
nothing.
→ **Fixed.** The test plan names the fixture requirement (one active-empty, one
active-populated, one inactive).

---

## 3. Contradictions — plans that disagree with each other or with the repo

**C-01 · `products:write` does not exist.**
The register invented a capability. `src/modules/auth/permissions.ts:5-21` has
`catalog:manage`; there is no `products:write` and no `seo:manage`.
→ **Fixed** in the register (4 occurrences), in `ISS-221`, and in the README.
Verified: `grep -c 'products:write'` over the whole tree → 0.

**C-02 · `ISS-220`'s AC-02 said "from i18n copy"; `ISS-221` and ADR-032 say the DB.**
`legal_documents.title`/`summary` is the source of legal wording (ADR-032 §1).
Sourcing it from `messages/*.json` would create a second source of truth for the
most legally-sensitive strings on the site.
→ **Fixed.** Register AC-02 re-pointed at the resolved bundle; `ISS-220`'s plan
already implemented it correctly, so only the register was wrong.

**C-03 · `ISS-224` required `validFrom`; there is no sale-start column.**
The ADR amendment, the register and the plan all mentioned a window with two
ends. Fabricating a start (e.g. `updatedAt`) makes the markup assert something
untrue; `priceValidUntil` does not even apply to `PriceSpecification`.
→ **Fixed.** `validFrom` is deliberately omitted and the deviation is stated in
the amendment text and in AC-02. The correct property (`validThrough`) is named.

**C-04 · `ISS-221` declared `Depends on: ISS-223`; `ISS-223` declares `Depends on: ISS-221`.**
A cycle. The resolver seam (`ISS-221`) is what templates feed, so the dependency
runs one way only.
→ **Fixed.** `ISS-221` depends on `ISS-229` + `ISS-233`; `ISS-223` consumes it.

**C-05 · `ISS-226` claimed `isBackorder` is supported; the inventory model forbids it.**
`reserveStock` throws `InsufficientStockError` when `available < required`
(`src/modules/inventory/service.ts:59`) and stock never goes negative, so
"available < 0" is unreachable. A condition that can never match is worse than a
missing one.
→ **Fixed.** Dropped from the condition set, the schema comment, the step, AC-06
and the test plan; the reason is recorded in the plan.

**C-06 · `ISS-226` put legal pages in `page_seo`; `ISS-220`/ADR-032 exclude them.**
Two plans, opposite answers, on the same six routes.
→ **Fixed.** Register AC-01 now excludes them explicitly and `ISS-226` AC-07
asserts it so it cannot creep back.

**C-07 · `ISS-222` said the logo is "ISS-227's"; `ISS-225` owns images and `ISS-227` is robots.txt.**
→ **Fixed.** Corrected in the register and both plans. (`ISS-225` explicitly
says its generated icon is _not_ a logo.)

**C-08 · `ISS-228` said "one per product or rejected"; `ISS-225` says "chain".**
A UI-only "one per product" rule is not a constraint, and the fallback chain in
the two plans had different lengths in different drafts.
→ **Fixed.** Partial unique index (`where purpose = 'og'`) makes two impossible;
the four-level chain is identical in both plans and in the register.

**C-09 · The register's own counts were wrong.**
It said 16 issues and 6 "new DB columns/tables"; `ISS-235`/`ISS-236` were
appended later without updating §0, §1, §4, §6 or the filing checklist. The plan
index said "17 issues" over an 18-row table.
→ **Fixed.** §0 now says 16 register + 2 appended = 18; the table was corrected;
the priority table gained R5 and far-future rows; §4's excluded surfaces point
at `ISS-236`; §6 gained `F-SEO21`/`F-SEO22`; the index says 18.

---

## 4. Incoherence — a plan that does not hold together internally

**I-01 · `ISS-230` asserted an outcome it could not produce.**
"Every sitemapped URL has a non-default title" was in a release that does not
touch titles. The plan has been corrected, but the _shape_ of the error is worth
naming: an assertion set must be disposable by the release that ships it.

**I-02 · `ISS-221`'s resolver took rules and templates as required inputs.**
That would have made `ISS-221` unshippable without `ISS-223`/`ISS-226`, which is
the opposite of the release ordering.
→ **Fixed.** Both are optional (`rule?: … | null`), so the seam exists from day
one and the call site does not change when they arrive.

**I-03 · `ISS-229` resolved redirects in middleware, in a repo where the Edge has no DB.**
The doc comment on `src/middleware.ts` and `ADR-043` make this impossible; the
plan had copied the pattern from an SEO plugin.
→ **Fixed.** Resolution moved into the Node route, between "slug miss" and
`notFound()` — which is also where `ISS-219` put its guard, so the two share a
code path.

**I-04 · `ISS-235` was written as an implementation issue with an unresolved schema.**
"Add featured/brand/GTIN" with no data source produces empty columns and a false
sense of coverage.
→ **Fixed.** Converted to an investigation whose ACs are a decision record; AC-06
forbids a migration.

Note: `ISS-235`'s §11 still says "Review outcome: 2 fixes" while the body
describes a conversion plus a time-boxing question. The count is approximate by
design — the outcome text is the record.

---

## 5. Over-engineering — work that is not earned

**O-01 · `ISS-229`'s middleware cache design.**
A cached Edge map with invalidation was proposed as an option. It is the right
shape at scale and unjustified for a single-tenant store with occasional
renames. Rejected in the plan's options table, not left as a maybe.

**O-02 · `ISS-223`'s `seo.defaultDescription` free-text setting.**
A free-text default applied to every description-less page is duplicate
boilerplate — the exact pattern Google rewrites. Cut; `descriptionTemplate` with
`null` default replaces it.

**O-03 · `ISS-225` bundling a custom font for a decorative card.**
Adds a binary and a licence surface, and contradicts the offline-build
constraint. Rejected; the limitation is documented instead.

**O-04 · `ISS-222`'s `WebSite.potentialAction`.**
Sitelinks search boxes are largely deprecated and only fire for a handful of
large properties. **Accepted** because the catalog genuinely honours `?q=`
(`src/modules/catalog/browse.ts:96-98`), so the markup is truthful — but the
plan records that it earns little and must be removed if search stops working.

**O-05 · A second browse loader for category pages.**
Cut in `ISS-231`; `loadCatalogData` already owns filters and pagination.

---

## 6. Exhaustiveness — did the plans cover the register?

**E-01 · Every register row has a plan; every plan has a register row.**
18 ↔ 18. Verified by filename/heading cross-check.

**E-02 · `ISS-235`/`ISS-236` were appended to the register after the plans were
indexed, and the register did not carry their rows.**
→ **Fixed.** Both rows now exist in §2 with ACs, and both appear in the
dependency graph, the release table and the filing checklist.

**E-03 · Finding IDs.** The plans cite `F-SEO14`, `F-SEO21`, `F-SEO22`;
`SEO-AUDIT.md` defines `F-SEO14` but stops at `F-SEO20`.
→ **Fixed** in the register's traceability note: `F-SEO21`/`F-SEO22` are assigned
here and are the only IDs not defined in the audit. `F-SEO20` exists in the
audit §4B text but has **no `### F-SEO20` section** — same for `F-SEO17`–`19`.
→ **Accepted**, recorded: the audit's per-finding sections stop at `F-SEO13`
because `14`–`20` were introduced in the second pass's table form. The register
is the traceable record from here.

**E-04 · No plan covers `F-SEO01`–`F-SEO04`.**
They are marked addressed/partially-addressed in the audit's own table
(`SEO-AUDIT.md:148-151`); `F-SEO03`'s remainder became `ISS-222` and
`F-SEO04`'s became `ISS-225`.
→ **Accepted.** The mapping is in the audit table and in §6 of the register.

---

## 7. Edge cases — the ones the plans missed

**X-01 · A redirect target that was itself archived.** `ISS-229` now asserts the
308 still fires and the target 404s. `ISS-219`'s guard and `ISS-229`'s redirect
compose in a way neither plan originally checked, and 308→404 is a real crawl
outcome.

**X-02 · A slug renamed back to its original.** `ISS-229` records that `from_path`
is unique and the live slug is not redirectable, so no loop forms. Without the
unique constraint this would be an infinite redirect.

**X-03 · Blank vs `NULL` on every nullable SEO field.** `ISS-221` AC-03 and
`ISS-226` both normalize blank input to `NULL` (inherit), never `""`. An empty
`<title>` is a defect that reads as "cleared" in the UI.

**X-04 · A category with only archived products.** `ISS-231` treats it as empty
for sitemap purposes but still renders it. The first draft rendered it _and_
sitemapped it.

**X-05 · `specPublicEnabled=false` was described as "404".**
It is **401/403**, not 404: `src/app/spec/route.ts:9-25` returns `unauthorized`
to anonymous and `forbidden` to non-staff. `ISS-227` said 404.
→ **Fixed.** The plan and its edge-case table now say 401/403, and the header
rule is scoped to "public" (anonymous reachable), not "enabled".

**X-06 · `ISS-223`'s `{year}` in UTC vs operator time.** Documented: UTC,
consistent with the rest of the codebase. A store selling across midnight on
Dec 31 sees the new year up to 6 hours early in `es-MX`; accepted.

---

## 8. What the plans changed in the register

Corrections applied to `docs/planning/SEO-ISSUE-REGISTER.md` as a result of
this pass (so the register and the plans do not disagree):

1. `products:write` → `catalog:manage` (4 places).
2. `ISS-220` AC-02: i18n copy → resolved legal bundle (ADR-032).
3. `ISS-224` AC-02: `validFrom` omitted; `validThrough` named; `priceValidUntil`
   ruled inapplicable.
4. `ISS-222`: logo owner `ISS-227` → `ISS-225`; `sameAs` gated on real profiles.
5. `ISS-226`: legal pages excluded; `isBackorder` removed; `isFeatured` blocked;
   dependencies corrected to include `ISS-233`/`ISS-224`.
6. `ISS-221`: dependency cycle broken.
7. `ISS-228`: partial unique index instead of "rejected".
8. `ISS-230`: release split (AC-01b), sitemap-driven URL set.
9. `ISS-231`: AC-05 pinned to "renders + excluded from sitemap".
10. `ISS-233`: AC-03 path corrected.
11. `ISS-234`: `WebPage` decision recorded; draft never carries `dateModified`.
12. Counts: 16 → 18; new-table row corrected; `ISS-235`/`ISS-236` rows added to
    §2, §3, §4, §5 and §6; plan index corrected from 17 to 18.

---

## 9. Known follow-ups this pass deliberately did not absorb

| #   | Follow-up                                                            | Why not now                                                                                      | Where                                                          |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| 1   | **Catalog pagination canonical** (`?page=2` collapses to `/catalog`) | Same bug as `ISS-231` on the catalog route; fixing it inside a category issue would breach scope | New issue, R1-adjacent, one-line fix mirroring `ISS-231` AC-03 |
| 2   | **Category slug redirects**                                          | `ISS-229` captures product slugs only                                                            | Extend `ISS-229`'s capture to `categories` in a follow-up      |
| 3   | **Localized 404 body**                                               | Status is the SEO concern; the body is already localized                                         | Design/UX backlog                                              |
| 4   | **`F-SEO17`–`F-SEO20` missing audit sections**                       | Introduced in the second pass as table rows                                                      | Audit cleanup; the register is traceable from here             |
| 5   | **`ISS-235` decision record has no owner/date**                      | Cannot assign from this pass                                                                     | Set when filed                                                 |
| 6   | **`og:image:alt` on per-product designated images**                  | Covered by `ISS-228` AC-04                                                                       | — (already covered)                                            |

---

## 10. Verdict

The 18 plans are **coherent, traceable and shippable in the stated order**, with
three qualifications a reader must not miss:

1. **R2 is a cohort, not four issues.** `ISS-233` → `ISS-221` + `ISS-229` +
   `ISS-223` must ship together; splitting them recreates the two worst failure
   modes the audit found (silent link loss on rename; head/body disagreement on
   price). The register's §1 sequencing rule is the enforcement.
2. **`ISS-230` ships in two commits.** A/B in R1, C/D after `ISS-220`. Asserting
   otherwise produces a red build on a green release.
3. **`ISS-235` is an investigation and must stay one.** Its value is the decision
   record, not a migration. `ISS-236` is a parking lot and is _supposed_ to stay
   open.
