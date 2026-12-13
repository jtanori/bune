# ISS-220 — Complete page metadata for legal, cart, auth, and account routes

**Severity:** M · **Release:** R1 · **Epic:** EPIC-015
**Register row:** [`ISS-220`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO06`
**Plan status:** reviewed

---

## 1. Goal

No public route inherits the layout default `<title>Commerce Starter</title>`;
each legal document has its own title/description/canonical/hreflang; auth and
cart routes are deliberately `noindex`.

## 2. Current state

Measured 2026-12-11 on the production build. Nine routes return the layout
default (`src/app/[locale]/layout.tsx:31`):

| Route                                                                               | Title              | Canonical | hreflang |
| ----------------------------------------------------------------------------------- | ------------------ | --------- | -------- |
| `/en/terms` · `/privacy` · `/cookies` · `/shipping` · `/refunds` · `/accessibility` | `Commerce Starter` | **none**  | 0        |
| `/es-MX/terms`                                                                      | `Commerce Starter` | **none**  | 0        |
| `/en/cart`                                                                          | `Commerce Starter` | none      | 0        |
| `/en/login`                                                                         | `Commerce Starter` | none      | 0        |
| `/en/register`                                                                      | `Commerce Starter` | none      | 0        |

They are thin wrappers with no metadata export:

```tsx
// src/app/[locale]/terms/page.tsx — same shape for all six
export default async function TermsPage({ params }) {
  const { locale } = await params;
  return <LegalDocumentPage locale={locale} documentKey="terms" />;
}
```

All six legal routes **are in the sitemap** (28 URLs total, verified), so they
are advertised as indexable while sharing one title.

**What already exists and must be reused (not duplicated):**

- `buildPageMetadata({ locale, path, title, description })` —
  `src/modules/seo/metadata.ts`, pure and unit-tested.
- `legal_documents` **already stores per-locale `title` and `summary`**
  (`src/infrastructure/db/schema.ts:143-163`), resolved through
  `getLegalBundle(locale)` (`src/config/legal.ts`).

## 3. Constraints

- **`ADR-032` (legal data model / owner governance)** — legal _wording_ is owned
  by the legal pack and the DB, not by UI code. The plan must read the document
  title/summary, never re-author it in `messages/*.json`.
- **`I18N-01`** — every operator-facing string is translated; the six legal
  pages exist in `en` and `es-MX`.
- **Draft documents must not present as final** (see `ISS-234` for the deeper
  version surfaces; this plan must not assert a published date it lacks).
- Missing canonical on an indexable page is the defect; `robots: index:false`
  on cart/auth must be deliberate, not incidental.

## 4. Design

**Decision 1 — where does the legal title come from?**
Rejected: adding `Legal.termsTitle`-style keys to `messages/*.json`. That creates
a _second_ source of truth for legal wording, which is exactly what ADR-032
forbids — the pack already owns `title`/`summary`.
Chosen: a small shared helper that loads the bundle for the document key and
returns `{ title, summary, status }`; the route passes it to
`buildPageMetadata`.

**Decision 2 — one helper or six copies?**
Chosen: one `buildLegalMetadata(locale, documentKey)` beside
`LegalDocumentPage`. Six near-identical `generateMetadata` bodies is the kind of
duplication `docs/specs/DESIGN-SYSTEM_SPEC.md` §4.10 exists to prevent, and the
legal set will grow with packs.

**Decision 3 — draft vs published.**
`legal_documents.status` is `draft | published | archived`. A draft gets its
real title but **no** `dateModified` claim (deferred to ISS-234), and the draft
banner remains the visible signal.

**Decision 4 — auth/cart.**
`robots: { index: false, follow: false }` on `cart`, `login`, `register`
explicitly. They are already disallowed in `robots.txt`, which is a crawl hint,
not an index signal; a directly shared URL still needs the meta.

## 5. Steps

| #   | Step                                                                                                                                   | Files                                                                                | Done when                                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| 1   | Add `buildLegalMetadata(locale, documentKey)` returning `Metadata` via `buildPageMetadata`, sourcing `title`/`summary` from the bundle | `src/components/sections/legal-document-page.tsx` (or a sibling `legal-metadata.ts`) | Unit-callable without Next runtime                       |
| 2   | Export `generateMetadata` from each of the six legal routes                                                                            | `src/app/[locale]/{terms,privacy,cookies,shipping,refunds,accessibility}/page.tsx`   | Each emits its own title + canonical + 3 hreflang        |
| 3   | Add `generateMetadata` with explicit `noindex` to cart/login/register                                                                  | `src/app/[locale]/{cart,login,register}/page.tsx`                                    | `robots` present, title set                              |
| 4   | Confirm `account` + `orders/[orderNumber]` are auth-gated (307 today) and do not need metadata                                         | —                                                                                    | Recorded: they redirect before rendering; nothing to set |
| 5   | Add the route table assertion                                                                                                          | `tests/unit/seo.test.ts`                                                             | No public route resolves to the layout default           |

## 6. Step evaluation against §1

- Step 2 alone fixes "shared title" but **not** "no canonical" — the canonical
  comes from `buildPageMetadata`, which is why step 1 precedes it.
- Step 3 is the only step that makes auth/cart _deliberate_; without it the
  routes stay disallowed-but-indexable-if-linked.
- Step 4 is a non-step made explicit: `account` and `orders` 307 to `/login`
  before any HTML, so metadata there is dead code. Recording it prevents a
  future reviewer "fixing" it.
- Step 5 is what stops the class recurring when a new legal page is added.

## 7. Edge cases

| Case                                | Handling                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Bundle unavailable (DB down)        | `getLegalBundle` already falls back to draft defaults; metadata must use the fallback title, not throw |
| Document missing from the pack      | Same fallback; title is the document key's human label                                                 |
| Draft document                      | Real title, no published-date claim (ISS-234 owns the rest)                                            |
| `es-MX` copy missing for a document | The bundle is per-locale; a missing locale must fall back to the default locale, not emit `undefined`  |
| New legal page added later          | Step 5's table fails until it is listed                                                                |
| Legal page not in the sitemap       | Must stay in the sitemap — they are indexable; assert count stays 28→28                                |

## 8. Test plan

| Level | File                                      | Asserts                                                                                        |
| ----- | ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Unit  | `tests/unit/seo.test.ts` (extend)         | `buildLegalMetadata` shape; route table: every public route returns a non-default title        |
| Unit  | `tests/unit/seo.test.ts`                  | `noindex` present on cart/login/register                                                       |
| E2E   | `tests/e2e/seo-metadata.spec.ts` (extend) | `/en/terms`, `/es-MX/terms` real titles + canonical + hreflang; sitemap still contains all six |

## 9. Rollback

Metadata-only, no schema. Revert returns the layout default; nothing else reads
these exports.

## 10. Acceptance criteria

- `AC-01` No public route returns `<title>Commerce Starter</title>`.
- `AC-02` Each legal page has a document-specific title and description, a
  canonical, and exactly 3 hreflang entries, in **both** locales.
- `AC-03` Legal titles/descriptions are read from the resolved bundle
  (`legal_documents`), **not** duplicated into `messages/*.json`.
- `AC-04` `cart`, `login`, `register` set `robots: { index: false, follow: false }`.
- `AC-05` The six legal pages remain in `/sitemap.xml` (URL count unchanged).
- `AC-06` With the database unavailable, legal metadata still renders the
  fallback title and does not throw.

## 11. Review outcome

The adversarial pass corrected two things, one of them material:

1. **The plan originally proposed new `messages/*.json` keys for legal titles.**
   Checking `src/infrastructure/db/schema.ts:143` showed `legal_documents`
   already stores `title`/`summary` per locale. The original design would have
   created a second source of truth for legal wording — a direct ADR-032
   violation. AC-03 now forbids it in writing.
2. **The `account`/`orders` routes were listed as "needs metadata".** They 307
   before rendering, so the work would have been dead code. Step 4 records the
   non-work explicitly so it is not "fixed" later.
