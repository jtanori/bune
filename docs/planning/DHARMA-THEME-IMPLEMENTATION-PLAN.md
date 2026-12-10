# Dharma Kadabra Theme — Detailed Implementation Plan

**Status:** Proposed plan; no theme or product implementation started.
**Reference analysis:** [`DHARMA-REFERENCE-ANALYSIS.md`](./DHARMA-REFERENCE-ANALYSIS.md)
**Shared rule/process:** [`THEME-REFERENCE-WORKFLOW.md`](../guides/THEME-REFERENCE-WORKFLOW.md) · [`THEME-VISUAL-SPEC-TEMPLATE.md`](../templates/THEME-VISUAL-SPEC-TEMPLATE.md)
**Plan type:** Visual theme pack, driven by approved reference designs and constrained by current stack behavior.

## 1. Goal and governing principle

Create a selectable Dharma Kadabra theme pack that recreates **as much as possible** the appearance and page composition of the 17 supplied HTML references, while using the current Commerce Starter routes, components, data, and domain services wherever available.

**The stack wins.** The supplied pages are approved visual targets, not technical, schema, route, API, workflow, security, legal, or regulatory blueprints. Include every capture in the theme's visual coverage matrix; group related captures into design families; map each family to the closest existing surface. A filename does not request a new route or feature. Where a design cannot be represented by the current stack, record the missing region/state and accepted visual deviation. Do not omit the reference silently or reproduce fake behavior to make the page appear complete.

The landing page can use a custom screen/slot composition because its visual structure is part of the theme target and supported by the current theme architecture. Any other bespoke page/flow needs explicit scope; it still must preserve stack-owned route, data, authz, domain and compliance behavior. If a new capability is desirable, it is evaluated separately: upstream decides whether/how shared support is provided; downstream work carries downstream maintenance, compatibility and operational risk.

## 2. Target outcome

After required visual inputs and visual-spec approval:

- Add one statically bundled, selectable Dharma Kadabra theme preset/pack, with the final identifier based on confirmed brand identity.
- Maintain a coverage matrix for all 17 files and use supported current surfaces to recreate the shared header/footer, landing, catalog, physical PDP, booking PDP, account/auth, order, contact/legal, admin/collaborator and error visual families.
- Make the landing/catalog/PDP and other supported surfaces as visually faithful as the approved evidence and theme contracts allow, at reviewed responsive breakpoints.
- Keep real routes, product data, cart/checkout/payment, booking, session access, contact inbox, legal content, privacy and permission behavior unchanged.
- Document unsupported visual regions and non-comparable states, including the `carrito.html`/catalog mismatch and the checkout-only loading capture.
- Pass theme, design-system, accessibility and commerce regression checks before claiming completion.

This is one visual theme effort, not 17 page builds. Captures may share a route family, and unsupported page layouts remain in coverage as documented deviations instead of becoming invented routes.

## 3. Scope boundaries

### 3.1 In theme scope

- Token preset values within the supported theme token contract: semantic colors, typography, spacing, shape, elevation, motion, layout, density and z-index.
- A bundled ThemePack with justified typed storefront-slot overrides and/or CommerceScreensPack overrides for approved visual composition.
- Reuse and token styling of existing AccountSurface, AdminShell/AdminTemplate, AuthTemplate, checkout, legal and error surfaces to the extent their contracts allow.
- Approved logo, image and font files supplied/approved by the user, with rights/source, crop, alt text and optimization recorded.
- Visual comparisons and documented deviations for every supplied reference family.

### 3.2 Not part of theme scope unless separately approved

- New routes for each capture, new route families, or new API/server-action/data behavior because of HTML file names.
- New reviews/ratings, lunar calculations, custom session-discovery route, session/review moderation, custom product builder, support ticketing or order fulfillment features.
- New DB tables/migrations, provider integrations, payment/refund behavior, session rules, stock/pricing algorithms or admin permissions.
- Captured identities, addresses, email/password demo accounts, order IDs, customer messages, ratings, revenue/stock values, dates, or availability as production content.
- Legal, privacy, retention, consent, refund, cancellation or regulatory copy from the captures.
- Source HTML/CSS/JS runtime import, remote asset fetching, or unapproved extraction/reuse of embedded data-URI images.

## 4. Current-stack baseline and constraints

| Area | Current stack support | Theme plan |
|---|---|---|
| Theme system | Generated semantic token presets, statically bundled/allowlisted packs, 14 typed storefront slots, 10 CommerceScreen keys. Landing and catalog are already composed through screen contracts. | Use existing tokens, generation, activation and typed contracts. No runtime HTML/CSS upload. |
| Storefront landing | Localized landing page with hero, featured products/categories, trust, story, FAQ/newsletter regions. | Use slots and, if needed, an approved LandingScreen override for the distinctive Dharma composition. Keep it presentational and data/prop driven. |
| Catalog/PDP | Catalog supports current search/category/stock/attribute/pagination/sort contract. Dynamic PDP supports physical and booking products, variants, options, imagery, cart and booking picker. | Apply the visual design to real product data. Preserve current query and product-option contracts; do not render unsupported review or facet controls. |
| Cart/checkout/order | Current cart, payment-aware checkout, consent and authorized order detail/confirmation exist. | Preserve current calculation, validation, consent, payment and ownership. The provided `carrito.html` is catalog content; `checkout-3.html` is only a loading state, so those files do not establish cart/populated-checkout design. |
| Customer account | `AccountSurface` includes overview, sessions, orders, deliverables and security; account queries real user bookings/orders. | Recreate the account visual hierarchy within this surface and its tabs. Keep session cancellation/join links and account access governed by existing actions/authorization. |
| Auth | Existing login/register and account security, role-aware access, MFA and validation. | Apply the visual/auth composition only; never reproduce demo role switchers or credentials. |
| Admin/collaborator | Existing dashboard, orders, products/inventory, bookings, contact inbox, customer/user tools and collaborator-scoped sessions/profile. | Reuse AdminShell/AdminTemplate and current modules; maintain staff roles, collaborator assignment scope, private notes and revenue opacity. |
| Contact | Public contact form and persisted contact-message/admin inbox with validation/rate limiting/replies. | Restyle existing form/inbox; use approved contact data. No new ticket domain implied. |
| Legal/privacy | Governed legal documents and privacy/retention/consent capabilities. | Style the existing documents/surfaces only; use current approved legal content, not captured wording. |
| Error state | Shared ErrorTemplate and localized not-found routes exist. | Match 404 visual direction where the existing error surface supports it; keep safe localized home action. |
| Assets/fonts | Captures embed CSS and some images; CSS declares relative Playfair Display/Montserrat/Allura font files. No separate font binaries or approved asset manifest were supplied. | User provides/approves final assets; no agent-sourced replacements. Extract/reference images only after rights and intended use are confirmed. |
| Portal theming boundary | Account, admin, auth and error surfaces are templates/contracts, not all CommerceScreen pack keys. | Global tokens first. A full portal composition override needs explicit contract review; do not imply storefront packs replace these surfaces automatically. |

## 5. Reference-to-stack visual coverage

All 17 captures are approved visual targets. The mapping below describes pack-level visual reuse and limits; it does not create an application route per file.

| Capture(s) | Closest stack surface | Pack visual target | Boundaries/gaps to record |
|---|---|---|---|
| `inicio.html` | `/{locale}` LandingScreen + storefront slots | Hero, story/manifesto, product/session discovery, team/editorial content, trust and footer. This is the primary custom composition surface. | Use approved content/assets and current catalog products. Moon phase is static design evidence, not a request for a live lunar-calculation service. Do not invent claims or staff profiles. |
| `tienda-2.html` | `/{locale}/catalog` | Product grid, filter/sort toolbar, side navigation and product discovery. | Only expose facets/sort options supported by the catalog query contract and real data. |
| `carrito.html` | `/{locale}/catalog` by evidence; `/{locale}/cart` is the actual stack cart | Keep it in the visual matrix as an ambiguous/misnamed catalog capture; match catalog presentation together with `tienda-2.html`. Theme the real cart from its own stack composition. | The file title/content identify a store with 21 product images, not cart items. No valid cart screenshot is available here. Do not infer cart styling from this capture. |
| `producto-fisico-2.html` | `/{locale}/products/[slug]` | Gallery, title/category, price, variants, custom-option field, purchase CTA, details and related products. | Current product option data and length validation are authoritative. Review widgets are visual targets only until real review data exists. No fixed bracelet specifications, effect claims or prices from fixture content. |
| `producto-sesion-2.html` | Booking product PDP at `/{locale}/products/[slug]` | Session product summary, real slot picker, duration/assignee information, purchase/reservation CTA and related products. | Slot availability, collaborators, prices, cancellation and meeting data come from booking services/configuration. No static calendar values. Review panels need real data or are an accepted deviation. |
| `sesiones.html` | Catalog of booking products and booking PDP/picker | Session-card and calendar visual language applied to the nearest supported product/catalog surfaces. | No exact public sessions index route or SessionsScreen contract is present. Do not add a route solely for this file; record full-page composition gap for separate product/upstream decision if needed. |
| `checkout-3.html` | `/{locale}/checkout` | Visual styling for existing checkout loading state; use the actual checkout page for functional states. | Capture contains only “Cargando tu carrito…” and no populated form/cart. No checkout field/layout blueprint can be inferred. |
| `pedido-confirmado.html` | `/{locale}/orders/[orderNumber]` | Confirmation hierarchy, real order summary and related booking information where current order/booking records support it. | No static customer/address/order, shipping tracking or appointment data. Any combined order/session presentation beyond current data is logged as a gap, not fabricated. |
| `cuenta-2.html` | `/{locale}/account` | Account overview, session summary, orders, tab navigation, join/cancel/calendar actions. | Use current account booking/order data and state. Preserve server-side ownership and cancellation rules. |
| `iniciar-sesion.html`, `registro.html` | `/{locale}/login`, `/{locale}/register` | Shared brand panel and current forms. | Do not reproduce test accounts, passwords or demo role controls. Keep authz, registration validations and terms/privacy controls unchanged. |
| `contacto.html` | `/{locale}/contact` and `/admin/contact` | Contact landing/form visual style, subject choices and privacy acknowledgement. | Use configured, approved contact channels, hours, location and response promises only. Existing rate limiting, consent and inbox are authoritative. |
| `privacidad.html` | `/{locale}/privacy` | Long-form legal page typography, section navigation and document hierarchy. | The text and statutory details are not source content; use the current governed legal-document system/version. |
| `admin-2.html` | `/{locale}/admin` | Admin overview cards, recent orders, sessions and inventory summary hierarchy. | Populate only from current dashboard queries. Static demo metrics/IDs/roles are not production data. Preserve permissions. |
| `admin-mensajes.html` | `/admin/contact` + `/admin/contact/[id]` | Contact inbox/detail panel, status and message reading composition. | Existing contact-message capability is the source of truth; static message is demo data. No separate customer ticket system is implied. |
| `colaborador.html` | `/admin/my-sessions` and shared AdminShell/AdminTemplate | Collaborator session list/detail, private notes and completion action. | Keep collaborator-scoped session permissions and private-note handling. Do not copy PII, meeting links or demo session actions. |
| `404.html` | `src/app/not-found.tsx`, `/{locale}/not-found.tsx`, ErrorTemplate | Branded error text, recovery actions and supported shell treatment. | Match appearance without copying every static footer route or business claim. Preserve localized error behavior. |

## 6. Proposed workstreams and gates

### Workstream A — Evidence and design handoff (Gate 0)

1. Copy the visual-spec template to `docs/planning/DHARMA-VISUAL-SPEC.md`.
2. Add every capture to the reference index and all page families to the coverage matrix. Record the `carrito.html` mislabel and checkout loading-only state explicitly.
3. Request user-approved logo, product/editorial images, font binaries/licenses and any standalone source assets. The HTML data URIs are visual evidence only until reuse is authorized; do not source substitutes.
4. Render the captures and app pages at consistent desktop `1440×900`, tablet `768×1024` and mobile `390×844` viewports where inputs allow. Record actual font load, CSS availability, image crops, viewport-specific behavior, and non-renderable states. Do not claim measured fidelity from DOM class names alone.
5. Build evidence-labeled design maps (Observed/Inferred/Decision/Unknown) for all required color tokens, dark mode, typography, spacing, shape/elevation, responsive behavior, assets, components, and states. No unsupported dark-mode inference.
6. Obtain design owner approval of the theme spec, visual priorities/deviations, final brand identity and asset/font use.

**Exit:** complete reference coverage and approved visual-spec handoff; missing inputs and accepted deviations are explicit; no unresolved choice is silently guessed.

### Workstream B — Current-stack fit and pack contract (Gate 1)

1. For each design family, inventory the current route, screen contract, slot, surface and component owner. Note closest stack surface when no exact page exists.
2. Implement the theme using current preset/ThemePack/CommerceScreensPack contracts. Use the existing landing and catalog screens/slots; consider supported PDP/checkout/order screen overrides only when the approved composition cannot be achieved with existing regions.
3. Treat the landing as an explicitly custom composition target. Use current LandingScreen props and slots for route-owned content; do not move DB access, booking, auth, consent, payment or legal behavior into the pack.
4. Style account/auth/admin/collaborator/error surfaces through current tokens and their existing templates. If specific portal composition requires a new contract, document that contract proposal and seek approval before expanding scope.
5. Inventory literal palette classes on in-scope surfaces. Estimate narrowly scoped semantic-token migrations; do not globalize changes without impact review.
6. Keep feature candidates (reviews, moon phase data, public sessions listing) separate from presentation. Record current-stack gap and upstream decision owner if a new capability is later requested. Downstream extensions require explicit risk acceptance.

**Exit:** every reference family mapped, every target surface assigned a supported pack/surface owner, approved custom compositions named, and any contract extension approved or recorded as a deviation.

### Workstream C — Theme preset and implementation

1. Add the Dharma preset with every required semantic color in light/dark and all supported token families. Use source declarations as evidence, then set final values from the approved spec. Complete contrast checks before enabling it.
2. Add approved font files through existing self-hosted asset/CSP conventions only if user-provided and licensed. If unavailable, document an approved local fallback; do not fetch remote fonts.
3. Register the pack and preset through current static allowlists, activation config and generated CSS workflow. Do not copy the compiled Tailwind output or runtime from the capture.
4. Implement slots and screen compositions to recreate the Dharma visual language: cream/ink/gold roles, display/body/script typography, cards, buttons, headers, footer, product tiles and editorial panels. Avoid tenant content in generic reusable components unless the pack is expressly branded and bundled for this deployment.
5. Apply the pack to landing, catalog, physical PDP, booking PDP, sessions-related existing surfaces, account, auth, order confirmation, contact/privacy, admin/collaborator and 404 as supported. Keep unsupported family segments in the coverage log.
6. Preserve existing product forms, product options, price/stock, cart, payment/consent, booking slot actions, account cancellation/join logic, contact submission, legal documents and staff permissions exactly as stack-owned.
7. Do not add page/feature controls for reviews, a dynamic moon phase, public session route, tracking, or customer messaging behavior without separate feature approval.

**Exit:** selected theme can be activated through the normal app path; every changed page family is visible under the pack; no route/domain behavior has been silently altered; asset/source/legal boundaries are respected.

### Workstream D — Visual validation and regression (Gate 2)

1. Capture app pages at the same browser/viewports/locale/device scale/color scheme/reduced-motion settings as reference captures where available.
2. Compare geometry, spacing, typography, color, image crop and responsive composition side by side and via overlays; pixel scores are diagnostic only. Use deterministic, approved product/content fixtures so content variation does not distort the review.
3. Review every capture in the coverage matrix. Mark exact match, partial match, blocked/non-comparable or accepted deviation with reason. The mismatched cart file and missing populated checkout must remain clearly labeled.
4. Test focus/keyboard, hover, selected/expanded, disabled, loading, empty/error, reduced motion, mobile forms and accessible image semantics on changed surfaces.
5. Regression-test storefront product/filter/cart/checkout/order, bookings/session actions, account ownership, contact inbox, legal/privacy behavior, admin role checks and collaborator/private-note boundaries.
6. Run theme CSS generation/check, design-system audit, catalog check if components change, typecheck, lint, unit/E2E and full verify commands supported on the implementation branch. Record actual output; do not claim checks that were not run.

**Exit:** design owner accepts screenshot matrix and documented deviations; stack behavior/security regressions are absent; required validation gates pass.

## 7. Capability candidates — detailed evaluation register

The theme does not implement the candidates below. Their presence in a static capture is not product approval. Before any candidate moves forward, prepare an evaluation record covering: customer/business problem and decision owner; exact current-stack reuse/gap; proposed data/API/state/actions; permission and privacy model; integrations, cost/failure handling and operations; acceptance and rollout/rollback; and upstream decision or named downstream owner/risk. Upstream decides whether/how reusable capabilities are added. Downstream implementations carry downstream maintenance and compatibility risk.

| Candidate | Current evidence/reuse | Questions and evaluation detail | Decision gate / theme treatment |
|---|---|---|---|
| **Product reviews, ratings and review submission** | PDP captures show review panels, ratings and customer-submitted review examples. No verified review persistence, moderation or rating aggregation model was established. | Evaluate display-only aggregates separately from review submission. Define eligible purchase/session proof, author identity, verification rules, moderation/reporting, fields/locales/length, abusive-content handling, rating calculation, aggregate freshness, edits/deletion/redaction, audit, privacy/retention, admin ownership and customer support. Identify which data is authoritative and whether this is reusable commerce functionality. | No fake review text, metrics, stars or submission form in theme. Promote only with product/moderation owner and an upstream feature decision (or documented downstream risk). Until then, keep design panels in visual coverage and log the unavailable data/interaction. |
| **Public session discovery/index** | Booking products, variants, booking availability and the PDP slot picker are supported. No exact public sessions-list route or SessionsScreen contract was found. | Determine whether customers need a distinct list beyond catalog filters/PDP. Specify discoverability, product/session taxonomy, availability freshness, collaborator public profile data, locale, query/filter/sort, pagination, SEO, selected-session handoff to current booking service, empty/error states and booking/payment authority. Compare using current catalog/PDP with proposing an upstream screen/route contract. | Do not add a route because `sesiones.html` exists. Recreate cards/calendar styling on current catalog/PDP where possible; record full-page mismatch. Promote only with product-owner confirmation and upstream route/screen decision or explicit downstream acceptance. |
| **Lunar-phase / dynamic spiritual content** | Landing capture contains a “current moon phase” feature; no moon-phase service or data model was found in the stack. | Decide whether this is approved static editorial copy, content-managed data, or a computed feature. If dynamic, identify an authoritative astronomical source/algorithm, time zone/date boundaries, locale, accuracy claim, update/cache cadence, fallback when unavailable, ownership, costs/licensing and cultural/editorial review. Define whether user input or personalization is involved and its privacy implications. | A visual block may be composed from user-approved static content. No live calculation, calendar data or spiritual efficacy claim is inferred. Promote dynamic behavior only after a defined data source, accuracy contract and upstream/downstream decision. |
| **Custom physical-product builder/configurator** | Physical PDP already has variants and product options, including text input; the reference shows a size choice and personalization note. | Compare every required choice with existing variant axes/options and the 200-character text contract. Determine whether each choice affects SKU/price/stock, fulfillment instructions, safety/moderation, order snapshot and admin processing. Define validation, localization, option combinations, cart editing, price integrity and compatibility with inventory. If existing product options suffice, no feature is needed; otherwise decide whether reusable schema/renderer changes belong upstream. | Use current variant/product-option capabilities only. Do not add a builder, new SKU model or custom pricing from visual alone. Promote after catalog/fulfillment owner approves requirements and upstream scope. |
| **Dharma-specific landing content management** | Current landing slots support story, featured products/categories, trust, FAQ and newsletter; captures show team/brand story and a lunar feature. | Separate visual composition from content management. Identify which content must be editable by store admin, the existing configuration/CMS source, locale support, publishing/preview/audit, image rights and data ownership. Decide if existing slots/content inputs cover the need or a new CMS/editor is being requested. | Theme can compose supported slots with approved content. No new CMS or admin editor is implied. Any authoring feature needs separate owner, data model, permissions and upstream decision. |
| **Additional dashboard metrics or admin actions** | Admin dashboard already shows orders, sales, sessions, users, and inventory summaries; admin modules cover products, bookings, contact and users. | Name the specific metric/action missing from current dashboard; define event/query source, numerator/denominator, time zone/window, currency/refund treatment, refresh/performance, role visibility and audit. Validate authorization against role/capability and collaborator revenue opacity. Determine whether an existing query can provide it or a new domain event/report is required. | Theme existing cards/tables with actual current data only. No demo figures or novel admin controls. Promote only for a named reporting need with data definition, permission tests and upstream/downstream owner. |
| **Customer-owned contact/ticket thread** | Public contact form persists messages; admin inbox supports staff response. No customer ticket-history portal was established. | Decide if a customer should see/reply to their contact conversation or if a distinct ticket domain is required. Define identity/guest linking, order association, public vs internal notes, thread/status transitions, attachments, notifications, assignment, spam controls, audit, privacy/export/deletion and admin ownership. Ensure customer A cannot read/reply to customer B’s message. | Theme current contact page and inbox only. No ticket list or fake conversation. Promote only after support owner and upstream decide whether to extend contact messages or create a distinct case capability. |

No candidate is committed by this plan. For each candidate the outcome must be one of: `not needed—current stack suffices`, `defer`, `propose upstream`, or `approve downstream with named owner and risk`. The design pack must not ship inert controls implying an unimplemented feature.

## 8. Risks, dependencies and open decisions

| Risk/dependency | Impact | Mitigation/decision |
|---|---|---|
| Relative font binaries absent | Font rendering may differ materially from the capture. | User supplies licensed files or approves fallback; retain font uncertainty in the spec until resolved. |
| Embedded imagery and rights unclear | Incorrect or unauthorized assets could ship. | User confirms approved reusable images/crops; no agent-generated or sourced substitutes. |
| 17 files have incomplete/mismatched states | False assumptions about cart, checkout or page structure. | Preserve the `carrito.html` mismatch and checkout loading state; use current stack screen as source for actual behavior. |
| Some portal surfaces are outside storefront pack keys | Exact page composition may not be possible through a ThemePack alone. | Use semantic tokens/current templates; record contract extension or accepted mismatch for approval. |
| Demo PII, credentials and operational data | Privacy, security and false production information. | Exclude all capture fixtures from app; use only controlled project test fixtures. |
| Legal and spiritual/product claims | Unauthorized legal text or efficacy/business promises. | Keep legal content stack-governed; product claims/contact content supplied and approved by owner. |
| Theme work expands into product features | Scope, security and migration risk increase. | Keep §7 candidates separate; require upstream decision or explicit downstream-risk approval before implementation. |
| Token changes affect other surfaces | Unintended global visual regressions. | Inventory consumers, keep component migration scoped, run broad screenshots and design-system checks. |

Before implementation, confirm: official public brand identity/domain; approved asset package and font license; target color-scheme/density support; theme owner/approver; prioritized review breakpoints; treatment of the `carrito.html` reference mismatch; and whether any capability candidate is explicitly promoted for upstream evaluation. No legal wording, contact claims, product claims, demo identities, prices or inventory are requested or inferred by this plan.

## 9. Release acceptance

- [ ] All 17 supplied captures are in the reference coverage matrix and grouped into design families.
- [ ] Approved visual spec records computed evidence, token map, fonts/assets, responsive layout, states, stack fit and deviations.
- [ ] A selectable bundled Dharma theme pack recreates as much of the approved visual design as current contracts allow.
- [ ] No route or feature was created solely because of an HTML filename.
- [ ] Every capability promoted beyond theme scope has a completed evaluation record and an upstream decision/proposal or explicit downstream owner/risk acceptance.
- [ ] Custom landing composition remains inside approved theme contracts and keeps route/domain behavior stack-owned.
- [ ] All prices, product details, booking states, order data, contact content and admin data are current stack-backed or explicitly approved.
- [ ] No demo credentials, customer/address data, fake reviews, fake stock or unapproved legal/contact/policy copy is present.
- [ ] Existing commerce, booking, account, contact, legal, privacy, admin and collaborator behaviors remain intact.
- [ ] Screenshot matrix reviewed; all gaps and accepted deviations recorded; responsive/a11y/design-system/regression gates pass.

**Current status:** planning only. Visual assets/font binaries and the rendered visual-spec approval are pending. No theme or feature work has started.
