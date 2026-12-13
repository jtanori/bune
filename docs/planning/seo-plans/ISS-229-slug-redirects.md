# ISS-229 — Slug-history redirects (308) and redirect management

**Severity:** M · **Release:** R2 (with `ISS-221`) · **Epic:** EPIC-015
**Register row:** [`ISS-229`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO19`
**Plan status:** reviewed

---

## 1. Goal

Renaming a product slug leaves every previously indexed URL permanently
reachable via a single 308, the redirect is recorded, and an operator can see
and remove it.

## 2. Current state

- `grep -c redirect src/infrastructure/db/schema.ts` → **0** redirect tables.
- `next.config.ts` has no `redirects()`; `src/middleware.ts` has no
  slug-resolution branch (its `matcher` is `"/((?!_next|_vercel|.*\\..*).*)"`,
  so it already sees every storefront path — no matcher change needed).
- `products.slug` is unique and mutable; `updateProduct`
  (`src/modules/catalog/service.ts:271`) updates it inside a transaction that
  already takes `pg_advisory_xact_lock(hashtextextended(id, 0))` and
  `for("update")` on the row.
- Per `ISS-219`, an unknown slug currently 404s after that fix — so today a
  rename is an honest miss, but a permanent one.

## 3. Constraints

- **No open redirects.** `to_path` must be root-relative and resolve inside this
  origin. This is a security control, not a nicety (OWASP unvalidated redirect).
- **Single source of truth for old→new mapping:** the DB, not
  `next.config.ts`. A static config file cannot be written at runtime and would
  require a deploy per rename — the `ADR-035`/ISS-182 defect class.
- **Locale prefixes are part of the path.** `localePrefix: "always"` means the
  stored `from_path` must be locale-less and expanded at resolve time, or every
  locale needs its own row.
- **ADR-003** — resolution goes through a module, not inline in the middleware.
- **Middleware runs on the Edge** (`ADR-043`): no database client there. This is
  the plan's central constraint.

## 4. Design

**Decision 1 — where does resolution happen?**
This is the decision the plan exists to make.

| Option                              | Mechanism                                                                                                | Verdict                                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **A. Middleware DB lookup**         | Query on the Edge per miss                                                                               | **Rejected** — `ADR-043`: no DB on the Edge; a query per request would also destroy TTFB                                             |
| **B. `next.config.ts` redirects()** | Static map generated at build                                                                            | **Rejected** — needs a deploy per rename, and renames are runtime events                                                             |
| **C. Route-level resolution**       | The PDP route tries the slug; on miss, consult `redirects` in the Node runtime and `permanentRedirect()` | **Chosen for product paths** — the DB is available, it is one indexed lookup only on failure, and it composes with `ISS-219`'s guard |
| **D. Cached map in middleware**     | Periodic revalidation of a small map into Edge config                                                    | Deferred — the right shape if redirect volume grows, but it adds an invalidation surface this issue does not need                    |

**Chosen:** C. The PDP already resolves a slug and already guards a miss; the
redirect lookup is inserted **between** "slug not found" and `notFound()`.
Failure path cost: one indexed `SELECT ... WHERE from_path = $1` on a request
that was about to 404 anyway — zero cost on the happy path.

**Decision 2 — storage.**

```sql
redirects (
  id          uuid primary key default gen_random_uuid(),
  from_path   text not null unique,          -- locale-less, leading slash, no query
  to_path     text not null,                 -- locale-less, leading slash
  status      smallint not null default 308, -- 308 | 307
  reason      text,                          -- 'slug_change' | 'manual'
  created_by  uuid references users(id),
  created_at  timestamptz not null default now()
)
```

Locale-less storage + expansion at resolve time is what makes `es-MX` work
without duplicate rows.

**Decision 3 — capture on rename.**
Inside the existing `updateProduct` transaction, when `input.slug !==
existing.slug`, insert a redirect **before** committing. The advisory lock is
already held, so two concurrent renames cannot interleave. `ON CONFLICT
(from_path) DO UPDATE` so a slug reused later supersedes the stale row instead
of erroring.

**Decision 4 — chain collapsing.**
If `B → A` exists and `A` is renamed to `C`, writing `A → C` creates a chain.
On write, any row _pointing at_ `A` is updated to point at `C` (one hop,
always). This is a one-line `UPDATE redirects SET to_path = $new WHERE to_path =
$old`, and it is the difference between "works" and "chains".

## 5. Steps

| #   | Step                                                                                                                                 | Files                                                 | Done when                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | --------------------------------------------------------------- |
| 1   | Expand-phase migration for `redirects` + unique index on `from_path`                                                                 | `drizzle/00xx_*.sql`, `schema.ts`                     | Table + index exist; no data change                             |
| 2   | `src/modules/seo/redirects.ts`: `findRedirect(path)`, `recordRedirect(...)`, `collapseChains(...)` — Node-only, `server-only` import | new module                                            | Unit-testable with a mocked tx                                  |
| 3   | Capture in `updateProduct` when the slug changes, in the same transaction                                                            | `src/modules/catalog/service.ts`                      | Rename → exactly one row; rollback leaves none                  |
| 4   | Collapse inbound chains on write                                                                                                     | same                                                  | `B→A`, then `A→C` ⇒ `B→C`, one hop                              |
| 5   | Resolve in the PDP route between the miss and `notFound()`                                                                           | `products/[slug]/page.tsx`                            | `/en/old` → 308 → `/en/new`; `es-MX` too                        |
| 6   | Admin list + delete                                                                                                                  | `src/app/[locale]/admin/seo/redirects/page.tsx` (new) | List shows source product; delete works; `catalog:manage` gated |
| 7   | Validation: reject self-redirect, duplicate `from_path`, external `to_path`                                                          | `redirects.ts`                                        | Four rejection tests                                            |
| 8   | Decide and record what happens to the sitemap                                                                                        | `src/app/sitemap.ts`                                  | Only canonical slugs are listed (unchanged), asserted           |

## 6. Step evaluation against §1

- Steps 1–3 produce the record; without 4 the record produces **chains**, which
  crawlers follow but which degrade with length and break on the third hop.
- Step 5 is the only step that makes the redirect _work_; a table nobody reads
  is not a feature.
- Step 6 is what makes it an operator capability rather than a hidden side
  effect — an operator who cannot see a wrong redirect cannot fix it.
- Step 7 is the security half. Without it the feature is an open-redirect
  primitive reachable by anyone holding `catalog:manage`.
- Step 8 is a non-step made explicit: redirects must **not** leak into the
  sitemap, and asserting it prevents a future "helpful" change.

## 7. Edge cases

| Case                                             | Handling                                                                                                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slug changed twice quickly                       | `ON CONFLICT … DO UPDATE` + chain collapse; final state has one hop                                                                                     |
| A 308 carries stale alternates                   | It must not: the redirect body has no alternates; the target's `hreflang` is authoritative (AC-02)                                                      |
| Slug changed back to the original                | The reverse redirect is inserted; the original `from_path` is superseded (no loop, because `from_path` is unique and the live slug is not redirectable) |
| Rename while a customer is on the old URL        | They 308 to the new URL on their next navigation; cart state is cookie-bound, unaffected                                                                |
| Archived product, then renamed                   | Redirect still resolves; the target 404s (`ISS-219`) — **tested**, because 308→404 is a real crawl outcome                                              |
| Manual redirect to a path that does not exist    | Allowed but flagged in the admin list (`to_path` unresolved); a 308 to a 404 is honest, a silent 404 is not                                             |
| `from_path` attempts to shadow `/{locale}/admin` | Rejected: reserved-prefix denylist                                                                                                                      |
| Product deleted                                  | Redirect rows remain (no FK cascade) so old links keep resolving to whatever the target says                                                            |
| Case sensitivity                                 | `from_path` compared lowercased; slugs are already lowercase                                                                                            |

## 8. Test plan

| Level       | File                                            | Asserts                                                                   |
| ----------- | ----------------------------------------------- | ------------------------------------------------------------------------- |
| Unit        | `tests/unit/seo-redirects.test.ts` (new)        | Validation rejections, chain collapse, locale expansion                   |
| Integration | `tests/integration/seo-redirects.test.ts` (new) | Rename writes one row in-transaction; rollback writes none                |
| E2E         | `tests/e2e/seo-redirects.spec.ts` (new)         | `/en/old` → 308 → `/en/new`; `es-MX`; archived target 404s; manual delete |

## 9. Rollback

The table is additive. Reverting the resolver leaves rows unused; reverting the
capture leaves stale rows that resolve nothing. No destructive migration.

## 10. Acceptance criteria

- `AC-01` Renaming a product slug writes exactly one `308` row **in the same
  transaction** as the update.
- `AC-02` `/{locale}/old-slug` → 308 → `/{locale}/new-slug` for every routed
  locale (`en`, `es-MX`); the redirect response carries **no** `hreflang`
  alternates of its own — the target page emits them, and they are the canonical
  set for the new slug.
- `AC-03` Renaming `A → C` when `B → A` exists yields `B → C` in one hop.
- `AC-04` A 2-hop chain never results from a normal rename sequence.
- `AC-05` Redirects are visible and deletable in admin, showing the source
  product; the page requires `catalog:manage`.
- `AC-06` A `to_path` outside this origin is rejected; a self-redirect is
  rejected; a duplicate `from_path` supersedes rather than errors.
- `AC-07` Reserved prefixes (`/{locale}/admin`, `/api`, `/_next`) cannot be
  redirect sources.
- `AC-08` The sitemap lists canonical slugs only — a redirected slug never
  appears.
- `AC-09` A redirect whose target has been archived still issues the 308; the
  target then returns 404 (asserted, not assumed).

## 11. Review outcome

The adversarial pass changed two decisions:

1. **Middleware resolution was the obvious design and is wrong here.** It is the
   pattern most SEO plugins use, but `ADR-043` removes the database from the
   Edge, and a per-request DB lookup on every miss is a latency tax. The plan
   now resolves inside the Node route, where `ISS-219`'s guard already lives —
   which also means the two issues share one code path instead of two.
2. **Chain collapsing was absent.** The first draft recorded `A → C` and left
   `B → A` in place, producing a 2-hop chain on the second rename. AC-03/AC-04
   now make the collapse mandatory, and the review flagged that it must happen
   **on write**, not at resolve time, or every request pays for a walk.
