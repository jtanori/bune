# ISS-222 — Organization + WebSite JSON-LD, `metadataBase`, and title template

**Severity:** M · **Release:** R4 · **Epic:** EPIC-015
**Register row:** [`ISS-222`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO07`
**Plan status:** reviewed

---

## 1. Goal

Google can identify the store as an entity: `Organization` (with logo and
`sameAs`) and `WebSite` (with a search action) are emitted once per page, and
titles carry a brand suffix exactly once.

## 2. Current state

```
grep -rn "Organization|WebSite|SearchAction" src  -> 0
grep -rn "metadataBase" src                      -> 0
grep -rn "template:" src/app src/modules/seo     -> 0
```

- `metadata.ts:23` documents _"store name is appended by the title template"_ —
  **that template does not exist.** Titles render bare: `<title>About Commerce
Starter</title>`, `<title>Product Catalog</title>`.
- Emitted JSON-LD today: Product/Offer/Breadcrumb (PDP), ItemList (catalog),
  FAQPage (faq). No site-level entity.
- `brandConfig` (`src/config/brand.ts`) holds name, tagline, email, phone,
  address, socials; `config/legal.ts` resolves the statutory identity.
- `absoluteUrl`/`siteUrl` (`src/modules/seo/site-url.ts`) are the single origin
  source; `serializeJsonLd` escapes `<`.

## 3. Constraints

- **`ADR-024`** — structured data is generated, pure, unit-tested; builders take
  plain objects and never query.
- **`ADR-032`** — the legal identity is pack-owned; `Organization` must read it
  rather than inventing a second business identity.
- **Escaping** — any value from config may contain `<`; must go through
  `serializeJsonLd`.
- **`ISS-223`** owns `seo.organizationName` / `seo.organizationLogoUrl`
  settings; this plan consumes them with a `brandConfig` fallback.

## 4. Design

**Decision 1 — one `@graph` per page, from the locale layout.**
Rejected: emitting on every page route (duplication, drift). Chosen: a single
inline script in `src/app/[locale]/layout.tsx` containing `Organization` +
`WebSite`, leaving route-level `@graph`s (Product, ItemList, FAQ) alone.

**Decision 2 — `WebSite.potentialAction` only if search exists.** The catalog
search is `?q=` on `/catalog`. `SearchAction.target` must be a URL template:
`{siteUrl}/{locale}/catalog?q={search_term_string}`. Rejected: emitting
`SearchAction` pointing at a route that does not implement it — Google
deprecates the sitelinks box for sites that do not honour the query. **Verify
the catalog honours `q`** (it does — `browse-filters.ts` parses `q`); if it ever
stops, the action must be removed with it.

**Decision 3 — `sameAs` comes from configured socials.** Empty array is omitted
entirely (an empty `sameAs` is noise). `brandConfig.socials` currently holds
placeholder URLs (`https://twitter.com`, `https://github.com`) — **emitting
those would assert a false association.** The plan therefore gates `sameAs` on
non-placeholder values and documents that the operator must set real profiles,
or the node omits them.

**Decision 4 — title template in the layout, brand applied once.**

```ts
metadataBase: new URL(siteUrl()),
title: { default: brandConfig.name, template: `%s | ${brandConfig.name}` },
```

The duplication guard: `buildPageMetadata` must not also append the brand. A
unit test asserts `"About Commerce Starter"` + template yields
`"About Commerce Starter | Commerce Starter"` **only if** the page title already
contains it — and the plan removes the duplication by asserting the inverse:
page titles must not contain the brand.

## 5. Steps

| #   | Step                                                                                   | Files                         | Done when                                            |
| --- | -------------------------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------- |
| 1   | `organizationJsonLd()` + `websiteJsonLd({ searchAction })` builders                    | `src/modules/seo/json-ld.ts`  | Pure, unit-tested                                    |
| 2   | Compose the site `@graph` in the locale layout                                         | `src/app/[locale]/layout.tsx` | One script per page, parseable                       |
| 3   | `metadataBase` + `title.template` in the locale layout                                 | same                          | `<title>` shows one brand suffix                     |
| 4   | Gate `sameAs` on real (non-placeholder) socials                                        | builder + `brand.ts`          | Placeholders produce no `sameAs`                     |
| 5   | `Organization` identity sourced from `seo.*` settings → `config/legal` → `brandConfig` | builder call site             | Provenance documented                                |
| 6   | Verify `SearchAction` target honours `q`                                               | `catalog`                     | A query round-trips; test asserts the template shape |
| 7   | Update `PAGES_SPEC.md` §6 with the site-graph contract                                 | docs                          | Normative text                                       |

## 6. Step evaluation against §1

- Steps 1–2 deliver the entity half; 3 delivers the title half. Both are needed
  — an organization node without a consistent title still leaves Google guessing
  the site name.
- Step 4 is the honesty control: a `sameAs` to `github.com` is a false claim,
  and structured data that lies is worse than absent data.
- Step 6 is the difference between a _valid_ `SearchAction` and a rich-result
  rejection.

## 7. Edge cases

| Case                                     | Handling                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| No socials configured                    | `sameAs` omitted                                                                        |
| Placeholder socials                      | Treated as unconfigured (step 4)                                                        |
| Logo unset                               | `logo` omitted entirely; `ISS-225`'s generated icon is **not** a substitute logo        |
| Statutory identity unavailable (DB down) | Fall back to `brandConfig`; the layout already renders an "identity unavailable" notice |
| Page title already contains the brand    | Template would double it; asserted against in step 3's test                             |
| Two locales on one page                  | One graph for the current locale only; `@id` values are absolute and locale-scoped      |
| CSP nonce                                | The script tag carries the nonce like the PDP's JSON-LD does                            |

## 8. Test plan

| Level | File                                      | Asserts                                                             |
| ----- | ----------------------------------------- | ------------------------------------------------------------------- |
| Unit  | `tests/unit/seo.test.ts` (extend)         | Builder shapes; `sameAs` gating; `SearchAction` template            |
| Unit  | `tests/unit/seo.test.ts`                  | Title template applies once; no double brand                        |
| E2E   | `tests/e2e/seo-metadata.spec.ts` (extend) | Home HTML parses the site `@graph`; `/en` title ends with one brand |

## 9. Rollback

Remove the layout script and the `metadataBase`/`template` keys. Builders can
stay unused.

## 10. Acceptance criteria

- `AC-01` Every page emits one `Organization` and one `WebSite` node in a single
  parseable `@graph`.
- `AC-02` `sameAs` appears only for real, non-placeholder profiles.
- `AC-03` `metadataBase` resolves from `siteUrl()`; page titles render exactly
  one brand suffix.
- `AC-04` `WebSite.potentialAction` targets the catalog search and the target
  honours `q` (asserted).
- `AC-05` All values pass through `serializeJsonLd`; a `<` in a brand name cannot
  break the script.
- `AC-06` Organization identity provenance is documented (settings → legal →
  brand).

## 11. Review outcome

The adversarial pass changed one decision, and it matters:

1. **`sameAs` would have shipped linking to `github.com`.** `brandConfig.socials`
   holds placeholder URLs; emitting them as `sameAs` asserts a false entity
   association that Google may act on. The plan now gates on real profiles
   (AC-02) instead of trusting the config to be truthful.
