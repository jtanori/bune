# ISS-228 — Image designation (`gallery` / `og` / `seo`) and product OG choice

**Severity:** M · **Release:** R3 · **Epic:** EPIC-015
**Register row:** [`ISS-228`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO-ADM01` (image half), research §4B
**Plan status:** reviewed

---

## 1. Goal

An operator can mark which product image is the social/OG card, the OG tag uses
it deterministically, and removing it falls back cleanly instead of emitting a
broken URL.

## 2. Current state

`product_images` (`src/infrastructure/db/schema.ts:310-323`) has `id`,
`product_id`, `url`, `alt_text`, `sort_order`, `created_at`. **No designation.**

PDP metadata passes **all** images to `buildPageMetadata`
(`products/[slug]/page.tsx:61`), which maps each to an `og:image` — so the
social card is "the first gallery image", which is often a colour swatch or a
packaging shot. `productImageUrl(productId, imageId, url)` is the URL resolver.

## 3. Constraints

- **`DESIGN-SYSTEM_SPEC` §4.10** — the images panel is an existing component;
  extend it, do not fork it (`ProductImagesPanel`).
- **Accessibility** — a designated OG image without `alt_text` produces
  `og:image:alt` empty; treat alt as required for the designated image.
- **`ISS-225`** provides the site-level default that this chain falls back to.
- Deleting an image must never leave a dangling OG reference.

## 4. Design

**Decision 1 — one column, not three booleans.**
`purpose text not null default 'gallery'` with values `gallery | og | seo`.
Rejected: `is_og boolean` + `is_seo boolean` — two flags allow contradictory
states (both true) and cannot express "this is the SEO image but not the OG".

**Decision 2 — at most one `og` and one `seo` per product.**
Enforced in the write path (transaction: clear the previous purpose, set the
new) plus a partial unique index:

```sql
create unique index ux_product_images_one_og on product_images (product_id)
  where purpose = 'og';
```

The index is the enforcement; the transaction is the UX (no error on "replace").

**Decision 3 — resolution chain, explicit and ordered:**

```
designated 'og' image
  → designated 'seo' image
  → first gallery image by sort_order
  → site default (ISS-225)
```

**Decision 4 — metadata emits one image, not all.** `buildPageMetadata` keeps
its array contract; the PDP passes a single-element array. Sending five images
makes the social card non-deterministic.

## 5. Steps

| #   | Step                                                                | Files                                    | Done when                                                 |
| --- | ------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------- |
| 1   | Expand-phase migration + partial unique index                       | `drizzle/`, `schema.ts`                  | Index rejects a second `og` row                           |
| 2   | `resolveOgImage(images)` pure function implementing the chain       | `src/modules/catalog/image-seo.ts` (new) | Unit table for all four levels                            |
| 3   | Image panel: per-image purpose control, "Make social card" action   | `product-images-panel.tsx` (extend)      | Sets purpose; replaces an existing one in one transaction |
| 4   | Require `alt_text` before a purpose can be set to `og`/`seo`        | same + server validation                 | Save rejected without alt                                 |
| 5   | PDP passes `[resolvedOgImage]` to `buildPageMetadata`               | `products/[slug]/page.tsx`               | One `og:image`; `twitter:card=summary_large_image`        |
| 6   | Deletion path: if the deleted image was designated, nothing dangles | image delete action                      | Row gone; chain falls through                             |
| 7   | Import parity: accept a `purpose` column (optional)                 | import parser                            | Absent = `gallery`                                        |

## 6. Step evaluation against §1

- Step 2 is the goal itself; 3 and 4 make it operable; 1 makes it impossible to
  have two social cards.
- Step 4 is an accessibility gate, not a nicety: an OG image with no alt fails
  the "describe the image" contract the site already holds elsewhere.
- Step 6 is the difference between "works" and "breaks later" — a dangling
  designation is the most likely production outcome of this feature.
- Step 7 exists because the importer is the second writer, exactly as with
  `ISS-221`.

## 7. Edge cases

| Case                                | Handling                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| No images at all                    | Chain falls to the site default (`ISS-225`)                                                            |
| All images `gallery`                | First by `sort_order`, deterministic                                                                   |
| Designated image deleted            | Chain falls through; no broken URL (step 6)                                                            |
| Two operators set `og` concurrently | Partial unique index makes one win; the other surfaces a retryable error                               |
| `seo` purpose set but no `og`       | `seo` is used for OG (chain level 2) — documented, because a `seo` image with no `og` is a valid state |
| `alt_text` empty string vs null     | Both treated as missing                                                                                |
| Remote URL (MinIO/S3) vs key        | `productImageUrl` already normalizes; the resolver returns the resolved URL                            |

## 8. Test plan

| Level       | File                                                      | Asserts                                                           |
| ----------- | --------------------------------------------------------- | ----------------------------------------------------------------- |
| Unit        | `tests/unit/image-seo.test.ts` (new)                      | Four-level chain; empty; single-image                             |
| Integration | `tests/integration/admin-product-images.test.ts` (extend) | Partial unique index; replace-in-one-transaction; alt requirement |
| E2E         | `tests/e2e/seo-metadata.spec.ts` (extend)                 | Exactly one `og:image` on a PDP; matches the designated image     |

## 9. Rollback

Column additive; reverting the resolver restores "all images". The index would
need dropping in a contract-phase migration — noted.

## 10. Acceptance criteria

- `AC-01` `purpose` column defaults to `gallery`; a partial unique index enforces
  at most one `og` (and one `seo`) per product.
- `AC-02` The admin images panel sets/replaces the designation in one
  transaction.
- `AC-03` A PDP emits exactly **one** `og:image`, resolved through the four-level
  chain.
- `AC-04` Designating requires non-empty `alt_text`; `og:image:alt` is populated.
- `AC-05` Deleting the designated image leaves no dangling OG URL.
- `AC-06` Import accepts an optional `purpose`; absent means `gallery`.

## 11. Review outcome

The adversarial pass changed one decision:

1. **"Use the first gallery image" was proposed as sufficient and rejected.**
   It is what the code does today, and it is exactly the defect worth fixing:
   colour swatches and packaging shots make poor social cards, and the operator
   has no way to say otherwise. The plan now carries a four-level chain rather
   than one rule with a default, because "first image" and "site default" are
   different fallbacks with different failure modes.
