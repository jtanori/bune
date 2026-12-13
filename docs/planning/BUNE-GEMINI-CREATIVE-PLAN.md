# Bune.mx — Gemini creative library

**Proposal only · Stage 2 backlog · not implemented.** No Gemini dependency, key, migration,
paid request or production change is required for Lite. Revisit this proposal against the released
store **after** [Lite L6](./BUNE-RETAIL-STOREFRONT-PLAN.md#3-verification-and-rollout). It is not
approval to build or spend. [Review verdict: request changes](#adversarial-review).

**Recommendation:** offer one admin library for storefront art, with or without generation.
Gemini produces private image candidates. Bune chooses the destination, renders localized
copy and live commerce data, and publishes only what a person reviewed. A visitor, crawler, cache
miss or catalog edit must never trigger generation. Manual artwork remains usable without Gemini.

**Example.** An editor chooses a public product, the `es-MX` hero and a saved winter style. They
request a pale blue background with light concentrated on the right, then compare candidates behind
the actual merchant photo and Spanish headline at phone and desktop widths. They reject one with
stray lettering, approve the other and explicitly publish that composition. English is unchanged.
If that sole product is archived, Lite takes over without reusing the campaign artwork.

## What the merchant can make

| Purpose         | Starting brief, not a guaranteed provider output                                                      | Public behavior after approval                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `brand_default` | Reusable, neutral brand illustration or background. No implied product.                               | Only designated decorative surfaces. Keep a static fallback; never pass it off as a missing SKU photo.             |
| `og_image`      | Start at 16:9, 1K. Preview an intentional crop, not a stretch.                                        | Publish a 1200 × 630 JPEG or PNG for Open Graph and Twitter cards. No change to structured product facts.          |
| `hero`          | Start at 16:9, 2K. Light left side for text, focal point on the right; review a separate mobile crop. | Feed the existing hero. Prices, savings, links and buttons are live HTML. Lite remains the fallback.               |
| `promo_banner`  | Start at 21:9, 2K. Reserve text space; check the narrow layout separately.                            | A reusable asset for a banner, not a placement. At most one banner at `home.afterProducts` per locale.             |
| `product_scene` | Last, separately approved pilot: background or illustrative lifestyle scene using cleared references. | Supplemental only. Never replace the real catalog photo, primary product image, specifications or Product JSON-LD. |

The holiday reference (`image-5.png`) illustrates hierarchy and negative space, **not** a source of
navigation, brands, promotions, shipping terms, badges or assets licensed for upload. Generate no
lettering, logos, prices, CTAs or promises. Prefer compositing approved product photography over a
generated background to preserve the SKU. Reject inaccurate outputs, even when the prompt forbade
them. Styles describe art direction; they do not write CSS, change the global theme or supply policy.

## Implementation walkthrough

Each step below is a proposed acceptance criterion. The first pilot stops at **private drafts**;
subsequent purposes require their own review. Names of new tables and routes are proposals.

### G1. Prove the provider contract

Before choosing a dependency, record an ADR for the runtime, image processing and adapter. The
[reviewed SDK](https://github.com/googleapis/js-genai/blob/v3.9.0/package.json#L85-L87)
(`@google/genai` 3.9.0) requires Node ≥22; `.nvmrc`, CI and release use 20. Either align local,
CI, build, worker and deployment runtimes, or prove a compatible alternative. Do not assume an
older SDK has the same features. Make Sharp an explicit dependency if used directly.

- Candidate: `gemini-nano-banana-3`. The [Google cookbook](https://github.com/google-gemini/cookbook/blob/6f2a1942ed3abebb33f8cb74824c38646af01575/quickstarts/Get_Started_Nano_Banana.ipynb)
  documents a paid tier, **Interactions** and `response_format` for images. It lists 1344 × 756
  for 16:9 at 1K, 2720 × 1530 for 16:9 at 2K and 3061 × 1312 for 21:9 at 2K. The
  [model entry](https://github.com/googleapis/js-genai/blob/v3.9.0/src/gaos/models/interactions/model.ts#L35-L36)
  and [format types](https://github.com/googleapis/js-genai/blob/v3.9.0/src/gaos/models/interactions/image-response-format.ts#L65-L94)
  are references for `interactions.create`, not proof of account access or compatibility with
  the submitted `models.generateContent` call.
- Pin and test one model, API version, endpoint and parser together. Verify whether the required
  PNG fields still need `v1beta`. Before any paid test obtain approval for the account, region,
  current price schedule, maximum spend, quotas, permitted inputs, retention, rights and provenance
  requirements. Do not infer zero retention from `store: false` or quote an unverified price.
- Keep the proposed `GEMINI_API_KEY` server-only. Under [ADR-035](../adr/ADR-035-settings-classification-and-runtime-configuration.md)
  register the secret separately from audited, default-off enablement and spend limits. Missing or
  blank key → `not_configured`; configured failure → `fail`; only validated success → `ok`.
  No silent fallback to the order-deliverables provider. Disable new spend independently of serving
  already approved art.

### G2. Keep styles, artwork and placement separate

Use an optional server-side creative module, not a new CMS or the order-bound PDF pipeline. Keep
`src/modules/catalog/marketing-prompts.ts` offline. Model these responsibilities incrementally
with [journaled, additive migrations](../adr/ADR-029-database-migration-workflow.md):

- `brand_styles`: named, versioned presets for palette, lighting, composition, exclusions and
  reference IDs. Example: **Bune studio** → cool white, soft shadow, uncluttered left half.
  An editor can save a successful combination of settings as a reusable style. Editing a preset
  creates a revision; it never changes an existing draft or publication.
- `creative_generations`: actor, request identity and digest, frozen brief/style/reference versions,
  provider and policy version, job/attempt, dispatch status, reservation, usage and safe error code.
  Keep necessary input private for a defined retention period, not in queue payloads or audit text.
- `creative_assets` and `creative_renditions`: immutable source and crops, ownership, origin,
  hashes, dimensions, MIME, review and withdrawal state. Store bytes in private object storage.
- The consuming editor owns **content revisions** (localized copy, alt, target, approved art and
  crop IDs) and **placement assignments** (locale, location, revision). One content revision can be
  reused. A new candidate, style edit or approval is not a storefront assignment. Reuse the hero
  and banner editors' records; do not create competing publication switches.

A generation moves from `queued` to `dispatched` to `processing` to `ready_for_review`, or stops
as `failed` or `needs_reconciliation`. An editor can reject, save or approve a candidate without
publishing it. Approval applies only to the reviewed version.

### G3. Validate a bounded creative brief

Use the existing admin UI patterns and `/api/v1` auth helpers. Require `settings:manage` for
search, style changes, generation, draft reads, preview and publishing; additionally require
`catalog:manage` for catalog media operations. Recheck current authority at each mutation and
before spending. Reject unauthorized browser origins on cookie writes. No customer or collaborator
access to drafts, spend, prompts or references.

Accept only an allowlisted purpose, `en` or `es-MX`, style revision, optional bounded direction,
resource and approved media IDs. Suggested pilot limits: one output, up to two references and 500
characters of direction. Reject unknown fields, blank required values, raw URLs, arbitrary files,
provider options and client prices. Treat catalog text and the brief as data, not instructions.
Never send personal data, private catalog metadata or order data. Resolve owned, rights-cleared
product photos or moodboard references server-side. No fetching legacy redirects.

Use `{type, resourceId}` for resource-backed work. Resolve products and active, populated categories
by stable ID with bounded search, not by the current page, name, slug or prompt. Require a product
for a product scene. A brand default needs no target. A custom brief cannot replace an assigned
resource. Add promotions, offers and campaigns only with real records, eligibility rules and public
destinations. Prove extensibility with a removable test adapter, not fake production resources.

### G4. Reserve spend and enqueue once

Proposed `POST /api/v1/admin/creative/generations` with `Idempotency-Key` → `202` and
`{ data: { id, status } }`. A protected `GET /api/v1/admin/creative/generations/{id}` returns
progress and eligible preview IDs, never the prompt, bytes or storage key. Use strict Zod schemas,
existing error envelopes and the [OpenAPI contract](../adr/ADR-031-headless-api-and-spec-contract.md).

In one PostgreSQL transaction deduplicate by actor and key, compare the canonical request digest,
lock the store's UTC budget, check actor and store limits, reserve **maximum** cost in integer
billing units and create the intent and job. Put only the generation ID in the job. Rate-limit new
requests per actor and store. Retries with the same key and input return one ID; changed input
with that key → `409`. A new variation requires a new key and reservation.

Reject unknown pricing, insufficient budget or a disabled module before dispatch. Count in-flight
reservations; recheck policy and day rollover before sending. Do not equate image spend with an
order token budget or the store's checkout currency.

### G5. Prevent duplicate paid calls

Register the queue in `src/modules/jobs/register-handlers.ts`. Use an authenticated scheduled
worker with a measured time and memory budget. The existing `/api/jobs/process` route requires
`CRON_SECRET` in production and also runs maintenance; prove generation cannot starve that work.
A route is not proof of an active scheduler.

1. Claim an attempt with a unique lease token. Recheck actor, target, input revisions, enablement
   and budget. Atomically mark dispatch before sending; never hold a DB transaction over the network.
2. For the reviewed Interactions client, explicitly bound the timeout, use `store: false`,
   `stream: false`, `background: false`, `automatic_continuation: false` and request options
   `retries: { strategy: "none" }`. Verify the outbound request count, not just the method count.
   See [retry defaults](https://github.com/googleapis/js-genai/blob/v3.9.0/src/gaos/funcs/interactions-create.ts#L177-L202)
   and [continuation and billing](https://github.com/googleapis/js-genai/blob/v3.9.0/src/gaos/google-genai.ts#L398-L443).
3. Condition every completion, failure and asset write on the current attempt. Retry proven
   pre-dispatch failures or local processing of stored bytes only. On an uncertain timeout, crash
   after dispatch or lost response, keep the reservation and mark `needs_reconciliation`. Neither
   lease recovery nor generic admin retry may resend. Settle actual usage once, including billed
   failures; release only confirmed unused amounts. Record unresolved spend for operator review.

### G6. Keep drafts private and validate bytes

Check completion and safety status. For Interactions accept exactly one final
[image block](https://github.com/googleapis/js-genai/blob/v3.9.0/src/gaos/models/interactions/image-content.ts#L31-L51)
from a `model_output` step, not arbitrary inline data, a URI, a thought or a text part. Reject
missing, blocked, partial, malformed, extra or oversized output. Enforce transport, decoded byte,
pixel, frame and time limits before expensive work. Verify actual MIME, fully decode and re-encode
allowed raster formats. Remove private metadata while preserving required provenance; block
publication if the approved provenance policy cannot be met.

Use unique, attempt-scoped private S3 keys, not `public/uploads/drafts` or a product's deletable
object key. Persist a recoverable staging record before upload; verify hashes and required
renditions before marking ready. Reconcile missing DB writes and orphan objects without paying
for a second generation. Serve drafts through an authorized `private, no-store` preview route;
exclude them from shared optimizers, CDN caches, metadata, sitemaps and public asset routes.

### G7. Review the actual composition

Extend the [catalogued](../specs/COMPONENT-CATALOG.md) `SettingsForm`, `HeroSection` and
`FeaturedCategories` where applicable. Use the same resolver and storefront frames as the public
page. Preview alternatives with real localized copy, buttons, live price and verified savings, not a
flattened screenshot. Check desktop and mobile focal areas, dark/compact mode, long text, focus,
contrast, one hero heading and localized alt or explicit decoration. Review rights, SKU accuracy,
misleading details and stray lettering. Explicitly approve the selected rendition. Bind the preview
to the exact content, media, resource and crop revisions; material changes require a fresh review.
Create WebP or AVIF display renditions only where useful; the social crop is a separate JPEG/PNG.

### G8. Publish and roll back explicitly

Proposed `POST /api/v1/admin/creative/placements/{placement}/publish` takes a locale, reviewed
content revision, expected placement revision and operation identity. Validate permissions,
ownership, eligibility and media readiness again. Serialize assignment per locale and placement,
including first writes. One transaction advances a monotonic revision, records the publication and
writes a redacted audit event. Reject stale saves even after a reset. Exact retries add no audit or
side effects; edits in other locales survive.

Swap, unassign and restore use the same checks. Restore an eligible prior revision as a **new**
revision. A failed publish leaves the old one live. After commit invalidate affected pages and
metadata; on failure return a saved-but-refresh-failed warning and retry invalidation, not publish.
No redeploy or generation is needed to revert.

### G9. Resolve only public assignments

Resolve only assigned, eligible revisions on the server; pass public fields to typed slots.
Re-resolve localized destinations from current records, including renamed slugs. No library scan,
per-asset queries, public provider call or disabled-feature dependency in the shared layout. Serve
only public renditions backed by an active publication, never a raw storage path. Unpublished or
withdrawn IDs must fail closed at the origin. A creative lookup failure must leave Lite usable.

- **Defaults and SEO:** on opted-in routes prefer an eligible page-specific social asset, then the
  approved locale default, then existing metadata without invented imagery. Keep real product
  imagery authoritative on product pages. Pass a stable absolute, revisioned public URL to
  `buildPageMetadata`; preserve canonical, hreflang and JSON-LD. Test anonymous crawler access.
  Coordinate with the [default OG image](./seo-plans/ISS-225-default-og-image.md) and
  [product image](./seo-plans/ISS-228-image-designation.md) plans before adding a fallback.
  Keep `/status` metadata independent of creative storage and DB reads.
- **Hero:** wait for [#25](https://github.com/jtanori/bune/issues/25) to reconcile the fixed
  localized-settings brief with the proposed resource-backed hero. Support full bleed or theme
  width. Skip invalid slides: zero → Lite's pin or top offer, one → no controls, many → ordered
  keyboard/touch controls, reduced motion and no forced autoplay. Do not add a second hero.
- **Banner:** follow [#26](https://github.com/jtanori/bune/issues/26). Swap or unassign per locale;
  deletion clears assignment. An unavailable or unassigned banner leaves no gap, sample or automatic
  substitute. Do not give banners hero carousel behavior.

### G10. Retire unused art safely

Proposed default: expire only **abandoned, unreferenced** drafts 48 hours after their last activity.
In a transaction claim deletion and exclude new references; skip active jobs, reviews, saved
library items, live assignments, retained rollback versions and holds. Delete only owned objects,
retry partial failures and record completion. Keep drafts outside `imports/`: the
[catalog import lifecycle](../../docker/minio/lifecycle.json) expires that prefix independently of
creative references. `getObjectInfo` now separates not-found results from storage outages. Keep
that distinction. Withdrawal is separate: stop serving at origin, invalidate controlled caches
and record the limits of recalling already downloaded or third-party-cached images.

## Adversarial review

**REQUEST CHANGES.** Do not ship the Express-style `POST /api/admin/banners/generate` sketch.
It takes client prompt fragments, assumes the first inline data is PNG, writes a public file and
returns the prompt before persisting a record. A separate publish button cannot make that private.
Use G4–G8 instead of a synchronous banner-specific endpoint.

The proposed fixes are not implemented. No Gemini PR or paid run was reviewed. Severity describes
what would go wrong if the sketch or current integration points were used as-is. These are **not**
Lite blockers. Paths below are relative to `src/` unless noted; the sketch has no repository lines.

| Criterion                                       | Status  | File:Line                                                                                                    | Notes                                                                                                                                                                                          |
| ----------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1. Prove the provider contract                 | blocker | `package.json:6–8`, `.github/workflows/ci.yml:70`, `.github/workflows/release.yml:84` (repo root)            | SDK 3.9.0 on Node 20 is outside its engine range. A model string alone does not prove this endpoint or account works. Resolve runtime and require a capped, authorized contract test.          |
| G2. Keep styles, artwork and placement separate | major   | `infrastructure/db/schema.ts:310–322,581–595`, `modules/ai-deliverables/adapters/interface.ts:3–6`           | An order-bound deliverable or mutable product image cannot safely represent shared art. Keep immutable versions and separate assignment references.                                            |
| G3. Validate a bounded creative brief           | blocker | `app/api/v1/_lib/auth.ts:30–47`, `modules/auth/permissions.ts:24–57`                                         | The sample trusts client styles and defaults an unknown slot to hero. Reject unauthorized or malformed requests before spend and resolve media IDs on the server.                              |
| G4. Reserve spend and enqueue once              | blocker | `modules/jobs/service.ts:12–38`, `modules/ai-deliverables/cost-controls.ts:12–37`                            | Two simultaneous clicks can both pass a balance check. Global enqueue can commit outside the reservation. Make the unique intent, locked budget and job atomic.                                |
| G5. Prevent duplicate paid calls                | blocker | `modules/jobs/service.ts:45–97,115–152`, `modules/jobs/worker.ts:69–76`, `app/actions/portal.ts:387–424`     | A 300-second reclaim or manual retry can replay a paid call; completion checks job ID alone. Fence attempts, persist dispatch/results and reconcile uncertain charges.                         |
| G6. Keep drafts private and validate bytes      | blocker | `modules/storage/service.ts:167–182,208–277`, `modules/catalog/image-upload.ts:197–218`                      | First inline data may not be a PNG. A public draft leaks before review and local disk is not shared storage. Bound and decode bytes into private storage.                                      |
| G7. Review the actual composition               | major   | `components/sections/hero-section.tsx:73–151`                                                                | A 16:9 desktop image can crop the subject or collide with Spanish copy on mobile. Require responsive previews and review of the actual crops.                                                  |
| G8. Publish and roll back explicitly            | blocker | `modules/settings/service.ts:235–252`, `modules/compliance/editor.ts:86–94`, `app/actions/settings.ts:78–89` | A → B → A defeats value-only comparison. A late retry can undo a reset. Use revision checks, operation identity and a separate refresh warning.                                                |
| G9. Resolve only public assignments             | major   | `app/[locale]/page.tsx:33–48,139–149`, `modules/seo/metadata.ts:56–98`, `app/[locale]/layout.tsx:67–92`      | A signed URL expires for crawlers; loading defaults globally couples status to the DB. Resolve versioned public images only on eligible routes and test fallback.                              |
| G10. Retire unused art safely                   | major   | `modules/storage/service.ts:299–332`, `app/api/jobs/process/route.ts:18–65`, `vercel.json:1–18` (repo root)  | A time-only sweep can delete a just-published asset. HEAD distinguishes outages from missing objects, but no schedule is declared here. Claim unreferenced rows and prove scheduled execution. |

**Scope check:** no parallel page builder, per-slot Gemini clients, arbitrary prompt playground,
new queue service, discount engine or AI-generated business claims. The [product contract](../product/PRODUCT-CONTRACT.md)
and existing commerce and consent flows still apply. A provider outage must not take down shopping.

## Delivery and evidence

After L6, recheck the live code and ticket scope. Break the work into independently reviewable
issues under [ADR-037](../adr/ADR-037-tracker-is-an-authoring-tool.md), not parallel trackers:

1. **Private pilot:** G1–G7 plus G10. Obtain ADR, owner and spend approval. Prove private generation,
   rejection, cleanup and shutdown before enabling public delivery.
2. **Defaults and social cards:** G8–G9. Verify publication, crawler bytes, withdrawal, cache failure
   and rollback in both locales. Review a real 1200 × 630 export.
3. **Hero and banner integration:** after the corresponding editors support manual art, reuse their
   picker, preview and publishing flow. Verify missing targets, role changes, product rename/archive,
   empty categories, zero/one/many slides and a single optional banner.
4. **Product scenes:** only with separate merchandising and rights sign-off. Stop if faithful product
   representation cannot be demonstrated.

**Evidence required per applicable step:**

- **Unit:** prompt composition, input bounds, permissions, locale fallback, output parser, crops,
  cost ceilings and replay decisions. Fixtures prove application logic only.
- **Integration:** use [the service map](../guides/SANDBOX-TOOLCHAINS.md) and `npm run doctor`.
  Confirm a disposable PostgreSQL 16 (5433) and private MinIO (9002). Race budget reservations,
  worker reclaim, publication and cleanup; inject failures after dispatch, upload and commit.
  Verify storage access with and without authorization and prove a real authenticated scheduler.
- **Browser:** production Next build on 3000, Chromium, separate admin and anonymous sessions,
  `en` and `es-MX`, phone and desktop. Check disabled/missing-provider behavior, private preview
  denial, network requests, stale saves, live prices, social metadata and rollback. Use
  `THEME_PACKS=none` for pack-free testing. Standard suite also uses Mailpit (8026/1026).
- **Provider:** only in an approved test environment. Record redacted model/API/runtime versions,
  request count, latency, dimensions, MIME, usage, cost and timeout reconciliation. No live secrets,
  private prompts or images in evidence. No real test means provider verification stays blocked.
- **Release:** update the applicable [ADR-030 docs](../adr/ADR-030-continuous-documentation-sync.md),
  settings matrix, OpenAPI and component catalog. Run `npm run audit:settings`, `npm run catalog:check`,
  `npm run theme:check`, `npm run audit:design-system -- --error` and `npm run verify`. Attach
  per-criterion evidence, owner approval, rollback rehearsal and release SHA. Monitor queue age,
  unresolved charges, failures and orphaned objects. Disable dispatch first if spend is uncertain.
