# ISS-236 — Far-future: deferred SEO surfaces

**Severity:** L · **Release:** far-future (after R5) · **Epic:** EPIC-015
**Register row:** [`ISS-236`](../SEO-ISSUE-REGISTER.md) · **Audit:** §11 "deliberately not in register" (research §4B)
**Plan status:** reviewed — **parking lot, explicitly not scheduled**

---

## 1. Goal

Keep four deliberately-excluded SEO surfaces in one place with the reason each
was excluded and the precondition for revisiting it — so they are decisions, not
omissions.

## 2. Current state

Each of these was evaluated during the audit and **deliberately** left out of
`ISS-219`–`235`:

| Surface                         | Why it is out of scope now                                                                                                                                                                                                                                                                   |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Reviews / `AggregateRating`** | No review system exists in the product. Emitting `AggregateRating` without real, verifiable reviews is a **spam-policy violation** (Google: "self-serving reviews" / fabricated structured data), not an SEO win.                                                                            |
| **Per-locale product copy**     | `products.title`/`description` are single-column; the store is `en` + `es-MX` with localized UI copy but shared product copy. Localizing product content is a content-operations project, not a metadata change. It is also why `ISS-221` chose flat columns over a locale-keyed side table. |
| **Merchant Center feeds**       | Requires `brand`/`gtin`/`mpn`/`condition` to exist and be populated (`ISS-235`), plus a scheduled export, hosting and validation loop. Premature without the data.                                                                                                                           |
| **Wildcard / regex redirects**  | `ISS-229` ships exact-path 308s, which covers every real rename. Regex redirects are a footgun (catastrophic backtracking, accidental site-wide rules) for a use case no operator has asked for.                                                                                             |

## 3. Constraints

- **Nothing here may be started before its precondition is met**; each entry
  names one.
- **No fabricated structured data, ever.** This is the line that makes reviews
  a "later, and only with a real system" item rather than a quick win.
- These must stay visible to a planner. Burying them in a closed issue is the
  failure mode this issue prevents.

## 4. Design — preconditions

| Surface                     | Precondition to open                                                                                          | First step when opened                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Reviews / `AggregateRating` | A real review system exists: verified purchase linkage, moderation, and a visible review UI on the PDP.       | Only then: `AggregateRating` from stored reviews, with a test that no rating is emitted without ≥1 verified review.      |
| Per-locale product copy     | Product content is translated by a human workflow (not machine only), and a locale-aware product read exists. | Side table keyed by `(product_id, locale)` superseding `ISS-221`'s flat columns; migration backfills the default locale. |
| Merchant Center feed        | `ISS-235` decision record accepted **and** its columns populated for a meaningful share of the catalog.       | A generated feed (`/feed.xml` or a job) validated against Google's spec, plus a monitoring alert on rejected items.      |
| Wildcard redirects          | ≥3 operator requests for pattern redirects, **or** a migration from a legacy site with thousands of paths.    | A constrained matcher (prefix-only), never raw regex.                                                                    |

## 5. Steps

| #   | Step                                                                   | Files                | Done when        |
| --- | ---------------------------------------------------------------------- | -------------------- | ---------------- |
| 1   | Keep this file as the single parking lot; cross-link from the register | register + this file | Linked both ways |
| 2   | Add a "not doing" note to `SEO-AUDIT.md` §11 pointing here             | audit                | Pointer exists   |
| 3   | When a precondition is met, split that row into its own issue          | register             | New row with ACs |
| 4   | **No implementation here**                                             | —                    | —                |

## 6. Step evaluation

- Step 3 is the whole mechanism: an entry leaves this issue only by becoming a
  real issue with acceptance criteria, never by being quietly picked up.

## 7. Edge cases

| Case                                                 | Handling                                                                                                                               |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| A stakeholder asks for stars "just for rich results" | Answer: fabricated ratings violate policy and can suppress the whole site's snippets — documented here so the answer is not re-argued. |
| Someone adds `aggregateRating` from an empty average | Forbidden by §3; a future test must assert absence when no verified review exists.                                                     |
| Product copy translation arrives                     | The side-table migration is the first step, not a `metadata` blob.                                                                     |
| Feed requested before `ISS-235` closes               | Blocked with a pointer to the decision record.                                                                                         |

## 8. Test plan

None — nothing is implemented. When a row is promoted to its own issue, that
issue carries the tests.

## 9. Rollback

Not applicable.

## 10. Acceptance criteria

- `AC-01` All four surfaces are listed with a reason for exclusion.
- `AC-02` Each has a named, testable precondition to reopen.
- `AC-03` A "no fabricated structured data" rule is stated, with reviews as the
  worked example.
- `AC-04` Nothing in this issue is implemented; any implementation appears as a
  separate, scheduled issue.

## 11. Review outcome

The adversarial pass made one correction:

1. **`isFeatured` was initially parked here.** That was wrong: it is _blocked on
   a merchandising model_, not _deferred by choice_. Mixing "we decided not to"
   with "we cannot yet" makes the parking lot useless as a signal. It moved to
   `ISS-235`; this issue now contains only genuine decisions to defer.
