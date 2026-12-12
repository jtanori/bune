# ISS-235 — Catalog/product model expansion: featured, brand, GTIN/MPN, category

**Severity:** M (scope deliberately unresolved) · **Release:** R5 · **Epic:** EPIC-015
**Register row:** [`ISS-235`](../SEO-ISSUE-REGISTER.md) · **Audit:** research §4B (merchant listing requirements), `F-SEO21`
**Plan status:** reviewed — **design not settled; this plan is an investigation**

---

## 1. Goal

Decide, from evidence, which product attributes the catalog must store in order
for SEO and merchandising to work — then implement only those.

**This is an investigation issue.** The plan below fixes the _method_ and the
_known gaps_; it deliberately does not fix the schema, because the inputs are
not yet known. Marking a schema now would produce columns nobody can fill.

## 2. Current state

`products` (`schema.ts:248-276`): `title`, `slug`, `description`, `productType`
(`physical` default), `status`, `isArchived`, `metadata` (internal jsonb),
`attributes` (public specs, free-form), `createdAt`. `product_variants`:
`sku`, `priceInCents`, `compareAtPriceInCents`, `stock`, `isDefault`.

**Verified absences:**

- `grep -c 'isFeatured\|is_featured' src/infrastructure/db/schema.ts` → **0**.
  "Featured" today is a _sort mode_ — newest-first (`browse-filters.ts:77-84`).
  It is not a stored, curated property.
- No `brand` column and no `brands` table. `attributes` may carry a brand as
  free text, unqueryable by the server.
- No `gtin`/`barcode`/`mpn`. `sku` exists but is internal, not a manufacturer
  part number.
- `categories` exists (`name`, `slug`, `parent_id`, `is_active`) — **product →
  category is one optional FK** (`products.categoryId`) with no "primary
  category" concept when a product is in several.
- No `condition` (new/used) column.

**Why it matters:** Google's merchant listing requires `brand` + `gtin`/`mpn` +
`category` for the enhanced result; without them a product can still get a
basic snippet but never the richer one. "Featured" is required by
`ISS-226`'s conditional rules and by merchandising generally.

## 3. Constraints

- **Investigation first, schema second.** This plan's deliverable for R5 is a
  written decision record, not a migration.
- **Do not break `ISS-224`/`ISS-226`.** Both reference `compareAtPriceInCents`
  and stock, which exist; neither depends on new columns.
- **`attributes` is free-form JSON** and must not become the de facto schema —
  that is the current failure mode.
- **`catalog:manage`** owns editing; imports (`import/parser.ts`) are the second
  writer and must accept every new column.
- **No merchant-center feed in scope.** `ISS-236` owns feeds; this issue only
  makes the _data_ present so a feed is possible later.

## 4. Design — the investigation

**Question 1 — `isFeatured`: column or curated relation?**
Options: (a) `boolean` on `products`; (b) `featured_products(position, product_id,
starts_at, ends_at)` — a curated list with ordering and a time window.
Evidence to gather: how many products a homepage "featured" rail shows; whether
the operator wants ordering; whether features are seasonal (time-boxed). If any
answer is "yes" beyond a boolean, (b) wins.

**Question 2 — `brand`: column, table, or neither?**
Options: (a) `products.brand text`; (b) `brands(id, name, slug)` + FK.
Evidence: does a store page per brand get wanted (`/brands/{slug}` — a real SEO
surface) or is brand only markup decoration? Table if the former.

**Question 3 — `gtin`/`mpn`: where do the values come from?**
Options: (a) manual entry; (b) import only; (c) derived. Evidence: does the
operator's supplier feed carry them? If no realistic source, adding the column
adds a permanently empty field — worse than absent.

**Question 4 — primary category.**
If a product may be in several categories, `categoryId` cannot express "primary"
for the breadcrumb and the `Product.category` markup. Options: (a) keep one FK
(products are in one category); (b) `product_categories` + `isPrimary`.
Evidence: does the current UI allow multiple? (It does not — verify.)

**Question 5 — `condition`.**
Google's merchant listing accepts `condition` (`NewCondition` etc.).
Evidence: does the catalog ever sell non-new? If never, omit.

**Deliverable of the investigation:** an ADR-shaped record (or a section in
`docs/planning/SEO-AUDIT.md` §13) answering Q1–Q5 with the evidence, followed by
a scoped implementation issue per accepted column.

## 5. Steps

| #   | Step                                                                                            | Files                                                            | Done when                  |
| --- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------- |
| 1   | Measure: how many products have a usable brand in `attributes` today (SQL over seeds/real data) | —                                                                | A number, recorded         |
| 2   | Check whether the supplier/import path can carry `brand`/`gtin`/`mpn`                           | `import/parser.ts`, sample CSV                                   | Answered with a sample row |
| 3   | Check whether the admin UI permits multiple categories per product                              | admin product form                                               | Answered                   |
| 4   | Write the Q1–Q5 decision record                                                                 | `SEO-AUDIT.md` §13 or a new `docs/planning/SEO-CATALOG-MODEL.md` | Five answers with evidence |
| 5   | Split accepted decisions into implementation issues (one per column-group)                      | register                                                         | New rows with ACs          |
| 6   | **Do not implement** until step 5 exists                                                        | —                                                                | No migration in R5         |

## 6. Step evaluation

- Steps 1–3 are evidence, not opinion. The failure mode this plan avoids is
  "add `brand`, `gtin`, `mpn`, `isFeatured` because Google mentions them" —
  producing five empty columns and a false sense of coverage.
- Step 4 is the actual deliverable; step 5 keeps this issue from becoming a
  mega-issue, which the register explicitly tries to avoid.

## 7. Edge cases

| Case                                        | Handling                                                                                      |
| ------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Evidence says "no data source"              | Column is **not** added; documented as a deliberate absence                                   |
| Featured needs a time window                | Q1(b) wins; noted now so `ISS-226` can add the condition later without a second schema change |
| Brand table added later                     | `products.brand` text migrates to a FK in a contract phase — flagged as the cost              |
| Product in several categories               | Only possible after Q4; the breadcrumb rule must be decided with it                           |
| The investigation concludes "nothing to do" | That is a valid outcome; the issue closes with the record                                     |

## 8. Test plan

Investigation issues have no code tests. The acceptance criteria below are the
test: each answer must cite evidence, and any resulting implementation ships its
own tests in its own issue.

## 9. Rollback

Nothing to roll back — no code.

## 10. Acceptance criteria

- `AC-01` A written decision record answers Q1–Q5, each with cited evidence
  (measurement, sample import row, or code reference).
- `AC-02` `isFeatured` (or the curated alternative) is decided with its shape,
  **including** whether time-boxing and ordering are needed.
- `AC-03` `brand` is decided as column, table, or deliberately absent.
- `AC-04` `gtin`/`mpn` are decided, with a named data source, or explicitly
  declined.
- `AC-05` Every accepted decision becomes its own implementation issue with ACs
  and a rollback note.
- `AC-06` No migration is merged under this issue.
- `AC-07` Any accepted column lists the importer as a second writer in its own
  issue.

## 11. Review outcome

The adversarial pass changed the issue's _nature_:

1. **It was written as "add featured/brand/GTIN/category".** Reviewing the data
   path showed no source for GTIN/MPN and no queryable brand — so an
   implementation-shaped issue would have shipped empty columns. It is now an
   investigation with a decision record as its deliverable, and the user's "we
   need to investigate this further" is encoded as AC-01/AC-06 rather than a
   comment.
2. **Time-boxing was almost lost.** A boolean `isFeatured` cannot express a
   seasonal rail, which is the common case; the plan now makes that an explicit
   question (Q1) so the answer is a decision instead of a refactor later.
