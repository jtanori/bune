# Dharma — Reference Pages and Current-Stack Analysis

**Status:** Analysis complete; detailed theme plan drafted; no theme pack, route, or feature implementation started.
**Detailed plan:** [`DHARMA-THEME-IMPLEMENTATION-PLAN.md`](./DHARMA-THEME-IMPLEMENTATION-PLAN.md)
**Reference-to-pack rule:** all 17 supplied captures are approved visual targets. The future theme pack should recreate as much of their appearance and composition as current stack contracts allow. HTML filenames do not request application routes or features.
**Related:** [Theme reference workflow](../guides/THEME-REFERENCE-WORKFLOW.md) · [Visual spec template](../templates/THEME-VISUAL-SPEC-TEMPLATE.md) · [Design-system contributor guide](../guides/DESIGN-SYSTEM-CONTRIBUTING.md)

## 1. Executive findings

The captures present **Dharma Kadabra**, a Spanish-language Mexico storefront for physical ritual/wellness goods and bookable spiritual-reading sessions. The visual system is warm, editorial and spiritual: cream and parchment surfaces, dark ink, antique gold accents, serif display typography, sans-serif UI/body text, and script accents. The pages share a storefront shell, with distinct customer, admin and collaborator surfaces.

The current stack already has relevant foundations: a landing page and storefront slots; product catalog and dynamic PDPs; physical and booking product types; product options; cart/checkout/order confirmation; customer accounts with bookings, orders, deliverables and security; admin dashboard, product, order, booking, contact and user surfaces; collaborator booking/session tools; contact inbox; legal-document/privacy handling; and a shared error/404 template. This makes the captures useful as a **visual pack target**, not a request to recreate the static-site routing or code.

**All 17 files belong in the visual coverage matrix.** Group related pages into families and map each family to the closest existing stack surface. Do not create one application route per file. In particular, the file named `carrito.html` has a `Tienda · Dharma Kadabra` title and storefront product-grid content, apparently duplicating `tienda-2.html`; it is not evidence of a cart layout. `checkout-3.html` contains only a “Cargando tu carrito…” state. Preserve these evidence mismatches rather than assuming missing states.

The repository has mature booking and collaborator foundations, unlike a simple catalog-only stack. The main visual-fit constraints are that the exact landing/session/account/admin compositions are not all available as theme-pack keys, a dedicated public sessions listing route is not present, product reviews have no established review data model, and the supplied checkout capture is only a transient loading state. Any missing capability remains a separately evaluated candidate; the stack wins.

## 2. Evidence inventory and quality

The supplied set contains exactly these 17 HTML captures:

`404.html`, `admin-mensajes.html`, `admin-2.html`, `carrito.html`, `checkout-3.html`, `colaborador.html`, `contacto.html`, `cuenta-2.html`, `iniciar-sesion.html`, `inicio.html`, `pedido-confirmado.html`, `producto-fisico-2.html`, `producto-sesion-2.html`, `privacidad.html`, `registro.html`, `sesiones.html`, `tienda-2.html`.

The captures contain inline compiled CSS, inline/data-URI imagery in several pages, and CSS `@font-face` references to local Playfair Display, Montserrat and Allura font files. The attached set is HTML-only; those relative font-file assets are not supplied as separate files. Some captures embed sizeable data-URI images, but the HTML does not establish whether those originals are approved production assets or licensed for reuse. No desktop/tablet/mobile browser screenshots or viewport rendering comparison was performed in this analysis. Source CSS/classes are evidence; computed geometry, actual font loading, responsive behavior and crop/focal intent remain unverified.

| Page family | Capture(s) | Observed content/state |
|---|---|---|
| Error state | `404.html` | Branded “Este camino no existe” message, home/store actions, shared navigation/footer and cookie preferences entry. |
| Admin dashboard | `admin-2.html` | “Hola, Administración”; revenue/order/session/user counts, recent orders, upcoming sessions and low inventory. Static demo figures and records. |
| Admin messages | `admin-mensajes.html` | Contact inbox/detail with a custom jewelry enquiry and demo sender/message. |
| Collaborator | `colaborador.html` | Paola’s assigned upcoming session, customer email, meeting link, mark-complete action and private notes form. |
| Storefront landing | `inicio.html` | Editorial hero, brand/story sections, moon-phase feature, session/product discovery, team profiles, trust/benefit regions, newsletter/footer. |
| Catalog/store | `tienda-2.html` and `carrito.html` | Both files have `Tienda` title/content and a product grid; `carrito.html` appears to be a duplicate/misnamed store capture, not a cart. Includes search/filter/sort patterns and 21 embedded image elements. |
| Cart/checkout | `checkout-3.html` | Transient “Cargando tu carrito…” state under checkout title. No populated checkout form or cart contents shown. |
| Customer account | `cuenta-2.html` | Demo customer profile, upcoming session and join/cancel/calendar actions, recent orders, and account navigation. |
| Auth | `iniciar-sesion.html`, `registro.html` | Login and account creation, shared illustrated/brand panel; login exposes development demo credentials. |
| Order confirmation | `pedido-confirmado.html` | Demo order containing both a physical product and a session, payment total, customer/address, session info, tracking promise and next actions. |
| Product detail | `producto-fisico-2.html`, `producto-sesion-2.html` | Physical bracelet PDP with variants/custom text option/review panels; session PDP with booking calendar, duration/assignee, reviews and related items. |
| Sessions discovery/booking | `sesiones.html` | Session marketing cards and an embedded calendar/date-selection flow with how-it-works content. |
| Contact | `contacto.html` | Contact form with subject, message, privacy acknowledgement and static contact channel/hours/address claims. |
| Privacy/legal | `privacidad.html` | Long-form privacy document with section navigation, data-purpose/retention/ARCO headings and business contact footer. Content is not a legal source for implementation. |

### Evidence caveats

- Several HTML files are full compiled captures, not source design files or portable components. Forms contain server-action markers/React serialization artifacts; these are not implementation contracts.
- Static sample names, emails, customer addresses, appointment links, order IDs, product prices, reviews, revenue and stock are fixtures. Do not import these as production content or test accounts.
- `carrito.html` and `checkout-3.html` do not show the named page’s expected complete state: the former is storefront/catalog content; the latter is a loading-only screen. A real cart and populated checkout design are therefore not evidenced here.
- CSS shows local font URLs, but the font binaries are not separate supplied files. Embedded images are present in some HTML, but rights, intended final use, asset selection and approved crops are not established.

## 3. Observed visual language (preliminary source evidence)

The inline CSS declares these source values/roles; they are **not** final theme-token decisions and have not been validated from computed browser styles:

| Source role | Observed source CSS value/name | Confidence/limit |
|---|---|---|
| Main cream | `--color-cream: #f7f0e4` | Observed in embedded CSS declaration; actual page rendering still needs viewport review. |
| Secondary cream | `--color-cream-2: #efe6d6` | Observed in embedded CSS declaration. |
| Ink | `--color-ink: #1f1b16` | Observed in embedded CSS declaration. |
| Gold | `--color-gold: #c9a45c`; light `#e3c78f`; dark `#9a7835` | Observed in embedded CSS declarations; contrast and semantic use must be evaluated against the app’s token system. |
| Display/body fonts | `Playfair Display Variable`, `Montserrat Variable`; `Allura` appears for script accents | Font-face declarations reference local WOFF2/WOFF paths. Font binaries are absent from the attachment set and actual font loading is unverified. |
| Shape/elevation | Repeated rounded controls/cards; classes include `shadow-card`, `shadow-soft`, `btn-gold` | CSS establishes named utilities but exact representative rendered geometry and responsive behavior still need browser comparison. |
| Responsive rules | Embedded CSS includes 40, 48, 64 and 80 rem media breakpoints | Source breakpoints are visible; layout behavior at those widths has not been rendered/captured. |

Visual hierarchy cues include generous whitespace, serif editorial headings, handwritten/script accents, cream backgrounds, ink text, gold buttons/badges, product/story photography, pill labels, cards and shared navigation/footer. Admin and collaborator layouts are denser operational surfaces and should retain their stack-owned role/data boundaries even if their visual treatment adopts the same design language.

Do not use the values above as an approved preset without completing the visual-spec review, font/asset approvals, dark-mode decisions, and full semantic contrast mapping. No dark-mode design evidence was supplied.

## 4. Current-stack fit by reference family

| Reference(s) | Closest existing stack surface(s) | What the stack already supports | Visual/contract fit and limitations |
|---|---|---|---|
| `inicio.html` | `/{locale}` landing (`LandingScreen`) and storefront slots | Landing route; hero, featured products/categories, trust/story/FAQ/newsletter regions and typed screen composition. | Strong foundation for the editorial landing composition. Map moon-phase, founder/team and other custom sections to existing content/slots where possible. A bespoke landing screen composition is within the approved theme-pack pattern when needed; dynamic lunar data or new business behavior is not implied by a static feature block. |
| `tienda-2.html`, `carrito.html` | `/{locale}/catalog` | Search, category, stock, product attributes, pagination, sort primitives, product cards and catalog screen pack. | The two captures look like the same catalog design. Recreate the catalog layout with live stack data. Do not assume `carrito.html` represents the current cart. Confirm catalog facet/sort contracts before displaying any controls not backed by them. |
| `producto-fisico-2.html` | `/{locale}/products/[slug]` | Physical products, variants, price/sale display, images, stock, product options (including text), cart and buy actions. | Strong PDP fit; custom bracelet size/personalization can be represented only through existing product-option contracts/data. No verified review aggregation exists; review panels are visual targets but cannot be populated with fake reviews or counts. |
| `producto-sesion-2.html` | Booking product at `/{locale}/products/[slug]` with booking picker | Booking product type, variants, availability/slot selection, reservation/payment service and meeting/session workflows. | Strong capability fit for booking PDP. Recreate styling around the real picker and state; do not hard-code dates, collaborator, price, cancellation terms or availability from the capture. |
| `sesiones.html` | Catalog of booking products and booking PDP/picker | Booking products and picker exist; session discovery can be served from current product/catalog surfaces. | No exact public sessions-list route or `SessionsScreen` contract was found. Keep the file as a visual target, map its cards/calendar styling to existing catalog/PDP surfaces where possible, and document any unmatchable full-page composition. Do not create a new route solely because this capture has its own filename. |
| `carrito.html` (filename only) | Catalog, based on title/content; actual cart is `/{locale}/cart` | Real cart service/page exists. | This HTML does not establish the cart visual design. Theme the stack’s cart using its own layout/contract and record the capture as mismatched/ambiguous; do not infer cart design from product-grid markup. |
| `checkout-3.html` | `/{locale}/checkout` | Real checkout, payment-provider, consent and validation flows. | Only a transient loading state is captured. Preserve the real checkout; use its current contract and document that a populated checkout visual match is not possible from this file. |
| `pedido-confirmado.html` | `/{locale}/orders/[orderNumber]` | Authorized order detail/confirmation, item/totals/payment data and account/order links. Bookings are also a supported domain. | Style available order-backed data only. A combined physical-order/session summary should be matched where current data supports it; do not invent carrier tracking, shipping milestones, meeting links or customer details. |
| `cuenta-2.html` | `/{locale}/account` | Customer account tabs include overview, sessions, orders, deliverables and security; session list includes meeting access. | Strong account capability fit. Reuse existing booking cancellation policy/state and account ownership; theme the existing tabs rather than adding static demo content. |
| `iniciar-sesion.html`, `registro.html` | `/{locale}/login`, `/{locale}/register` | Authentication, registration, role checks, MFA/security and return paths. | Shared illustrated/brand panel can be styled through current auth surface/components or a scoped surface extension. Never reproduce demo shortcuts/passwords or fixed user identities. |
| `colaborador.html` | `/admin/my-sessions`, `/admin/my-profile`, shared `AdminShell`/`AdminTemplate` | Collaborator-scoped sessions, notes, completion action, meeting links and assignment authorization. | Strong role/workflow fit. Preserve collaborator session scoping and private-note visibility. These pages are admin portal surfaces, not storefront slots. |
| `admin-2.html` | `/{locale}/admin` | Dashboard, order/session/inventory/user summaries and admin shell. | Recreate card/table visual hierarchy using current query-backed metrics. Do not copy fixture revenue, user counts, recent orders, stock levels or dashboard claims. |
| `admin-mensajes.html` | `/admin/contact` and `/admin/contact/[id]` | Persisted contact messages, staff replies/notes, tags, assignment/status actions and inbox query. | Strong basic message-inbox fit. Static message is fixture content; retain capability checks, audit, filtering and privacy boundaries. |
| `contacto.html` | `/{locale}/contact` | Contact form, consent/rate limiting, persistence and administrative inbox. | Strong form/surface fit. The capture’s contact details, service hours, address, response-time promise and any custom jewelry offer need approved content; they are not theme data. |
| `privacidad.html` | `/{locale}/privacy` governed legal page | Versioned legal documents, privacy/ARCO processes, legal warnings and required consent behavior. | Recreate document hierarchy/typography only. The page’s wording, legal basis, dates, entity/contact details and retention claims are not implementation inputs; use current stack-governed legal content. |
| `404.html` | `src/app/not-found.tsx`, `/{locale}/not-found.tsx`, `ErrorTemplate` | Shared error/404 surface with localized actions. | Strong surface fit. Apply approved visual treatment while preserving the safe route and current error behavior; do not copy all static footer links without route/content approval. |

## 5. Stack-backed behavior to preserve

- **Theme architecture:** 14 typed storefront slots and 10 CommerceScreen keys exist. Landing, catalog, PDP, checkout, order confirmation, institutional/legal, contact and privacy screens use supported composition paths. Theme packs are statically bundled and allowlisted; they are not arbitrary HTML/CSS imports.
- **Distinct portal surfaces:** `AccountSurface`, `AdminShell` and `AdminTemplate` are implemented but are not storefront CommerceScreen pack keys. Global semantic tokens can theme components that consume them; complete portal layout replacement requires its own supported contract/scope decision. Use existing surfaces first.
- **Commerce:** preserve product/variant/options source of truth, cart, server-validated checkout, current payments, orders, delivery/consent and ownership checks. The references do not establish new prices, categories, stock or shipping rules.
- **Sessions:** booking availability, reservation/payment, cancellation rules, bookings, meeting links and account session display already exist. Reuse these workflows. No static selected date, assigned reader, cancellation terms or join URL becomes live data.
- **Collaborator/admin:** current RBAC and assigned-session scope remain authoritative. Preserve private collaborator notes and collaborator revenue opacity. Static admin controls do not authorize new operations.
- **Contact:** use the persisted contact-message/inbox capability. The capture does not authorize additional customer-support ticket architecture.
- **Legal/privacy:** current governed legal documents, privacy safeguards, consent and retention behavior win. The reference’s legal text is visual-only input and must not replace or override stack content.

## 6. New capability candidates to evaluate separately (not inferred requirements)

The following items are stack-gap observations/candidates, not implementation instructions. First validate each against current stack contracts. Upstream decides whether shared functionality is provided and how; a downstream fork may implement locally at its own maintenance/compatibility risk. None belongs to theme implementation by default.

| Candidate | Current-stack finding | Evaluation question | Theme-only treatment |
|---|---|---|---|
| Product reviews/ratings | Reference PDPs show reviews/ratings; no verified review domain/aggregation found. | Is moderated, attributed review data an upstream feature? What controls, privacy, audit and aggregation rules are needed? | Keep review areas in the visual reference matrix; do not display fabricated reviews/ratings. Record unavailable data as a visual deviation. |
| Public sessions landing | Booking products and PDP picker exist; no dedicated public sessions-list route/screen contract was found. | Is a reusable session discovery surface required upstream, or is current catalog/PDP sufficient? | Map visual patterns to current surfaces; no route solely from `sesiones.html`. |
| Lunar phase or dynamic spiritual content | Landing capture displays a “current moon phase” block; no such data service was established in this analysis. | Is this static approved editorial copy, content-managed data, or a new calculated/dynamic capability? | Reproduce appearance only with approved supplied content; do not invent a live calculation. |
| Storewide custom product configurator | Physical PDP already supports product options and text options. | Do current option types cover actual approved personalization needs? Any extension is a product/catalog decision. | Use existing options; do not add arbitrary configurator behavior. |
| Customer review submission | No review persistence/moderation found. | Is customer-submitted review collection required, and who owns moderation/abuse controls? | No review form/actions from screenshots. |
| Additional admin summaries/actions | Existing admin dashboard and admin modules provide much of the depicted surface. | Confirm any genuinely missing metric/action has a current domain source and authorized owner before upstreaming. | Recreate layout using current data only; no fixture figures or new controls. |

## 7. Content, asset and security boundaries

- **Identity:** captures name the storefront `Dharma Kadabra` and show `dharmakadabra.com` email addresses. Confirm official display spelling, canonical domain, logo variants and legal entity/contact details with the owner before using them in shipped UI. The project label “Dharma” alone does not approve all captured identity strings.
- **Images:** some captures embed product/editorial imagery as data URIs. Treat the embedded files as visual evidence, not automatically approved production assets. Use user-approved assets; do not source or invent replacements. Confirm rights, crop, alt text and optimization before pack inclusion.
- **Fonts:** CSS declares Playfair Display Variable, Montserrat Variable and Allura, with relative font-file paths. Request the font files/license or explicit approval for a fallback. Do not assume the references include accessible local font binaries.
- **Demo data/access:** exclude the visible test accounts/passwords, `*.test` addresses, Camila/Paola/Valeria identities, order IDs, addresses, appointment/link tokens, inbox message, reviews and admin figures from production code and reusable theme assets. Preserve current server-side authentication and permissions.
- **Untrusted user content:** customization notes, contact messages and review text are user-generated content. Continue using stack validation, escaping, safe rendering, rate limits and privacy controls; HTML is not a sanitizer/security design.
- **Legal copy:** the privacy capture contains statutory references, processing purposes, retention and business identity text. It is not authoritative. Legal pages and regulatory content remain driven by the stack’s governed legal/compliance mechanisms and approved content.
- **Business claims:** shipping, secure checkout, “miles” of customer trust, cancellations, response times, session summaries, product effects and offers must be approved and stack-backed. Do not transform static claims into operational commitments.

## 8. Visual pack approach and required follow-up evidence

The approved deliverable is a theme pack, not a replica app. Complete a Dharma visual spec from the shared template before implementation:

1. Include **all 17 captures** in the coverage matrix and group them into landing, catalog, physical PDP, booking/session, cart/checkout/order, customer/auth, contact/legal, admin/collaborator and error families.
2. Capture or receive source screenshots at desktop `1440×900`, tablet `768×1024` and mobile `390×844` where possible. Record browser/device scale, locale, color scheme, reduced-motion, font load and missing states. The current analysis did not perform browser rendering.
3. Extract the actual image assets from the provided captures only if approved; register source, rights, dimensions, intended use, focal point, alt text, optimized asset path and approval. Do not commit the full HTML captures or large data URIs as runtime assets.
4. Complete token mapping for all required semantic colors and all other token families. Treat observed cream/ink/gold and font-family declarations as source evidence, not finalized tokens. Design/approve dark mode and contrast explicitly.
5. Map each visual family to existing ThemePack slots, CommerceScreen contracts or portal surfaces. Where custom composition is required, use supported screen/slot contracts and preserve route-owned content/actions. Identify portal contract limits without assuming a storefront pack replaces admin/account structures.
6. Keep feature candidates in §6 separate. If a candidate is promoted, record the upstream decision/issue or downstream owner and risk; do not slip its schema/actions into a theme patch.
7. Compare implementation screenshots against all applicable references at the same viewport/settings. Log blocked/non-comparable references, missing assets/fonts, unmatched states and accepted deviations. “Visually matched” requires review; a valid pack alone is not visual sign-off.

**Current visual status:** source CSS declarations and DOM/content inspected; rendered measurements and viewport comparisons pending.
**Current implementation status:** no theme pack, route, feature, or asset migration started.
