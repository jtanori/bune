# Thanatos-Inspired Storefront + AI Readings — First-Release Implementation Plan

**Status:** Proposed plan; no implementation started.
**Related analysis:** [`THANATOS-THEME-INTEGRATION-ANALYSIS.md`](./THANATOS-THEME-INTEGRATION-ANALYSIS.md)
**Planning principle:** supplied captures are the approved visual targets; the theme pack should recreate as much of their design as the stack allows. Do not create one application route per captured filename. This brief explicitly scopes a bespoke landing composition and product-specific onboarding/reading flow as exceptions to the usual reuse-first approach; they still use stack-owned routes, auth, checkout, privacy, domain services and authorization. The captures do not authorize other routes or capabilities by implication. The stack wins.

## 1. Goal

Apply the approved warm editorial design to the Commerce Starter and make the core customer journey real:

1. A visitor discovers a reading on the landing page or in the store.
2. The visitor chooses a reading type and supplies the required details through onboarding.
3. The visitor can request a useful, basic **AI-generated free reading** with a clear teaser/cliffhanger and an upgrade path.
4. The visitor can purchase a **one-time digital reading product** and receive the full AI-generated reading.
5. A customer can book a session using the existing booking capability.

The first release must make the three highest-value visual surfaces—**landing page, product catalog, and product detail page**—look like the approved design while keeping real catalog, cart, checkout, account, consent, and booking behavior.

## 2. Scope boundaries

### Included in this plan

- New selectable Thanatos-inspired theme preset and a small storefront theme pack.
- Recomposition/styling of current landing, catalog, PDP, auth/account and legal surfaces.
- A first-release reading intake and async AI generation path for a free teaser and a purchased full reading.
- A typed link between a digital product and the generation profile it sells.
- Secure ownership and delivery, account listing, failure/retry states, cost/rate controls, consent, privacy/export/deletion and retention updates.
- Reuse of the booking product/PDP and booking availability flow. A dedicated booking route is conditional on the agreed journey.

### Explicitly out of scope for the first release

- Recurring subscriptions, automatic renewals, cancellations, subscription entitlements, credit balances or credit redemption. A one-time digital product is not a subscription.
- A verified reviews/rating system, bestseller/rating sorting, or synthetic “verified” review data.
- A deterministic ephemeris or astrology calculation engine. The proposed product promise is AI-generated readings from user-submitted details. Do not claim verified planetary positions or objective prediction.
- Creating one application route per capture. Every supplied page remains an approved visual reference and belongs in the coverage matrix; the first-release implementation priority is the landing, catalog, PDP and explicitly scoped onboarding flow. Other page families may be visually deferred with recorded status, but their presence in the reference set does not create route or feature requirements.
- Copying the static HTML, its Tailwind build output, embedded base64 images, copy, prices, legal language, or tenant identity into the application.

## 3. Current-state facts this plan relies on

- `src/themes/*` already supports generated token presets, light/dark/system modes, density, 14 typed storefront slots and 10 CommerceScreen contracts. The landing page already has hero, featured products/categories, trust, story, FAQ and newsletter regions. The home, catalog and PDP routes already use `CommerceScreen`; the storefront shell uses typed slots.
- The catalog already supports search, category, stock, attribute facets and pagination. Its current sort contract is featured/newest and price ascending/descending. The PDP supports physical/digital/booking products, variants, sale-price display, product options, cart and the booking picker.
- Checkout, order confirmation, account, legal pages, consent and the booking service already exist. Preserve their route/action and server-side authority.
- The catalog model already has `productType`, public `attributes`, internal `metadata`, variants and purchase-time options. `product_options` supports select/checkbox/text, with text capped at 200 characters; its order snapshot is not a suitable home for an entire birth profile.
- AI deliverables already use a queue, provider adapters, Zod output validation, budget controls, PDF rendering, object storage and authenticated downloads. Today the generation payload is generic and order-bound. The prompt has product title/SKU and short notes, not reading type or structured intake. Existing idempotency is effectively one generation per order, and provider failure can result in deterministic fallback content.
- The supplied `crear-carta.html` shows **step 1 of 4 only**, with a name field and a Solar Revolution label. The current sign-up form is not birth-reading onboarding. The remaining reference steps do not define an implementable input contract.
- The product schema has no subscription lifecycle. Do not treat a “Pro plan” card in the mockup as evidence that recurring billing is implemented.

## 4. Product decisions and recommended v1 defaults

These defaults make the technical plan concrete. Confirm them before implementation; anything not confirmed is a scope gate, not something to infer from the HTML.

| Decision | Recommended v1 default | Why |
|---|---|---|
| Reading types | Start with the types explicitly needed for launch; model them as a closed enum such as `natal`, `solar_return`, `lunar_return`, `synastry`. | Prevents arbitrary prompt selection and makes validation/testing finite. Do not claim every type is ready merely because there is a product mockup. |
| Intake fields | Approve a field matrix per reading type before writing the wizard. Collect only fields the prompt actually uses. The HTML is not the specification for steps 2–4. | Avoids collecting unnecessary personal data and avoids guessing. |
| Account requirement | Require an account before a free request is persisted/generated; allow the visitor to browse first and return to the request after sign-up/login. | Existing account/download/privacy flows are user-scoped; this reduces anonymous abuse and supports reading history. Revisit if conversion testing shows guest free readings are essential. |
| Free/paid behavior | `free_teaser` generates a distinct, useful short reading; purchase creates a separate `full` generation. Never overwrite or silently mutate the free deliverable. | Makes the upgrade promise explicit and keeps audit/history unambiguous. |
| Paid offer | Sell each full reading as a one-time `digital` product/variant. “Plan” means a one-time bundle only if its included deliverables are listed and purchased once; do not label it a subscription. | Existing cart/checkout/orders support one-time products. Recurrence/credits do not exist. |
| Generation truthfulness | An astrology reading is marked generated only after a real configured LLM response passes schema validation. Provider failure yields pending/retry/failure, not a deterministic template disguised as AI. | Matches “all readings AI-generated.” Existing generic fallback can remain for other products if desired, but not for reading requests. |
| AI claims | Describe output as reflective, AI-generated content—not a verified astronomical calculation or prediction. | A model-only approach cannot substantiate exact planetary positions. No engine is included in this release. |
| Booking entry | Use the existing booking PDP/slot selection first. Add a direct `/booking` route only if the customer flow requires booking without navigating a product detail page. | Avoids duplicate booking behavior. |
| Reviews | None required at launch. | Prevents fake social proof and avoids expanding the domain unnecessarily. |

### 4.1 New-feature evaluation and ownership gate

The theme is presentation work. The Thanatos product brief separately and explicitly scopes a reading intake plus free and paid AI-generated deliverables, so those are genuine feature candidates for evaluation—not functionality inferred from static HTML. Before implementation, decide for each whether to reuse current services, propose a reusable upstream feature, or approve a downstream-only extension at downstream risk. Upstream decides whether/how shared support is provided. For every promoted feature, the evaluation record must state the user problem, minimum v1 behavior, current-stack reuse/gap, data/API/state contract, authorization/privacy/retention, integrations/cost/failure handling, acceptance tests, operations owner and rollout/rollback.

| Feature candidate | Existing stack fit / gap | Evaluation detail before implementation | Decision boundary |
|---|---|---|---|
| **Reading intake and onboarding** | Registration exists, and the design shows step 1 of 4 only. No reading-type-specific intake schema or completed wizard exists. | Approve reading types and field matrix; define required/optional inputs, normalization, validation, localization, missing/unknown values, prompt purpose, account/session handoff, saved-draft rules and completion/abandon behavior. Review sensitive data, consent, minimization, export/deletion and retention. Decide whether the bespoke UI is a theme-specific custom composition, a reusable upstream onboarding capability, or downstream code. | Explicitly named in this product brief, but steps/fields are not authorized by the HTML. No wizard implementation until product owner approves schema and stack ownership. |
| **Typed reading request and product profile** | AI deliverables exist but are generic/order-bound, with short notes/product data rather than typed reading profile/intake. Product `metadata` is not a safe prompt contract. | Define request aggregate and state machine; product-to-profile binding; allowlisted reading type/tier/prompt/output versions; idempotency identity; queue payload; failure/retry classification; admin visibility; migration and backward compatibility. Keep prompt text in reviewed code, not user/admin free text. | Evaluate whether reusable request/profile contracts belong upstream. A downstream schema or worker must document upstream-merge/compatibility risk and an owner. |
| **Free orderless teaser** | Current deliverable pipeline is order-bound; no free orderless reading-request flow exists. | Validate business purpose and eligibility; account requirement vs guest; rate limits and abuse controls; per-user/global LLM cost budgets; consent; idempotency/replay; teaser value/length and upgrade CTA; failure/retry/support path; whether artifact has a paid-order parent or request owner; export/deletion/retention. | Explicitly scoped product capability, not in theme pack. No fabricated zero-price order. Feature gate is cost/abuse/privacy model plus approved teaser contract. |
| **Paid full reading from verified order line** | One-time digital products, cart/checkout/payments/orders and generic order-bound deliverables exist. Reading type/profile is not bound to a paid line; current idempotency granularity may be order-wide. | Define intake-to-checkout handoff without client-trusted price/profile/PII; confirm paid state/webhook authority; per-order-item idempotency and multi-reading carts; cancellations/refunds/partial payments; prompt/profile snapshot; ownership checks; provider and payment replay; generation cost attribution; no full-result leakage pre-payment. | Product brief explicitly requests one-time paid output. Reuse existing checkout; any schema/worker extension needs upstream decision or documented downstream ownership and failure/reconciliation plan. No subscription behavior. |
| **Reading artifact/account delivery and privacy lifecycle** | Private storage/download and account deliverable views exist, but generated deliverables are tied to orders. Account export, deletion and retention services already exist. | Compare a separate request parent vs nullable order parent; enforce valid ownership for both free/paid artifacts; authorize reader/download/retry; include request/intake in privacy export/deletion/retention and legal holds; handle deletion while job runs; avoid PII in logs/audit; migrate old order-bound artifacts safely. | Feature is required only if the chosen free/paid behavior needs orderless artifacts. Do not alter existing deliverable contract until migration, authorization and privacy review passes. |
| **Reviews, ratings, subscription/credits** | No verified review data model or subscription lifecycle/credit ledger is established. | For reviews: assess verification, moderation, source of truth, aggregation and abuse/privacy. For subscriptions: assess recurring billing, provider webhooks, entitlements, cancellation/renewal, refunds, accounting and Mexico compliance. Separate one-time bundles from subscriptions. | Later candidates, not v1. Static stars/plan cards are visual evidence only; evaluate upstream only if separately prioritized. |
| **Booking entry** | Existing booking PDP, availability, reservation/payment, collaborator and account session paths exist. | Confirm current booking product/PDP is the entry point; only evaluate a new route if the product journey explicitly requires it. Verify availability, cancellation and meeting link remain service-backed. | Prefer reuse. `asistencia.html` or another capture name alone does not justify a route or new assistance domain. |

**Feature decision record:** for each row promoted beyond `reuse current`, record `upstream proposal` with an upstream decision/issue, or `downstream implementation` with a named owner and explicit downstream risk acceptance. Unapproved candidates remain deferred; the visual pack cannot implement them implicitly.

## 5. Target customer journeys

### 5.1 Free reading

1. Visitor selects a reading type from the landing page or catalog.
2. Product/intake screen explains required information, AI use, reflective/non-predictive limitations, privacy, and account requirement.
3. Visitor signs in/registers if needed, then returns to the selected reading type.
4. Wizard validates each step client-side for usability and again on the server. It shows progress, back/edit, save/error states, and a final review/consent step.
5. Server creates one idempotent `free_teaser` reading request scoped to the signed-in user, records the consent receipt/version, applies free-rate and LLM-cost limits, and enqueues the job.
6. UI shows queued/generating, then the teaser in HTML with a download where appropriate. The teaser gives real value and a clear CTA to purchase the full reading for the same reading type.
7. The account reading list shows the teaser and its state. A failed/provider-unavailable request can be retried without creating duplicate charges or unbounded jobs.

### 5.2 Purchased full reading

1. Product page shows a normal digital product: accurate description, one-time price/currency, variant if needed, availability, and add-to-cart. It does not promise recurring access.
2. The intake profile is bound to the purchase intent/request, not trusted from a later client-supplied product ID. The final approach must survive sign-in and checkout redirects without losing or exposing the submitted data.
3. Existing cart and checkout validate the selected product and price. Existing required legal consent and server-side checkout/payment rules remain unchanged.
4. Only the verified paid-order transition creates/enqueues the full reading request. The request is linked to the exact order line/product config and the approved intake snapshot. A failed or duplicate payment webhook does not produce duplicate generation.
5. The worker builds a reading-type/tier/language-specific prompt, validates the structured AI response, renders the reader/PDF, stores it privately, and marks the request complete. If the provider is unavailable or the result fails schema validation, it follows bounded retry/failure handling and is never shown as a completed AI reading.
6. The customer sees generation status and the full reading in the account/order surface. Existing secure download authorization is reused/extended; raw object keys and prompt inputs are never exposed.

### 5.3 Booking

The visitor reaches an existing booking product/PDP or the approved direct booking route, selects an actual available slot, and proceeds through the existing reservation/payment path. The visual page may be simplified to match the reference, but it must not invent availability or bypass booking/payment services.

## 6. Proposed implementation architecture

### 6.1 Theme and storefront composition

**The visual system needs its own approved handoff before coding.** The current notes identify the aesthetic and several source colors, but are not yet a complete graphic specification. Follow [`THEME-REFERENCE-WORKFLOW.md`](../guides/THEME-REFERENCE-WORKFLOW.md) and copy [`THEME-VISUAL-SPEC-TEMPLATE.md`](../templates/THEME-VISUAL-SPEC-TEMPLATE.md) to `docs/planning/THANATOS-VISUAL-SPEC.md` before implementing the preset. It must record:

- A page/region inventory: shared header/footer, landing hero/sections, catalog filters/cards, PDP gallery/buy box, forms/auth/account, legal layout, booking, cookie/consent surfaces. Mark which of the 18 captures are repeated variants of the same template.
- A token extraction/mapping table with source value/evidence, semantic role, current Commerce token, proposed value, dark-mode value, contrast requirement, and any gap. Include surfaces, foregrounds, action/brand/accent, borders, focus, status, type families/weights/sizes/line-height/tracking, spacing/rhythm, container/gutter/header dimensions, radii, borders, elevations/shadows, motion/easing, density and z-index.
- Typography evidence: actual family/weight assets found (or explicitly not found), where each family is used, fallback stacks, and license/source for any font file. The HTML declares Inter/Fraunces but the attachment has no font binaries. Identify any required scale beyond the existing 6xl size or weight beyond regular/medium/semibold/bold before changing the token contract.
- Layout and responsive rules at named viewports: content widths, gutters, header height/menu behavior, grid columns/gaps, image aspect/crop, section rhythm, breakpoints, stacking order and mobile navigation. Verify against browser screenshots of the supplied captures; do not infer mobile behavior from desktop markup alone.
- Component recipes/state matrix: default, hover, focus-visible, selected, disabled, loading, validation error, empty and reduced-motion behavior for the key controls/cards/accordions/dialogs. Identify existing component/slot reuse versus truly missing regions.
- An asset register for the embedded images/illustrations/logos: source filename/occurrence, intended usage/crop, alt text, dimensions, optimized output format/size, rights/approved replacement, and whether it should enter public assets or object storage. Do not commit the original multi-megabyte HTML/data-URI captures.
- Known source/runtime gaps: source HTML uses compiled utility CSS from a different build; capture-only dev index/navigation, unavailable states, and any interactions that cannot be verified. Separate observed facts from visual assumptions and get design approval on unresolved items.

#### Repeatable visual extraction and comparison procedure

1. **Inventory and prioritize references.** Use the attachment manifest to list every capture and include each in the visual coverage matrix, grouped into shared page families. Prioritize landing, catalog, PDP and the explicitly scoped onboarding composition for first-release visual implementation; retain the remaining captures as approved visual targets with clear status/deviation notes. Their inclusion does not create one route or feature per file.
2. **Render the references consistently.** Serve copies of the supplied static HTML locally and capture each selected page at fixed viewports: desktop `1440×900`, tablet `768×1024`, and mobile `390×844`. Use the same browser engine/device scale, disable animation for baseline captures, and record whether fonts actually loaded. The HTML embeds much of its CSS/images but may refer to missing local Next chunks; if a page needs those chunks to render, mark the screenshot/state unavailable instead of treating a broken capture as design truth. Do not assume the desktop capture proves mobile behavior.
3. **Measure computed results, not only class names.** In browser devtools/Playwright, inspect representative elements and record computed color/background, font family/weight/size/line-height/tracking, box dimensions, content width/gutter, spacing, grid columns/gaps, border/radius, shadow, sticky/header behavior, image dimensions/crop, and breakpoint changes. Record source filename, route, viewport, selector/region, measured result, and confidence for each observation.
4. **Build the asset and font inventory.** Extract image candidates from the inline data URIs only into a temporary working area; identify duplicates, dimensions, crops, role, alt text, rights/source and approved replacement. Inspect actual computed font/rendered family and search captures for available local font files. If only family names exist, record that the font itself is unavailable and get approval for self-hosted licensed files or a fallback. Never ship source HTML, an unapproved logo, or a copied license-unclear image as theme output.
5. **Complete and review the design handoff.** Produce `docs/planning/THANATOS-VISUAL-SPEC.md` with screenshot index, extracted values, current-token mapping, proposed token values, unsupported-token gaps, light/dark decisions, responsive rules, component state recipes, asset/font register and explicit assumptions. Keep observed values distinct from design decisions; the reference has no trustworthy dark-mode evidence, so dark values require a separate reviewed design choice. Persist only a compact approved screenshot/asset package in the repo or approved design storage; do not rely on ephemeral `/tmp` attachments being available later.
6. **Implement and compare iteratively.** At M1, capture the Commerce Starter pages at the exact same viewport/browser settings. Put reference and implementation screenshots side-by-side and use an image overlay/difference view to locate large geometry/color/type/crop mismatches. Review differences manually—dynamic product content and missing reference fonts make raw pixel scores alone misleading. Log each material mismatch, fix tokens/components/assets, and repeat until the design reviewer accepts the selected states. Any unmatchable state/asset becomes a documented deviation, not a silent approximation.
7. **Cover states the captures do not show.** The baseline screenshots only prove the visible captured state. Use Playwright to capture theme implementation states (hover, focus-visible, selected, disabled, validation error, loading, empty, reduced-motion) and run functional tests for the real interactions. Mark reference comparisons for absent source states as “not comparable”; preserve the starter’s accessibility/security/legal behavior rather than inventing reference behavior.
8. **Define the fidelity sign-off.** Call the theme “visually matched” only after the design reviewer signs the screenshot matrix at target breakpoints, key assets/fonts are approved, semantic token/contrast checks pass, and documented deviations are accepted. Until then report “implemented, visual comparison pending” rather than “high fidelity.”

Then create a bundled theme preset, provisionally `thanatos-editorial`:

- Map the observed clay/terracotta to `brandPrimary`, gold to `brandAccent`, parchment/cream to page/card/elevated surfaces, espresso/ink to foregrounds, and warm line color to borders; use the approved spec as the final authority rather than this initial mapping.
- Supply a complete light and dark token set and pass all contrast gates. The reference only gives evidence for light mode; dark-mode values must be designed and approved, not mechanically inverted. Do not add ad hoc palette tokens just for the capture.
- Decide how to support the reference’s `font-weight: 300` display headings and any 7xl scale: either deliberately extend the shared token contract and all consumers or implement the look within the supported scale. Self-host licensed font files if Fraunces/Inter are required; otherwise use robust system fallbacks.
- Keep generated `themes.css` authoritative. Never paste the reference’s compiled CSS/utility output.
- Register the preset in the closed theme allowlist, preset catalog, activation map, and regenerate CSS. Set the selected theme through the existing server configuration/cookie system.

Use a `ThemePack` for targeted slot overrides, not a monolithic cloned site. Candidate slots: Header, Footer, HeroSection, FeaturedGrid, FeaturedCategories, TrustStrip, BrandStory, FaqPreview, NewsletterSection, ProductCard, PdpMediaGallery and, only if composition requires it, BookingSlotPicker. Extend typed navigation props/config if the reference link set differs. Avoid hard-coded tenant-specific navigation, prices or legal identity in a reusable theme component.

The landing route is already composed from these regions and is the first proof surface. The catalog route remains responsible for live filters, sort, pagination and empty states; PDP remains responsible for variants, product options, cart actions and booking behavior. Use screen overrides only where a materially different layout cannot be achieved by the existing slots and tokenized components. Migrate literal colors on changed routes because token changes cannot recolor hard-coded palette utilities.

### 6.2 Product/generation configuration

Use the normal product model for the commercial offer:

- `products.productType = "digital"` for a one-time generated reading.
- Variant SKU/price/currency remain the source of purchase price.
- Product descriptions and public attributes remain customer-facing; `metadata` remains internal/operational and is not a free-form prompt instruction.

Add a narrow, validated generation configuration to products (proposed dedicated typed JSONB column such as `generationConfig`, or equivalent separate table if settings need independent lifecycle):

```ts
{
  kind: "ai_reading",
  readingType: "natal" | "solar_return" | "lunar_return" | "synastry",
  promptProfile: "<allowlisted profile id>",
  promptVersion: "<version>",
  outputSchemaVersion: "<version>",
  outputTier: "full"
}
```

The exact TypeScript names are implementation details. Requirements:

- Zod schema at persistence/action/API boundaries; unknown keys/reading types/profile IDs rejected.
- Prompt text stays in reviewed code/profile files, not merchant-controlled product copy or arbitrary DB text.
- If admin product editors can configure these fields in v1, guard the editor/action with `catalog:manage` and offer only allowlisted reading types/profiles. Otherwise seed/configure them through the approved catalog setup path; do not create a hidden SKU-to-prompt convention.
- Public product APIs expose only safe display data, not internal prompts, provider data, intake payloads or operational metadata.

### 6.3 Reading request and artifact lifecycle

Add an explicit request aggregate rather than forcing personal intake into `product_options` or long-lived order snapshots.

Proposed `reading_requests` fields (final schema follows migration/PII review):

- `id`, required `userId`, `readingType`, `tier` (`free_teaser`/`full`), `status` (`queued`/`generating`/`completed`/`failed`), locale.
- Validated, versioned intake payload; input schema version; prompt profile/version; output schema version.
- `orderId` and `orderItemId` nullable for free requests and required for paid full requests; paid state is revalidated server-side against the paid order line and configured product.
- Explicit consent kind/version/timestamp and privacy notice version, as required by legal review.
- Idempotency key/request key, job reference, safe failure category, retry count/timestamps, created/completed timestamps.
- Avoid storing provider keys, raw prompts, duplicate customer PII or logs. Define retention and deletion behavior before enabling persistence.

**Artifact linkage:** extend the deliverable ownership model for reading requests instead of fabricating a zero-priced order. A likely path is to add nullable `readingRequestId` to `deliverables`, allow `orderId` to be nullable for request-owned free artifacts, and add database constraints/indexes so an artifact always has an authorized parent. Paid artifacts can reference both the order and request; free artifacts reference the request. Update all order joins, account lists, download APIs, API projections, admin lists, privacy export/deletion, and retention logic to handle both paths. Keep legacy paid deliverables working through an expand/backfill/contract migration.

A generation is idempotent per reading request/order line, not globally per order. This matters for a cart containing multiple reading products or a future bundle. Repeated payment webhooks must resolve to the existing request/job. Do not enqueue multiple costly model calls for the same request.

### 6.4 Intake, prompt assembly and AI output

- First approve an intake field matrix with product/domain owner for every launch reading type. The reference’s remaining wizard steps are not available, so do not invent mandatory questions. Mark fields required/optional and define validation, localization and when a reading type does not need a field.
- Use a discriminated Zod schema per reading type; apply bounds, normalization, allowlisted locale, input-size limits and server-side validation. Avoid sending freeform untrusted notes as instructions. Preserve the existing injection detection/data-wrapper hardening for any optional customer context.
- Build a prompt composer taking only validated request DTO + product generation profile + tier + locale. System prompts set instruction hierarchy and reflective/non-predictive framing. Reading-type profiles define content structure and what the model must not claim. Tier is an explicit enum, not a prompt string supplied by the browser.
- Define separate output schemas or a single versioned schema with explicit teaser/full sections. Required fields should support the actual HTML and PDF renderers. Validate before rendering and store the schema/prompt version with minimal operational metadata.
- For `free_teaser`, specify a bounded response length/token target, meaningful summary, one or two selected themes, and an honest continuation CTA. For `full`, define complete deliverable length/sections. Do not use an arbitrary truncation of the full text as the teaser.
- Make AI provider failure explicit for reading jobs. A deterministic fallback may not satisfy the product promise. Keep provider timeout, bounded attempts, budget reservation and cost attribution. Repeated retries use one request/job identity and never reset the cost/rate caps.
- Render accessible HTML in the app for immediate reading and optionally PDF from the same validated structured output. Preserve secure private storage and expiring authorized download URLs.

### 6.5 Identity, privacy, authorization and operations

- First release recommendation is authenticated free readings. Enforce owner access for view/retry/download; ignore caller-supplied user IDs. Paid access is additionally verified against the paid order line.
- Decide whether intake data can be deleted after generation while retaining the reading artifact. Add a concrete retention policy; do not leave birth details indefinitely in request JSON without an approved purpose.
- Include reading requests and any retained intake in the user data export and account deletion/anonymization workflow. Delete private files on deletion when policy permits; preserve only necessary financial/order records under existing retention rules.
- Record consent and notice versions without logging raw birth details. Ensure logs/audit rows contain identifiers, status, selected profile/version and counts only—not intake answers, full prompt, generated text, email, or provider secrets.
- Define free-request rate limits and cost caps distinct from purchase idempotency. Require CSRF/session protections already used by server actions; rate limit by account and optionally a privacy-preserving signal for repeated abuse.
- Admin support should see request ID, reading type/tier, status, safe error code, provider/model/cost metadata and order reference. Raw intake and full generated text should not be exposed to general admin lists.
- Review the consent language, privacy notice, retention, and AI disclosure with the existing compliance/legal process before production.

## 7. Workstreams and concrete tasks

### Workstream A — Theme foundation and approved visual system

1. Produce and review the visual spec described in §6.1. Extract styles from all captures, group repeated page templates, capture available reference views at desktop and mobile, record exact measurements/tokens and mark every assumption. The HTML/CSS class inventory is evidence, not a substitute for a reviewed visual spec.
2. Create a source-to-token matrix. Confirm which values map to existing semantic roles; list only true gaps (for example, 300 weight, 7xl display size, or an unsupported responsive/layout need). Decide whether to use current tokens or formally extend their shared contract before implementation.
3. Approve fonts and assets: identify actual font files/licensing or choose fallbacks; select/optimize approved images; document crops/aspect ratios and alt text. Confirm no external font/image origin conflicts with CSP.
4. Add the complete theme preset to `src/themes/presets.ts` or a pack module; update `BUNDLED_THEME_PRESETS`, `BUNDLED_THEME_OPTIONS`, `BUNDLED_THEME_PACKS`, types/activation as required; generate CSS.
5. Add any strictly necessary `font-face`/static assets and verify CSP. Optimize selected assets from the capture; do not load HTML as an iframe or keep giant data-URI copies.
6. Implement token-driven storefront slot overrides. Extend navigation configuration/contracts only if required; render current localized links, locale switch, cart count, account state and legal identity correctly.
7. Apply the theme to the landing page first, then catalog and PDP; then auth/account/legal, correcting palette-class debt only on touched surfaces unless scope expands.
8. Keep tenant brand, copy, product data, legal rules and catalog contents configurable/content-owned rather than embedded in the generic visual theme.

**Done when:** the visual spec has an approved token/asset/component inventory and a list of deviations from the capture; the new preset activates through the normal config/cookie path; theme CSS passes generation/contrast/size checks; target pages visibly use it; no raw reference CSS/classes or business logic are copied; responsive, reduced-motion and keyboard states pass.

### Workstream B — Reading product contract and intake

1. Product owner approves the launch reading types and field matrix. Review the full four-step onboarding design/source; the supplied HTML alone does not establish steps 2–4.
2. Define `ReadingType`, `ReadingTier`, input/output schema versions and allowlisted prompt profile IDs in a shared domain module.
3. Add typed product generation configuration, catalog create/edit validation and seed/admin configuration. Validate product is a supported digital reading product before generation.
4. Build a localized multi-step intake surface. Every field has labels, help/errors, keyboard support, back/forward behavior, progress, review step and mobile layout. Validate on server; do not trust client-selected type/tier/price.
5. Implement `reading_requests` schema/migration and service/action contracts, ownership rules, consent receipt, idempotency and status transitions. Do not put structured birth data into generic custom options or marketing notes.
6. Integrate privacy export, account deletion, retention, audit/no-PII logging, migrations, and admin safe-status visibility before production use.

**Done when:** supported reading types have approved input schemas; invalid/oversized/mismatched input is rejected; a reading request is safely persisted for an authenticated owner; duplicate submission does not create duplicate requests; export/deletion/retention tests cover it.

### Workstream C — Free AI teaser

1. Add an orderless free-request action/service that creates a `free_teaser` request for an authenticated owner; enforce an account rate limit, per-user/hour and daily cost budgets, idempotency, and module/provider configuration.
2. Add the queued job handler and reading prompt composer. Send only the validated fields the selected profile requires. Continue to use the current provider adapter interface and structured output validation.
3. Change the reading worker path so deterministic fallback cannot be published as a successful AI reading. Surface a safe failed/retry state and preserve bounded retries and cost reservations.
4. Render the result with a dedicated accessible reader view; use PDF only if required for the free tier. Provide a CTA to the matching one-time full product, preserving the reading type and not claiming the teaser is a complete paid reading.
5. Add account “My readings” list/status so users can return to pending, completed or failed free results. Reuse current account surface and deliverable authorization patterns.

**Done when:** a signed-in user can create one free teaser, see progress and retrieve it securely; limit/replay/provider-failure paths are verified; no order is fabricated; there is no paid content leakage in teaser responses.

### Workstream D — One-time product purchase and full AI reading

1. Configure one-time digital products/variants for each launch full-reading offer. Include accurate product content, price, locale and generation profile. No recurring billing language or hidden subscription behavior.
2. Connect the intake to cart/checkout without trusting client state. Decide whether intake is stored as a draft request before checkout or submitted as a signed server reference; ensure checkout redirect/session restoration does not lose it and the client cannot alter price/type/profile.
3. Update the paid-order transition to create/resolve a request per eligible order item, using the exact snapshot/config associated with purchase. Make webhook replays idempotent per request/order item, not only per order.
4. Extend the job payload with a request ID only (or another minimal opaque reference); have the worker load the authoritative validated request/config server-side rather than accepting a large PII payload from a queue message.
5. Extend deliverable linkage/authorization for reading requests and update order/account/API/admin views. Ensure free requests work without an order and paid artifacts still retain their order reference.
6. Render full result/PDF and expose status/error/retry behavior. The user must see full content only after paid authorization; avoid giving a full output in preview/API responses.
7. Add safeguards for cancelled, unpaid, failed, duplicate, partially paid, wrong-owner and deleted-account states.

**Done when:** verified paid order line produces exactly one full generation and artifact; replay cannot multiply jobs/costs; unpaid/cancelled purchases produce none; only the owner or authorized staff can access the result; original order and existing deliverable flows remain valid.

### Workstream E — Landing, catalog, PDP and simple booking

1. Restyle the existing landing slots to match the approved design. Use real featured products and configured categories. Add only necessary story/steps sections; reviews are omitted until real review data exists.
2. Restyle the catalog’s existing GET filter UI/cards. Current search/category/stock/sort/page remain live and accessible. Decide whether launch needs visible product-type or attribute filters; do not add price-range/rating/bestseller UI unless backed by query/data contracts.
3. Restyle the dynamic PDP for each actual product type. Show one-time price, options, images, digital-delivery expectation and booking picker without replacing route actions, server pricing, cart/booking validation, SEO or legal protections.
4. Booking: improve the existing booking product/PDP presentation first. Add `/booking` only if product owner confirms direct appointment booking is a required entry; route must use the current availability and reservation/payment actions.
5. Keep auth/account/legal views visually coherent with shared tokens. Preserve legal document source/version/warnings, statutory identity, cookie preference controls and consent state.

**Done when:** home, catalog and one PDP per supported product type have visual evidence at mobile/desktop; live filters/cart/checkout/booking work; empty/error/loading/unauthorized states remain correct; legal/consent invariants pass.

### Workstream F — Release and operational readiness

1. Introduce schema changes expand-first; deploy code compatible with old data before enabling generation. Backfill/configure product profiles before enabling paid SKUs.
2. Set provider/model, timeout, cost ceilings and background job schedule. Confirm provider contract permits the user data being sent; never place keys or input data in logs.
3. Use staging/sandbox payment and LLM provider. Test one free and one paid flow with synthetic birth profiles only.
4. Gate the feature: disable new reading requests if provider/profile/consent prerequisites are missing. Existing commerce remains usable.
5. Monitor queue depth, failures, latency, token usage and cost by safe request/profile IDs. Alert operators without exposing intake or content.
6. Production rollout: deploy migration, configure products, verify free limits and payment replay behavior, run one controlled reading request, verify account download/privacy controls, then enable public CTAs.
7. Document rollback: disable generation and new reading offers, drain or pause jobs, leave ordinary checkout unaffected, and use additive migrations; never delete financial history to roll back a visual or AI release.

## 8. Data and API contracts to approve before coding

### 8.1 Intake schema workshop

Deliver a reviewed table with these columns per reading type: field ID, label/help per locale, type, required/optional, max length/range, normalization, consent purpose, prompt use, retention need. Candidate inputs (not assumptions): display name; birth date; birth time or “unknown”; birth city/country or user-provided location text; target year/month/context; second person’s details for synastry. Include validation for impossible dates, ambiguous/missing time, maximum text and unsupported type. Decide whether location resolution is AI input text or a user-selected normalized location; no geocoding provider is currently assumed.

### 8.2 Versioning

- `inputSchemaVersion`: identifies accepted request fields and how a queued job interprets them.
- `promptProfile` + `promptVersion`: stable allowlisted implementation ID/version, stored for audit/reproduction.
- `outputSchemaVersion`: validates generated JSON and renderer expectations.
- `productGenerationConfig`: binds a paid SKU/product to a full-reading profile; a free tier maps to an explicitly approved profile and cannot be selected by changing a browser field.

A deployed worker must either support queued older versions or mark an unsupported version as a safe terminal failure. Do not silently reinterpret old requests after changing prompt/schema behavior.

### 8.3 Request state transitions

Allowed state machine:

`draft` (optional pre-checkout) → `queued` → `generating` → `completed`

Retryable provider/worker errors remain queued/retryable within fixed limits; exhausted or non-retryable validation errors become `failed` with a safe category. `cancelled`/`expired` may be added only when a real cancellation/retention rule needs them. A paid request cannot enter `queued` until the server confirms its order item is paid and matches the product generation config. A free request must have a user owner and free-tier eligibility. All transitions are idempotent and audited without raw inputs.

## 9. Verification plan

### Theme/design checks

- `npm run theme:css`, `npm run theme:check`, design-token contrast tests.
- `npm run catalog:build` / `npm run catalog:check` if component inventory changes.
- `npm run audit:design-system -- --error` and `npm run lint` for tokens/legacy palette use.
- Theme E2E/visual captures for default and `thanatos-editorial` presets; light/dark and comfortable/compact; mobile/tablet/desktop; focus, hover, disabled and error states.
- Landing, catalog, physical PDP, digital PDP, booking PDP, login/register/account, legal, cart and checkout smoke checks.

### Reading/domain checks

- **Unit:** per-type input schemas, normalization, validation bounds, prompt profile mapping, tier separation, output schemas, teaser/full content boundaries, injection defenses, provider failure classification, idempotency key construction, cost/rate budget decisions.
- **Integration:** migrations/backfill, create free request, owner-scoped list/read/download, paid order-item to request linkage, webhook replay, multi-reading order, no job for unpaid order, provider retry, invalid model JSON, deterministic fallback blocked for reading, storage upload failure, deletion during generation, account deletion/export/retention, no PII in logs/audit.
- **E2E:** registration/login → choose reading → intake → consent → free teaser status/result → upgrade PDP → cart/checkout with test payment → full result in account. Also test account ownership rejection, stale/tampered request, budget/provider unavailable, retry and request limits.
- **Booking:** available slot selection, conflicting slot/reservation, payment/confirmation flow, no fake availability.
- **Regression:** existing physical checkout, ordinary digital deliverable, product options, booking product, account downloads, legal consent, and migration/rollback checks remain green.

Use synthetic test inputs and provider mocks in automated tests. A production smoke, if required, must use an authorized controlled account/profile and explicit operator consent; never use a customer’s actual birth details as test fixtures.

## 10. Milestones / delivery order

| Milestone | Deliverable | Must precede |
|---|---|---|
| M0 — scope and feature-ownership lock | Approved reading types, intake fields, free/paid semantics, account requirement, one-time offer, AI disclosure, booking entry, plus a decision for each new feature: reuse current stack, propose upstream, or explicitly approve downstream ownership/risk | Any new product/domain implementation |
| M0V — visual-spec lock | Reviewed page/region inventory, source-to-token map, light/dark decisions, typography/asset register, responsive/component state specs, known deviations | Theme token and pack implementation |
| M1 — visual foundation | New preset + home/catalog/PDP theme proof against M0V, no behavioral regressions | Broader visual pack pass |
| M2 — request/domain foundation | Typed config, request schema/state/consent/privacy, migrations, request service | Free and paid generation |
| M3 — free teaser | Intake → bounded AI job → teaser result and account list | Paid upsell validation |
| M4 — paid full | One-time product config → verified paid order line → full job/artifact | Public launch |
| M5 — launch hardening | Booking journey, legal/privacy review, monitoring, staging E2E, production rollout evidence | Enable public launch |
| Later | Recurring plans/credits, reviews/ratings, deferred visual treatment of lower-priority reference families | Separate product approval for capabilities; visual deferrals tracked in coverage matrix |

M0V must be completed and reviewed before theme implementation if visual fidelity matters; M1 can then run alongside M0/M2 as a separate UI workstream. M3 and M4 share prompt/schema infrastructure but should be independently testable and gated. Do not make the theme milestone depend on the entire AI product or recurring billing.

## 11. Release acceptance checklist

- [ ] Visual-spec handoff is approved: complete token mapping, typography/fonts, responsive layouts, component states, source asset register and noted deviations/assumptions.
- [ ] Approved design maps to a new selectable theme preset; no reference CSS/HTML runtime import.
- [ ] Landing, catalog and dynamic product pages match the approved look at target breakpoints and remain data-driven.
- [ ] Product page purchase continues to use current server-side price/variant/option validation and checkout.
- [ ] Launch reading types and onboarding fields are explicitly approved; no guessed steps from the incomplete capture.
- [ ] Each new capability has an evaluation record and is classified as reuse, upstream-proposed, or downstream-owned with explicit risk acceptance before coding.
- [ ] Free reading is AI-generated, authenticated/owned, rate/cost bounded, and yields a useful teaser plus a matching one-time purchase CTA.
- [ ] Paid full reading is generated only after verified payment for the configured product/order line; webhook and request retries are idempotent.
- [ ] Reading request, output, account download, error/retry, export, deletion and retention paths are owner-safe and tested.
- [ ] Provider failure cannot be mistaken for successful AI output; prompt/profile and output versions are persisted safely.
- [ ] AI/privacy/reflective-use disclosure is approved; sensitive intake and generated content are not logged.
- [ ] Booking uses the real availability/reservation/payment service; no separate “assistance” behavior is created.
- [ ] Recurring subscription/credits and review claims are not exposed in v1 unless separately implemented and approved.
- [ ] Full verification and staging evidence are recorded before public release.
