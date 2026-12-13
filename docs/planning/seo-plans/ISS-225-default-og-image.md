# ISS-225 — Default OG image generator, favicon and apple-icon

**Severity:** M · **Release:** R3 · **Epic:** EPIC-015
**Register row:** [`ISS-225`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO08`
**Plan status:** reviewed

---

## 1. Goal

Every non-product page shares a branded `og:image`, the site has a favicon and
apple icon, and the OG image is generated without a build-time network call.

## 2. Current state

Measured 2026-12-11:

```
grep 'og:image' on /en         -> 0
grep 'og:image' on /en/catalog -> 0
grep 'og:image' on /en/about   -> 0
GET /favicon.ico               -> 404
find src -iname 'opengraph-image*' -o -iname 'icon*' -o -iname 'apple-icon*' -> nothing
ls public                      -> directory absent
```

`buildPageMetadata` (`src/modules/seo/metadata.ts`) already emits
`twitter:card=summary_large_image` **only when images exist**; with none, the
card is `summary` — i.e. the absence of an image changes the card type too.

## 3. Constraints

- **`ADR-041` (nonce CSP):** `script-src 'self' 'nonce-…'` — an image route must
  not require inline script at request time. `ImageResponse` renders to an image,
  which is unaffected.
- **No build-time network.** The sandbox/CI builds must not depend on a font or
  image CDN; the current build is offline-capable and must stay so.
- **`ADR-016` (design tokens):** the card must use brand tokens, not hardcoded
  hex, or it drifts from the theme.
- **`ISS-228`** consumes the site default as its last fallback.

## 4. Design

**Decision 1 — generate vs ship a static PNG.**
Rejected: a committed `public/og.png` — it goes stale on a brand change and adds
a binary to the repo. Chosen: `src/app/[locale]/opengraph-image.tsx` using
Next's `ImageResponse` (1200×630), rendered from the brand config at request
time and cached by the framework.

**Decision 2 — fonts.** `ImageResponse` needs a font. Downloading one at build
relies on a network. Chosen: use the default system font stack that
`ImageResponse` supports, and **document the fallback limitation** explicitly
(may render slightly differently across hosts). Rejected: bundling a `.ttf`
into the repo for a decorative card — a licensing surface for a cosmetic gain.

**Decision 3 — what the card says.** Brand name + tagline, and for a PDP the
product title (passed as a search param by the route, not a second image route).
Rejected: per-page unique card art — that is `ISS-228`'s per-product designated
image, not this default.

**Decision 4 — icons.** `icon.svg` (scalable, themeable) + `apple-icon.tsx`
(generated 180×180). `favicon.ico` is served by Next from `icon.svg` at the root
of `app/`; verify the actual content-type rather than assuming.

## 5. Steps

| #   | Step                                                                 | Files                                        | Done when                                         |
| --- | -------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------- |
| 1   | `opengraph-image.tsx` (1200×630, brand + tagline, tokenized colours) | `src/app/[locale]/opengraph-image.tsx`       | `/en/opengraph-image` returns `image/png`, 200    |
| 2   | Accept an optional `?title=` for the PDP                             | same + `products/[slug]/page.tsx`            | PDP card shows the product title                  |
| 3   | `icon.svg` + `apple-icon.tsx`                                        | `src/app/icon.svg`, `src/app/apple-icon.tsx` | `/icon.svg`, `/apple-icon` 200 with correct types |
| 4   | Default image in `buildPageMetadata` when the caller passes none     | `metadata.ts`                                | `/en`, `/en/catalog`, `/en/terms` emit `og:image` |
| 5   | Ensure `twitter:card` flips to `summary_large_image` for the default | `metadata.ts`                                | Asserted on three routes                          |
| 6   | Confirm build has no network dependency                              | `npm run build` in the sandbox (offline)     | Build succeeds unchanged                          |

## 6. Step evaluation against §1

- Step 4 is what makes the _goal_ true: an image route that no page references
  changes nothing a crawler sees.
- Step 2 is bounded: a PDP without a designated image (`ISS-228`) still gets a
  product-named card, which is better than a generic brand card.
- Step 6 is the constraint made verifiable — the sandbox build is the test.

## 7. Edge cases

| Case                                                   | Handling                                                                                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Long product title on the card                         | Clamped/ellipsized server-side; never overflows                                                                                                             |
| Non-Latin glyphs (`es-MX` accents)                     | System font stack covers Latin-1; asserted with `Diseñado…`                                                                                                 |
| `siteUrl` unset (localhost fallback)                   | The tag is still absolute via `absoluteUrl`                                                                                                                 |
| CDN caching of the image                               | Framework-controlled immutable URL; a brand change busts it via the file hash                                                                               |
| Operator sets a logo later (`seo.organizationLogoUrl`) | Not used by this card (it is the site brand); `ISS-222` owns the logo                                                                                       |
| Image route hit during maintenance mode                | Middleware serves the maintenance page for HTML; image path is excluded by the matcher (`.*\\..*` skips dotted files, not this route) — verify and document |

## 8. Test plan

| Level  | File                                      | Asserts                                                                         |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------- |
| E2E    | `tests/e2e/seo-metadata.spec.ts` (extend) | `og:image` + `summary_large_image` on home/catalog/terms; image 200 `image/png` |
| E2E    | same                                      | `/icon.svg`, `/apple-icon` 200 with correct content-type                        |
| Static | build in the sandbox                      | No network access required                                                      |

## 9. Rollback

Delete the route files and the default in `buildPageMetadata`; nothing stored.

## 10. Acceptance criteria

- `AC-01` `/en`, `/en/catalog`, `/en/terms` emit `og:image` (absolute) and
  `twitter:card=summary_large_image`.
- `AC-02` `/favicon.ico`, `/icon.svg` and `/apple-icon` return 200 with correct
  content-types.
- `AC-03` The OG image is 1200×630 and renders brand name + tagline from
  `brandConfig` using design tokens; `og:image:alt` is populated with the brand
  name (a generated card with an empty alt fails the same rule `ISS-228` applies
  to designated images).
- `AC-04` A PDP without a designated image gets a product-named card.
- `AC-05` `npm run build` succeeds with no network access.
- `AC-06` A long title and `es-MX` accents render without overflow or tofu.

## 11. Review outcome

The adversarial pass changed one decision:

1. **Bundling a custom font was the original plan for typographic control.** It
   adds a binary and a licence surface to the repo for a decorative card, and it
   contradicts the offline-build constraint. The plan now uses the platform font
   stack and documents the limitation instead of hiding it — a known cosmetic
   variance is cheaper than a licensing question.
