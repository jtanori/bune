# ISS-234 — Legal document metadata (version and draft visibility)

**Severity:** L · **Release:** R4 · **Epic:** EPIC-015
**Register row:** [`ISS-234`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO10`
**Plan status:** reviewed

---

## 1. Goal

A legal page's metadata states which document it is and how current it is —
truthfully — and a draft document never presents itself as final.

## 2. Current state

`legal_documents` (`schema.ts:143`) carries `documentKey`, `pack`, `locale`,
`version` (int), `status` (`draft | published | archived`), `title`, `summary`,
`sections`, `requiredIdentityFields`, timestamps. The public page renders a
**non-removable draft banner** (`legal-document-page.tsx` → `LegalDocumentView`,
`labels.draftNotice`/`draftExplanation`).

After `ISS-220`, each legal route emits title/description/canonical from the
bundle. **Nothing in the head carries `version` or `status`**, and `og:type` is
`website`.

## 3. Constraints

- **`ADR-032`** — the legal pack owns the document; metadata must be derived
  from the resolved bundle, never re-typed.
- **Never assert a published date a draft does not have.** A draft's
  `updatedAt` is an edit time, not a legal effective date. Presenting it as one
  would be dishonest markup.
- **`ISS-220` must land first** (it establishes `buildLegalMetadata`).
- No new legal content is authored here.

## 4. Design

**Decision 1 — `WebPage` node with `dateModified`, not `Article`.**
An `Article` implies editorial authorship and a publication date. A legal
document is a `WebPage` with `dateModified` (the bundle's `updatedAt`) and, when
`status = published`, a `version` in `description`-adjacent text. Rejected:
`Legislation`/`LegalDocument` (not applicable — these are store policies, and
Google has no rich result for them).

**Decision 2 — draft ⇒ no date claim.**
`status === 'draft'` ⇒ the `WebPage` node omits `dateModified` entirely and the
description carries the draft marker that the page already shows. The visible
banner remains the primary signal; metadata must not contradict it.

**Decision 3 — `og:type` stays `website`.** Legal pages are not articles; the
`WebPage` JSON-LD carries the type distinction where it is legible to a machine.

## 5. Steps

| #   | Step                                                                                            | Files                                | Done when                                             |
| --- | ----------------------------------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------- |
| 1   | Extend `buildLegalMetadata` to also return a `WebPage` JSON-LD fragment for published documents | `legal-metadata.ts` (from `ISS-220`) | Published → node with `dateModified`; draft → no date |
| 2   | Render the JSON-LD on the legal page with the CSP nonce                                         | legal route/component                | Script present and parseable                          |
| 3   | Include `version` in the description text (not the URL)                                         | same                                 | Version visible to a reader of the markup             |
| 4   | Test: draft never carries `dateModified`                                                        | unit                                 | Asserted for all six documents                        |

## 6. Step evaluation against §1

- Step 1 is the goal; step 4 is the honesty half — without it the most likely
  regression is a future "simplification" that always emits `dateModified`.
- Step 3 avoids encoding version into the canonical URL, which would create a
  new URL per version and fragment the page it is meant to describe.

## 7. Edge cases

| Case                          | Handling                                                                               |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| Draft document                | No `dateModified`; draft marker in description                                         |
| Archived version              | Treated like published for `dateModified` but flagged as superseded in the description |
| Bundle unavailable (DB down)  | Fallback draft defaults → no date (correct: we do not know)                            |
| Version 1 vs version 12       | Both in `description`; no URL change                                                   |
| Multiple packs for one locale | The resolved bundle wins; metadata follows the resolver, not the table                 |

## 8. Test plan

| Level | File                                                                 | Asserts                                                          |
| ----- | -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Unit  | `tests/unit/seo-legal-metadata.test.ts` (new or part of seo.test.ts) | Published → node + date; draft → no date; version in description |
| E2E   | `tests/e2e/seo-metadata.spec.ts` (extend)                            | `/en/terms` parses a `WebPage` node                              |

## 9. Rollback

Remove the JSON-LD fragment; `ISS-220`'s metadata is unaffected.

## 10. Acceptance criteria

- `AC-01` A **published** legal page carries a parseable `WebPage` node with
  `dateModified` from the bundle's `updatedAt` and the version in its
  description.
- `AC-02` A **draft** legal page carries **no** `dateModified`.
- `AC-03` The draft banner still renders and is not contradicted by the metadata.
- `AC-04` No canonical URL changes per version.
- `AC-05` Escaping is applied (`serializeJsonLd`).

## 11. Review outcome

The adversarial pass changed two things:

1. **`Article` was the initial schema choice.** It implies editorial authorship
   and a publication date a policy document does not have. `WebPage` +
   `dateModified` states only what is true; the plan now says so explicitly so
   the choice is not revisited by taste.
2. **`dateModified` was emitted unconditionally.** For a draft that claims a
   modification date the document does not legally have — a fabricated signal
   in the highest-scrutiny part of the site. AC-02 forbids it, and the edge-case
   table extends the same rule to an unavailable bundle.
