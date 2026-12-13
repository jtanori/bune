# Benu Retail Theme — Detailed Implementation Plan

**Status:** Historical proposal for the original HTML captures. The preset and first hero now ship; see [the implementation record](./BUNE-RETAIL-VISUAL-SPEC.md#10-implementation-record-2026-12-10).

**Current scope:** [Bune.mx Lite](./BUNE-RETAIL-STOREFRONT-PLAN.md). Start there for the global default, landing comparison, one product selector, savings order and production gate. A reusable banner editor and multi-slide hero are deferred. The working names, open inputs and proposed workstreams below describe the earlier brief, not a request to re-register the pack.
**Brand spelling:** the captures alternate between `Benu` and `Bune`; the approved identity is **Bune.mx** (`bune.mx`, `src/config/brand.ts`). This file keeps its original name; the completed handoff is [`BUNE-RETAIL-VISUAL-SPEC.md`](./BUNE-RETAIL-VISUAL-SPEC.md).
**Reference analysis:** [`ELECTRONICS-RETAIL-REFERENCE-ANALYSIS.md`](./ELECTRONICS-RETAIL-REFERENCE-ANALYSIS.md)
**Theme process:** [`THEME-REFERENCE-WORKFLOW.md`](../guides/THEME-REFERENCE-WORKFLOW.md) · [`THEME-VISUAL-SPEC-TEMPLATE.md`](../templates/THEME-VISUAL-SPEC-TEMPLATE.md)
**Planning basis:** current-stack capabilities and the supplied 20 reference HTML pages.
**Original implementation gate:** see the [resolved inputs and accepted limits](./BUNE-RETAIL-VISUAL-SPEC.md#91-resolved-inputs-and-accepted-limits) for the subsequent decisions.

## 1. Goal and governing rule

Create a selectable retail theme for the Commerce Starter that applies the approved Benu visual identity to the relevant existing storefront, account, checkout, legal and admin surfaces **without changing their stack-owned behavior**. Preserve existing routes, product/order data, checkout/payment, account security, authorization, consent and legal/compliance mechanisms.

**The stack wins.** The reference pages are approved design/branding direction only. They are not technical, data-model, API, workflow, security, legal or regulatory blueprints. Their UI behavior, sample values and operational content do not become requirements by appearing in HTML. Where design intent seems to imply functionality the stack does not currently provide, record it for evaluation; do not implement it as part of theme work. Upstream decides whether a capability should be provided in the shared stack and how. A downstream implementation may extend its own fork at its own maintenance, compatibility and operational risk.

The supplied HTML pages are the approved visual design references. The objective is to build a theme pack that recreates as much of their appearance and composition as the current stack allows—not to create a new application route or feature for each HTML filename. Inventory every supplied page as a visual target, group related captures into design families, then map those families to the app's existing page/surface architecture. Where a reference has no corresponding stack-backed surface or requires behavior absent from the stack, record the limit and the visual deviation; do not silently turn the static capture into a route or product requirement.

Custom theme compositions (for example, a distinctive landing layout) may be implemented through the pack's supported slot/screen contracts when needed to reproduce the approved design. A bespoke page or flow (such as product-specific onboarding, as in the separate Thanatos work) is an exception only when that product brief explicitly scopes it; it is not a precedent for creating pages from every supplied HTML filename. Such an exception is still subject to stack-owned routing, authorization, data contracts and domain services. It does not permit the Benu theme to add unstated behavior.

This plan therefore has two separately authorized work categories:

1. **Theme implementation:** a bundled presentation pack that targets all supplied references, using current stack surfaces and supported theme contracts; maximize fidelity and document constraints.
2. **Feature evaluation:** optional candidates that need separate upstream product/architecture decisions. None is committed by this plan.

## 2. Proposed release outcome

When the visual inputs and design spec are approved, the theme release should:

- Add one bundled, selectable preset/ThemePack for the approved retail brand (working identifier only: `benu-retail`; final ID follows approved branding).
- Cover all 20 supplied captures in the theme's visual reference matrix, grouping sibling pages into reusable design families and mapping each family to the closest existing stack surface. Build the pack to reproduce as much of the approved appearance and composition as supported contracts allow; record honest exceptions where no corresponding stack-backed surface exists.
- Reuse route-owned data/actions and current components; keep public brand assets/content configurable rather than embedding customer identity or legal/business copy into generic theme code. HTML filenames are not route requests and do not imply one new route per capture.
- Preserve a clear boundary between presentation and product features. No data migration, new product behavior, or new domain workflow is part of the theme-only release.
- Pass theme/design-system, accessibility, regression and visual-comparison gates with accepted deviations documented.

The reference set contains 20 files, but this is not a promise to implement 20 distinct layouts: several files are sibling states/templates and should share existing route families.

## 3. Scope

### 3.1 Theme-only scope

- Approved color, type, spacing, shape, elevation, motion and layout tokens within current design-system contracts.
- Supported storefront slots and commerce screen composition for the public landing/catalog/PDP/checkout/order/legal screens.
- Existing component styling or narrowly scoped token migrations required for approved pages to consume theme tokens.
- Visual treatment for current account and admin surfaces using shared semantic tokens and existing `AccountSurface`, `AdminShell` and `AdminTemplate` patterns. If the requested composition is outside supported contracts, record the gap and route it for approval instead of hiding a new feature inside theme work.
- Approved logo, product imagery, icons and font files, optimized and added through existing asset/CSP conventions.
- Responsive, interaction-state and accessibility review of the changed surfaces.

### 3.2 Not included unless separately approved

- Any new tables, migrations, APIs, server actions, job types, domain services, settings or integrations.
- Returns/RMA, warranty claims, carrier tracking, scheduled delivery, GPS, freight/installation promises, invoice/CFDI issuance, customer-support ticketing, customer ARCO self-service, review/rating systems, new merchandising algorithms or changes to product-cost data.
- New policies, legal text, regulatory interpretation, contact details, prices, financing terms, ratings, stock levels, warranty claims or service guarantees taken from the HTML.
- Replacement of stack auth, payment, checkout, privacy, legal-document, consent or authorization behavior.
- Copying the captured HTML/CSS/JS bundles, reference-site runtime, remote assets, fixture customer data or demo credentials into the app.
- A live-reference mirror, external service connection, arbitrary HTML/CSS import, or downstream implementation of an upstream feature without explicit separate authorization.

## 4. Stack baseline and design constraints

| Area | Current stack baseline | Plan implication |
|---|---|---|
| Theme system | Generated semantic token presets; typed storefront slots and CommerceScreen contracts; bundled/allowlisted packs. | Implement through existing registry/activation/generation path. No raw CSS injection or arbitrary runtime pack. |
| Storefront | Localized landing, catalog, dynamic product route, cart and checkout. Existing landing regions, product/catalog data, filters, cart actions and checkout behavior. | Style existing route-owned composition; keep data and purchase logic in the route/domain services. Do not fake catalog filters or delivery calculations. |
| Order/account | Existing account route, order list/detail, ownership checks, downloadable deliverables and privacy/account security functions. | Preserve server authorization and actions. A visual account navigation may reuse existing routes only; do not create placeholder return/invoice/ticket destinations. |
| Admin | Existing admin shell/dashboard/products/inventory/contact inbox and ARCO tools. | Theme existing admin pages only. Do not reproduce static admin fixture rows or introduce a returns/ticket queue. Existing permission and collaborator data boundaries remain intact. |
| Legal/privacy | Governed legal documents and established privacy request, rectification, deletion, export and retention workflows. | Legal page content/behavior comes from stack and approved content. References can inform presentation only. Do not replace or derive legal copy from capture text. |
| Product/catalog data | Products, variants, attributes/options, price, stock/inventory and established catalog sort primitives. | Theme shows actual server-backed data. Any new filters, rating/sale semantics, cost fields or ranking rules require a separate feature evaluation. |
| Account/admin theming contracts | Account/admin have dedicated surface components but are not direct storefront ThemePack screen overrides. | Assess token inheritance first. If visual goals require new account/admin contracts or broad literal-color migrations, propose that contract/scope change before implementation. |
| Inputs and assets | HTML captures refer to a shared stylesheet, WOFF2 and image paths not supplied with the requested files. | Exact colors, font, asset crops and viewport fidelity are not yet measurable. Do not guess or source replacement assets. Treat as a hard visual implementation gate. |

## 5. Reference-page mapping and visual target

All 20 captures are approved visual references and should appear in the visual coverage matrix; similar captures should share a design family. The mapping below describes how the pack can recreate their presentation against current stack surfaces—not an instruction to create routes from filenames. For a reference whose underlying page/function is not present, preserve it as a visual target, state the nearest supported surface (if any), and record the portion that cannot be faithfully realized without separate feature approval. Do not quietly omit it or ship a fake live workflow.

| Reference file(s) | Existing stack surface | Theme target | Required behavior boundary |
|---|---|---|---|
| `home.html` | `/{locale}` | Retail hero, category/product discovery, featured collections and approved supporting regions, as supported by existing slots. | Use configured copy/assets and real products. No hard-coded stock, price, discounts, service claims or unsupported sections. |
| `store.html` | `/{locale}/catalog` | Search/filter/sort controls, product listing/cards and empty/loading states. | Preserve current query/filter/sort contract. Candidate brand/size/price facets are not committed unless existing data/query support is verified or separately approved. |
| `product-hisense-75.html`, `product-tcl-50.html` | `/{locale}/products/[slug]` | Shared dynamic PDP layout: gallery, product title/details, variant/price/stock and primary action. | Render real product data. Do not implement postal-code estimates, reviews, delivery logistics, warranty logic or payment claims merely to match static UI. |
| `cart.html` | `/{locale}/cart` | Current cart including empty state. | Keep current cart state, item ownership and server-side pricing behavior. |
| `checkout-2.html` | `/{locale}/checkout` | Existing checkout and empty/validation states; source supplies only an empty-state guard, not a populated form design. | Preserve payment provider, consent, price/tax/shipping calculation and error behavior. Do not invent the missing populated state. |
| `checkout-success.html` | `/{locale}/orders/[orderNumber]` | Existing authorized order confirmation/detail design. | Use existing order/payment data and authorization. No mock carrier timeline, invoice link or delivery status. |
| `auth-login.html` | `/{locale}/login` and existing auth routes | Existing login/register surfaces as applicable to approved scope. | Do not reproduce demo role shortcuts or captured credentials. Auth remains server-controlled. |
| `account.html`, `account-orders.html` | `/{locale}/account`, `/{locale}/orders/[orderNumber]` | Existing account overview/order history/detail patterns. | Keep current account capabilities; do not add dead-end navigation entries for unavailable reference modules. |
| `account-returns.html`, `account-invoice.html`, `account-support.html` | Account surface; contact inbox exists, but no dedicated return, invoice or customer-ticket workflows were found. | Treat all three captures as approved visual targets. Recreate their shared account layout/visual patterns as far as the existing account contracts allow; explicitly map unsupported sections/states as gaps. | Do not create file-named routes or fake functional cases, invoice downloads or ticket conversations. Any missing capability is evaluated separately in §8. |
| `account-arco.html` | Account security/privacy and `/admin/arco` services | Account privacy design is a visual target; theme the closest existing account surface and shared components. | Reuse current stack behavior. Governed legal text, verification, deletion and retention are unchanged; document any composition that cannot be matched. |
| `contact.html` | `/{locale}/contact`, `/admin/contact` inbox | Recreate approved contact-page visual treatment on existing contact surface. | Use approved contact content/configuration; no captured address, phone, inbox email or response-time promise without approval. |
| `refunds.html` | `/{locale}/refunds` governed legal page | Recreate the approved visual treatment on the current governed legal-document surface. | Content comes only from the stack’s legal/compliance mechanisms and approved content—not the reference policy. |
| `admin.html` | `/{locale}/admin` | Recreate the dashboard visual language using the current admin shell and available real metrics. | Do not show sample values; no new metrics unless backed by current data and separately approved. |
| `admin-products.html` | Existing `/admin/products`, `/admin/inventory` and product editor routes | Recreate approved inventory/product presentation across existing surfaces, within current admin contracts. | Preserve data/permission boundaries; no new cost/margin fields or combined workflow based only on reference layout. |
| `admin-returns.html`, `admin-support.html` | Admin surface and `/admin/contact` inbox; no returns queue or dedicated ticket portal found. | Keep both captures in the visual coverage matrix. Reuse admin visual language on supported surfaces and document the specific gap where the underlying workflow has no stack equivalent. | No new case queue or ticket architecture is inferred. Candidate scope is separate. |

## 6. Visual specification and required inputs

Before production theme code is written, complete `docs/planning/BENU-RETAIL-VISUAL-SPEC.md` by copying the shared template. This is the **design approval gate**, not a request to recreate source markup. The spec must record:

1. **Brand/content approval:** official display brand spelling, logo variants, canonical domain and which brand elements are reusable theme identity versus deployment-specific content. The captures conflict between `Benu` and `Bune`; do not resolve this by guess.
2. **Asset package:** approved logos, icons, hero/category imagery and product imagery; source/rights, file paths, focal crops, alt text, variants and optimization. User-provided assets remain authoritative; no agent-sourced or invented replacements.
3. **Typography:** actual font file(s), weights and licenses, intended font roles, or approved fallback stack. The referenced WOFF2 is not attached.
4. **Computed design evidence:** source CSS or browser-renderable capture assets, plus source/implementation viewport matrix at 1440×900, 768×1024 and 390×844 where possible. Record which views remain unavailable. Capture representative computed values for page width/gutters, header, grids, type, spacing, border/radius, shadow and image ratio/crop.
5. **Complete token mapping:** every required semantic color for light and dark, contrast results, type scales, spacing, shape, elevation, motion, layout, density and z-index; evidence label (observed/inferred/decision/unknown) for each value. Dark mode must be separately designed/approved if source evidence does not support it.
6. **Surface/component decisions:** which current typed slots/screens/components express each approved region; account/admin contract limits; any proposed extension and its separate approval. State matrix for focus, hover, disabled, loading, error, empty and reduced motion.
7. **Content boundaries:** all product content comes from catalog data; legal/privacy/regulatory content remains stack-owned and approved; contact/brand-specific wording supplied by the user or approved owner. Do not convert capture copy into app text by default.
8. **Deviation register:** source behaviors/layouts absent or unverified, features that are not part of the stack, differences intentionally accepted, and known non-comparable screenshots.

### Inputs currently missing

- `../assets/_next/static/chunks/00avi1yxla7bs.css`.
- `../assets/_next/static/media/e8f2fbee2754df70-s.p.1dqa_6e_ad4sj.woff2`.
- Referenced `../assets/images/...` files and official visual assets.
- Browser viewport references or a renderable source bundle including those referenced assets.
- Approved brand spelling/identity details and theme owner’s decisions about light/dark modes and target pages.

No exact color values, font, logo treatment, image choice, legal copy or contact/business content should be finalized until the relevant approved input is received.

## 7. Proposed implementation workstreams

### Workstream A — Design evidence and approval (gate 0)

1. Keep the requested 20-page inventory and group it into public storefront, cart/checkout/order, auth, account, legal/contact and admin families.
2. Obtain the missing styles/fonts/images or approved replacements from the user. Preserve source provenance; do not add unrelated upload files to this project.
3. Render supplied source and app at matching viewport/browser settings when complete. If a capture cannot be rendered, mark its comparison blocked/partial rather than infer its style from utility names.
4. Populate the visual spec with measured tokens/layouts, asset register, reusable component mapping and evidence confidence.
5. Review the proposed theme boundaries and any unsupported surface contracts with the product/design owner. Record approvals and out-of-scope decisions.

**Exit:** required inputs received or explicit omissions accepted; visual spec reviewed; no unresolved branding or high-impact layout decision that would force guessed theme code.

### Workstream B — Theme contract mapping (gate 1)

1. Inspect current theme, slot, screen and admin/account surface contracts on the implementation branch before coding.
2. Map approved visual requirements to existing semantic tokens. Identify literal palette/geometry use on the target paths and estimate the narrowly scoped migration.
3. Confirm whether the 14 storefront slots and 10 CommerceScreen contracts cover approved public surfaces. Use a screen pack only if current slot/component composition cannot express an approved layout.
4. For account/admin, test global token inheritance first. If the reference composition requires an unsupported contract or broad structural change, document a proposal; do not imply a storefront pack controls it.
5. Record any unsupported token contract values. Reuse existing values where acceptable; otherwise request explicit upstream contract work or accept an approved deviation before extending types/generators/tests.
6. Verify route content ownership and component catalog entries. Ensure no tenant logo, product data, legal text, customer data or business behavior is embedded in a reusable pack.

**Exit:** every target has a stack owner (route/screen/slot/component), implementation choice (reuse/extend/new), and explicit approval for any contract extension.

### Workstream C — Preset, assets and storefront styling

1. Add a complete preset under the approved identifier using current token types and semantic names. Include required light/dark values and both density geometries; run contrast validation.
2. Register preset/pack/options/activation using the current closed allowlist and generation path. Do not bypass the generated CSS or import reference CSS.
3. Add only user-approved, rights-cleared, optimized logo/font/image assets. Use the current CSP and self-hosting conventions; no arbitrary third-party origin.
4. Implement supported storefront slots and style route-owned surfaces for the landing, catalog and dynamic PDP first. Preserve localization, existing product/currency/price/stock data, filters, pagination, cart actions, SEO and empty/loading/error states.
5. Continue through cart, populated/empty checkout as supported by current design, order confirmation, auth and contact page. Preserve current server actions, payment/consent and order access.
6. Apply shared tokens to account, legal and admin surfaces within existing contracts. Make minimal, scoped token-consumption fixes only. Escalate visual requests that would need new behavior or a new account/admin pack contract.
7. Keep all unsupported feature-like controls out of the UI. Do not display disabled mock “track/return/invoice/ticket” actions if there is no corresponding stack-backed capability.

**Exit:** theme activates through normal configuration, all changed surfaces use approved tokens/assets, no reference runtime/styles were copied, and existing behavior remains unchanged.

### Workstream D — Comparison, accessibility and regression sign-off

1. Capture app screenshots using the same browser, viewport, device scale, locale, color scheme and reduced-motion settings as the approved references.
2. Compare side-by-side and with overlays; assess geometry, content width, color, typography, asset crop, responsiveness and states. Record differences and root causes. Pixel-diff metrics are diagnostic, not the acceptance criterion.
3. Obtain design approval for each target page family and viewport. Mark source states unavailable/non-comparable and list accepted deviations.
4. Run keyboard/focus-visible, contrast, screen-reader semantics, reduced-motion, responsive, loading/error/empty and form validation checks on existing behavior.
5. Confirm protected admin/customer/financial content remains behind existing server authorization and account data remains owner-scoped. Confirm no demo identities or fixture content entered the application.
6. Run theme/design-system, lint/typecheck/unit/E2E and commerce regression checks. Report exact commands/results; no unrun visual or browser check should be claimed.

**Exit:** screenshot matrix reviewed; every deviation accepted; all relevant test gates pass; implementation reported as “visually matched” only after explicit review.

## 8. New capability candidates — evaluation register, not implementation scope

The captures identify possible capability gaps, not approved feature requirements. **None of these items is part of the theme-only release.** For any candidate promoted for consideration, prepare an evaluation record before implementation: (1) user/business problem and owner; (2) current code/contracts and what can be reused; (3) proposed domain/data/API/state model; (4) roles, permissions, privacy, audit and retention; (5) provider/integration, cost, failure/reconciliation and operations; (6) acceptance criteria and rollout/rollback; (7) upstream proposal/decision or, for downstream-only work, named owner and explicit maintenance/compatibility/security risk. Upstream decides whether/how reusable support is added. A downstream implementation is at downstream risk.

| Candidate | Current-stack evidence | Details/questions required in evaluation | Theme-only treatment / decision gate |
|---|---|---|---|
| **Returns and warranty case lifecycle** | Orders and payment-provider adapters exist; no dedicated return/RMA case, eligibility, inspection or refund workflow was found. | Define the actual user problem and eligible order/item/status/date rules; cases and transitions; reason/evidence; remedy choices; pickup/inspection responsibilities; payment-provider refund initiation/reconciliation and partial refunds; staff/customer ownership and permissions; communications/audit; privacy/retention/legal holds; integration and failure recovery. Confirm operational owner and whether shared behavior belongs upstream. | No return action/status UI or return promise in the theme. Promote only with approved operating policy, service design, payment/refund design, security review and upstream decision (or downstream-risk acceptance). |
| **Shipping estimate, tracking and manoeuvre/freight service** | Orders snapshot addresses and basic state; no carrier event/estimate integration was found. Physical logistics data is future-facing. | Split scope into independently testable estimate, tracking events, appointment scheduling and in-home/manoeuvre service. Identify carriers/providers, geography, item dimensions/weight, serviceability source, rates, event authenticity/order, retries/outages, timeline semantics, customer notification, admin correction/audit, personal location data and SLA/operations owner. Decide whether an upstream-neutral adapter is practical. | No estimated date, GPS, carrier name or “any floor” UI from capture fixtures. Promote only with carrier/business owner, data contract, truthful states and failure/availability behavior defined. |
| **SAT/CFDI profile and issuance** | No fiscal-profile or CFDI issuance subsystem found; checkout/order/billing snapshots exist. | Define jurisdiction/entity and fiscal use cases; profile/catalog validation source and versioning; invoice issuance provider; order/payment linkage; XML/PDF storage/access; idempotency, provider webhooks, cancellation/reissue/error recovery; sensitive tax data controls; retention/export/deletion/legal holds; admin roles and support; operations/cost owner. Compare provider-specific integration with reusable provider-neutral contract. | No RFC/profile form, invoice links or files in theme. Legal/tax text remains stack-governed. Promote only after finance/tax owner and upstream approve supported data/security/integration contracts. |
| **Card installments / MSI offers** | Checkout/payment providers exist, but the reference's “12 MSI” presentation is not established as a current shared payment configuration or guaranteed provider capability. | Confirm supported payment provider/acquirer, eligible cards/banks/products/currencies, minimum purchase, term/interest and who funds fees; model/configure eligibility and pricing without client trust; payment intent/order/webhook representation; refunds/partial refunds; fee/accounting treatment; truthful PDP/checkout disclosure; fallback when the buyer/provider is ineligible; compliance and operational owner. Decide if a provider-neutral installments contract is a reusable upstream capability or a downstream provider-specific integration. | Do not show MSI terms or installment totals in theme from the capture. Promote only after payments owner validates provider capability, terms, fee treatment, integration contract and legal disclosure via the stack. |
| **Customer support ticket portal** | Persisted contact-message/admin inbox supports staff replies, notes, tags, assignment and status; no customer-owned ticket history/thread was found. | Decide if current contact conversations can safely support authenticated customer thread/list/status or if tickets are a distinct aggregate. Specify customer identity/guest handling, order association, message visibility vs internal notes, attachments, notifications, assignment/SLA/escalation, spam/rate limits, audit, retention/export/deletion and admin/collaborator permissions. | Theme existing contact surface only. No fake ticket list or thread. Promote after the contact-domain owner decides extension vs new domain and verifies customer isolation/internal-note privacy. |
| **Authenticated customer ARCO request view** | Privacy request services/admin queue, account export, rectification and deletion safeguards exist; exact account-side create/list/status page is absent. | Compare requested UI with current privacy-request channels/types/state machine; define identity proof, supported request types, ownership, safe status/response visibility, verification and staff handling, re-authentication, deletion grace period, legal holds, retention, audit and account-deletion interaction. Legal/process requirements remain stack-owned. | Recreate only what current privacy services support; no altered legal text/process or immediate-delete action. Promote only after privacy owner confirms a genuine surface gap and preservation of current safeguards. |
| **Retail facet/sort data** | Products, variants, attributes, inventory, filters, pagination and a limited sort contract exist. | Specify normalized attributes (brand/size/etc.), source/validation/admin workflow, localized labels, facet counts, URL/query contract, pagination/index performance, empty states, compatibility with existing filters and whether price range is required. Define sort semantics and stable tie-breaker. | Show only existing supported filters/sorts in theme. Promote a query/data-contract change only when product owner supplies attribute taxonomy and acceptance/performance tests. |
| **Reviews, rating aggregation and submissions** | Product pages show static reviews and ratings; no verified review persistence/moderation/aggregate model was established. | Separate review display from customer submission. Define eligible reviewer/order proof, verified status, moderation/reporting, schema/length/locales, abusive-content controls, rating arithmetic, aggregation/cache freshness, deletion/redaction, audit, privacy and admin ownership. Decide whether this belongs in shared commerce stack. | No synthetic reviews, stars, average/count or review form in theme. Promote only with review moderation/data-source policy and an upstream capability decision. |
| **Sale price and merchandising/ranking** | Variant price and catalog sort primitives exist; references show offer/bestseller/rating-rank concepts. | Define sale vs compare-at semantics, start/end/time zone, eligibility, precedence with promos, currency/tax display, stock interaction, price history/consumer disclosure, admin authority, ranking inputs, personalization/privacy and stable fallback. Decide configuration vs algorithm and whether upstream should own it. | No arbitrary badges, crossed-out prices, popularity/sales claims or new sort controls. Promote after catalog/pricing owner defines authoritative fields, calculations and tests. |
| **Product cost/margin fields** | Current variant schema is customer-price oriented; capture includes internal cost examples. | Determine accounting purpose and source currency/exchange rate, cost basis/history, imports, permissions, audit, reporting and financial data visibility. Analyze collaborator opacity and role-level field projection/API leakage. Decide whether this belongs upstream commerce core or downstream accounting. | Never expose cost/margin through theme or public/shared product props. Promote only with finance/security review and strict role/API boundary tests. |

Each promoted item needs its own decision record and scope estimate; a visual approval alone is insufficient. Until then, the theme recreates visual structure only where stack-backed data/actions already exist and marks the remainder as a visual gap.

## 9. Risks, dependencies and mitigations

| Risk/dependency | Impact | Mitigation / gate |
|---|---|---|
| CSS/font/images absent | Exact visual design and viewport fidelity cannot be verified. | Obtain user assets/source or explicitly approve replacements; keep theme values provisional until rendered review. |
| Brand naming inconsistency | Wrong brand, domain or legal entity could be encoded in theme. | User supplies/approves identity; keep display identity configurable and out of generic copy. |
| Twenty captures imply more than current product scope | UI-only dead ends and accidental feature commitments. | Map each capture to current route; keep new capabilities in §8 and off the theme release. |
| Account/admin surfaces are not storefront pack keys | Theme cannot replace entire layout through public ThemePack alone. | Use existing contracts/tokens; only extend after design/stack review, with explicit scope. |
| Demo data and personal information | Privacy/security or false commercial claims. | Exclude all captured identities/addresses/RFC/IDs/credentials/metrics from code and fixtures; use app-owned test data only in tests. |
| Legal copy embedded in references | Unauthorized/incorrect legal behavior or business commitments. | Legal/regulatory material remains stack-driven and approved; copy only from governed source. |
| Visual work leaks into backend changes | Larger risk/effort and changed operational semantics. | Keep feature evaluation separate, require upstream decision or explicit downstream-risk approval. |
| Global token effects outside target | Unintended changes to unrelated surfaces. | Inventory token consumers and run broad screenshot/regression checks; keep overrides scoped. |
| Missing populated checkout/admin states | False fidelity claims based on empty/demo-only captures. | Style actual stack states; document non-comparability and rely on current behavior contracts. |

## 10. Decisions and supplied inputs needed before implementation

The plan can proceed to implementation only after the following decisions/inputs are supplied or explicitly deferred with accepted visual deviations:

1. Approved brand spelling, logo(s), canonical domain and whether a generic preset should use a neutral identifier rather than `benu-retail`.
2. User-provided approved product, hero/category and other visual assets, plus font files/licenses if required.
3. CSS/source stylesheet and font resources, or approval to establish the design from user-provided visual specs/screenshots instead.
4. Target surface priority and accepted boundaries for the 20 pages (theme styling only; no new operations feature).
5. Target color-scheme/density support and approver for dark-mode decisions if no reference evidence exists.
6. Approval of the completed `BENU-RETAIL-VISUAL-SPEC.md` and any proposed theme contract changes.
7. Separate decision owner and upstream/downstream disposition for any candidate capability that is later promoted to a product feature.

No brand-specific contact data, legal text, service promise, pricing, inventory, ratings or operational commitment is requested from or inferred by this plan.

## 11. Verification and release acceptance

### Theme/design checks

Run the current supported commands (verify exact script names on the implementation branch):

- Theme CSS generation and theme validation (`theme:css`, `theme:check` or their current equivalents).
- Contrast and semantic token tests; ensure all required light/dark token pairs are valid.
- Component catalog checks if new components/contracts are actually approved.
- Design-system audit, typecheck and lint.
- Unit and theme E2E tests for pack registration, selection, slot/screen composition and route fallback behavior.

### Commerce and surface regression

- Landing/catalog/PDP render actual localized catalog data and approved assets.
- Existing catalog search/filter/sort/pagination and product detail actions remain functional.
- Cart and checkout preserve current totals, validation, payment provider and consent requirements.
- Order detail/confirmation remains authorized and presents only existing order-backed data.
- Login/account privacy, account data, contact inbox, legal pages and admin permissions continue to work.
- Responsive + keyboard/focus + reduced-motion + loading/empty/error states are tested on changed surfaces.
- No mock customer/order/carrier/ticket values or demo auth shortcuts are present in production code.
- No new domain schema/API/workflow change appears in the theme diff unless separately approved under §8.
- Any candidate promoted beyond theme scope has a completed evaluation record, an upstream decision/proposal, or explicit downstream owner and risk acceptance before implementation.

### Visual acceptance

- Approved screenshot matrix covers the selected desktop/tablet/mobile routes and states.
- Source assets/fonts were loaded or the comparison is explicitly marked blocked/non-comparable.
- Material differences are recorded and accepted by the design owner.
- Design-system, a11y and regression checks pass.
- Report status accurately: `Implemented, visual comparison pending`, `Blocked`, `Failed`, or `Visually matched` only after reviewed sign-off.

**Release acceptance:** selectable theme; approved visual spec; supported-surface implementation; unchanged stack-owned functionality; no feature inferred from screenshots; all required checks pass; visual deviations accepted. **Follow-up:** the [Bune visual spec](./BUNE-RETAIL-VISUAL-SPEC.md) records the original scope and local Lite comparison. The [Lite storefront plan](./BUNE-RETAIL-STOREFRONT-PLAN.md) lists the remaining fixes and release gates.
