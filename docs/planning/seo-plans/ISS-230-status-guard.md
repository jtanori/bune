# ISS-230 — Guard the soft-404 class (status sweep + route rule)

**Severity:** M · **Release:** R1 (split — see §4) · **Epic:** EPIC-015
**Register row:** [`ISS-230`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO09`
**Plan status:** reviewed

---

## 1. Goal

A sitemapped URL never answers 404/5xx, a known-bad URL never answers 200, and
a future route cannot reintroduce the soft-404 without failing CI.

## 2. Current state

- `find src/app -name loading.tsx` → `products/[slug]`, `catalog`, and three
  `admin/my-*`. Only the PDP pairs a route-level boundary with a `notFound()`.
- `tests/e2e/seo-metadata.spec.ts` asserts the PDP's HTML and JSON-LD but
  **never asserts a status code**, which is why `ISS-219` shipped.
- `/sitemap.xml` returns 28 URLs (verified) — this is the sweep's input.
- The control cases behave correctly today: `/en/es-MX-missing` → 404,
  `/nonexistent` → 307 → `/en/nonexistent` → 404.

## 3. Constraints

- The sweep must run against the **production build** (`next start`), because
  the defect only exists in the streamed/compiled path.
- `ADR-039` bounds pagination; the sweep must not walk `?page=n` variants.
- **The sweep can only assert what is true after its own release** (see §4).
- Playwright `webServer` in `playwright.config.ts` starts `npm run start` and
  waits on `/api/health`; no new infrastructure is needed.

## 4. Design — why this is split

The register scoped this as one issue. Reviewing it against `ISS-220` showed the
sweep would **fail on its own precondition**: six legal pages are `200` with a
default title until `ISS-220` lands, and a status sweep over sitemap URLs is
green only when every one of them is genuinely indexable.

| Assertion set                                           | Can run in R1? | Why                                                                                      |
| ------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------- |
| **A. Known-bad URLs must be 404**                       | **Yes**        | Independent of metadata work; catches the `ISS-219` class directly                       |
| **B. Sitemapped URLs must be 200/301/308**              | Yes            | Already true at `50ea5f1` (all 28 return 200) — it guards against _failures_, not titles |
| **C. Sitemapped URLs must have a non-default title**    | **No**         | Fails until `ISS-220` ships                                                              |
| **D. Sitemapped URLs must be indexable (no `noindex`)** | **No**         | Same dependency                                                                          |

Resolution: A and B ship in R1 with this issue; C and D ship as a **second
commit on the same issue after ISS-220 merges** (the issue stays open until
both land). The register is updated to say so.

**Ordering rule:** the sweep must be **data-driven from `/sitemap.xml`**, not a
hardcoded route list, or a new page escapes both the sitemap and the guard.

## 5. Steps

| #   | Step                                                                   | Files                                      | Done when                                        |
| --- | ---------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------ |
| 1   | Fetch `/sitemap.xml`, parse `<loc>`, strip the origin, and iterate     | `tests/e2e/seo-status-sweep.spec.ts` (new) | Sweep runs over 28 URLs without a hardcoded list |
| 2   | Assert each sitemap URL ∈ {200, 301, 308}                              | same                                       | Green on `50ea5f1`                               |
| 3   | Assert a known-bad set → 404: unknown product, random path, bad locale | same                                       | Green **only after** `ISS-219`                   |
| 4   | Assert no sitemapped URL returns a redirect chain > 1 hop              | same                                       | Green                                            |
| 5   | Add the `loading.tsx` / `notFound()` rule to `PAGES_SPEC.md` §6        | `docs/specs/PAGES_SPEC.md`                 | Rule is normative text, not a comment            |
| 6   | After `ISS-220`: add title + `noindex` assertions (C, D)               | same                                       | Green after ISS-220 merges                       |

## 6. Step evaluation against §1

- Step 1 is the difference between a guard and a snapshot: a hardcoded list
  would pass while a brand-new page soft-404s.
- Step 2 catches outages as well as SEO (`5xx` on a sitemap URL is a release
  blocker regardless).
- Step 3 is the only assertion that fails _today_, which is why it is the one
  that proves the guard works.
- Step 5 is the only durable half: tests catch the instance, the spec prevents
  the next author from choosing the shape.
- Step 6 is explicitly deferred, not dropped.

## 7. Edge cases

| Case                                                     | Handling                                                                                 |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Sitemap itself 500s                                      | Step 1 fails loudly — that is correct; a broken sitemap is a defect                      |
| Sitemap lists a URL that redirects (e.g. trailing slash) | Allowed via 301/308, but >1 hop fails (step 4)                                           |
| Locale redirect (`/nonexistent` → `/en/…`)               | Not a sitemap URL; covered by the known-bad set with `follow`                            |
| DB down during the sweep                                 | Product URLs 500 → sweep fails. Intended (see step 2)                                    |
| Sitemap grows past a practical timeout                   | 28 URLs today; the sweep is one page with sequential requests under the 60s test timeout |
| Test runs in CI without a built app                      | `playwright.config.ts` starts `next start`; the sweep inherits that                      |

## 8. Test plan

| Level  | File                                       | Asserts                                                 |
| ------ | ------------------------------------------ | ------------------------------------------------------- |
| E2E    | `tests/e2e/seo-status-sweep.spec.ts` (new) | A–D sets above, each as a named test                    |
| Static | `tests/unit/seo.test.ts`                   | `sitemap()` still returns the expected static-route set |

## 9. Rollback

Test-only + docs. Revert removes the guard; nothing in the app depends on it.

## 10. Acceptance criteria

- `AC-01` The sweep reads URLs from `/sitemap.xml`; no hardcoded route list.
- `AC-02` Every sitemapped URL returns `200 | 301 | 308` (never 404/5xx).
- `AC-03` The known-bad set returns `404` (green only once `ISS-219` lands).
- `AC-04` No sitemapped URL redirects more than once.
- `AC-05` `PAGES_SPEC.md` §6 states the streaming/guard rule normatively.
- `AC-06` _(after `ISS-220`)_ Every sitemapped URL has a non-default title and
  is not `noindex`.
- `AC-07` The sweep fails if `/sitemap.xml` is unreachable or malformed.

## 11. Review outcome

The adversarial pass changed the release plan, not just wording:

1. **The sweep as originally scoped could not pass in R1.** Assertion sets C and
   D presuppose `ISS-220`'s output; shipping all four in R1 meant a red CI on a
   green release. The plan now splits A/B (R1) from C/D (post-ISS-220) on the
   same issue and says so in the register.
2. **An early draft listed the routes by hand.** A hardcoded list is a snapshot:
   the next route added to the sitemap would escape the guard entirely. AC-01
   now forbids it, which is the only form of this test that keeps working.
