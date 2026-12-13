# ISS-232 — Title ↔ `<h1>` consistency test

**Severity:** L · **Release:** R4 · **Epic:** EPIC-015
**Register row:** [`ISS-232`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO17`
**Plan status:** reviewed

---

## 1. Goal

For every public route, the `<title>`'s primary phrase also appears in the
`<h1>` (or the divergence is a recorded, justified exception), and exactly one
`<h1>` exists.

## 2. Current state

Metadata and `<h1>` are produced independently and nothing compares them:

- Home: title `Home.heroTitle`, `<h1>` is the hero heading
  (`src/components/sections/hero-section.tsx`) — different strings from the same
  section.
- PDP: title `products.title`; `<h1>` is whatever the screen slot renders
  (`src/themes/screen-registry.ts` → `ProductDetailScreen`).
- Catalog, about, contact, faq, legal: same pattern, title from i18n and `<h1>`
  from the component.

Google documents "title and H1 disagree" as a rewrite trigger, so a mismatch is
a silent quality tax rather than a visible bug.

## 3. Constraints

- **Titles are written for the SERP, H1s for the reader.** They may legitimately
  differ in wording. The test must catch _contradiction_, not _difference_ —
  a naive string-equality test would be a permanent red build.
- **`ISS-220` must land first**, or six routes still carry the default title and
  the test fails on a known defect rather than a new one.
- **Theme overrides** can replace the `<h1>` (`CommerceScreen` pack). The test
  runs against the default pack; a themed override is out of scope and must be
  stated.

## 4. Design

**Decision 1 — token overlap, not equality.**
Normalize both strings (lowercase, strip punctuation, drop a configured brand
suffix and stopwords), then require that a configurable share of the title's
significant tokens appear in the `<h1>`. Rejected: exact substring (too strict,
false positives on `About Commerce Starter` vs `About us`); rejected:
embedding comparison (no vector store in this repo).

**Decision 2 — threshold and exceptions live in the test as data.**

```ts
const ROUTES = [
  { path: "/en", minOverlap: 0.5 },
  { path: "/en/catalog", minOverlap: 0.6 },
  { path: "/en/products/…", minOverlap: 0.8 },
  { path: "/en/terms", minOverlap: 0.4, why: "title names the document, h1 repeats it" },
];
```

An exception carries `why`. An exception without a reason is a bug.

**Decision 3 — one `<h1>` is a hard assertion,** not a warning. Two `<h1>`s
("no clear main title") is a documented rewrite trigger and a cheap thing to
guarantee.

## 5. Steps

| #   | Step                                                    | Files                                 | Done when                                 |
| --- | ------------------------------------------------------- | ------------------------------------- | ----------------------------------------- |
| 1   | Tokenizer + overlap scorer (pure)                       | `tests/e2e/helpers/title-h1.ts` (new) | Unit-tested on sample pairs               |
| 2   | Route table with thresholds and justified exceptions    | test file                             | Every public route listed                 |
| 3   | Assert exactly one `<h1>` per route                     | same                                  | Green                                     |
| 4   | Assert overlap ≥ threshold                              | same                                  | Green; failures name route + both strings |
| 5   | Fix any route that fails (or add a justified exception) | route copy                            | No unexplained exception remains          |

## 6. Step evaluation against §1

- Step 4 is the goal; step 3 covers the "no clear main title" case the same
  Google page documents — excluding it would leave half the finding open.
- Step 5 is the part that is easy to skip: a test that ships with five
  exceptions has documented the problem rather than fixed it. The acceptance
  criterion requires each exception to justify itself in writing.

## 7. Edge cases

| Case                                              | Handling                                            |
| ------------------------------------------------- | --------------------------------------------------- |
| Title contains brand, h1 does not                 | Brand suffix stripped before scoring                |
| `es-MX` copy differs in structure                 | Per-locale route entries with their own thresholds  |
| PDP with a custom options screen replacing the h1 | Themed override out of scope; default pack asserted |
| Legal page title is the document name             | Lower threshold, with `why`                         |
| Empty `<h1>`                                      | Fails (overlap 0) and fails the single-h1 assertion |
| Title shorter than 3 significant tokens           | Falls back to "all tokens present"                  |

## 8. Test plan

| Level | File                                   | Asserts                                                   |
| ----- | -------------------------------------- | --------------------------------------------------------- |
| E2E   | `tests/e2e/seo-title-h1.spec.ts` (new) | Single `<h1>`; overlap threshold per route; locale parity |

## 9. Rollback

Test-only. Reverting removes the guard.

## 10. Acceptance criteria

- `AC-01` Every public route has exactly one `<h1>`.
- `AC-02` Every route's title/h1 overlap meets its configured threshold.
- `AC-03` Every exception states `why` in the test data.
- `AC-04` Failures report the route, the title, the h1 and the computed score.
- `AC-05` Both locales are covered.

## 11. Review outcome

The adversarial pass changed one decision:

1. **The first draft compared strings for equality.** That would have failed on
   every legitimate SERP-vs-reader divergence and been disabled within a week —
   a guard that everyone mutes is worse than none. The plan moved to token
   overlap with per-route thresholds, and made "an exception without a reason"
   the thing the test forbids.
