# Electronics Retail Reference — Initial Visual and Stack Analysis

**Status:** Initial analysis complete; detailed theme plan drafted; no theme or feature implementation started.
**Brand spelling:** captures alternate between `Benu` and `Bune`; the approved identity is **Bune.mx**. The completed design handoff is [`BUNE-RETAIL-VISUAL-SPEC.md`](./BUNE-RETAIL-VISUAL-SPEC.md).
**Detailed plan:** [`BENU-RETAIL-THEME-IMPLEMENTATION-PLAN.md`](./BENU-RETAIL-THEME-IMPLEMENTATION-PLAN.md)
**Template/workflow:** [`THEME-VISUAL-SPEC-TEMPLATE.md`](../templates/THEME-VISUAL-SPEC-TEMPLATE.md) · [`THEME-REFERENCE-WORKFLOW.md`](../guides/THEME-REFERENCE-WORKFLOW.md)
**Evidence status:** DOM/content and class-name review complete; computed visual measurements, screenshot comparison, fonts and production imagery are **pending** because the referenced assets were not included.

## 1. Executive readout

This is a Spanish-Mexico consumer-electronics commerce experience for televisions (TCL/Hisense), with a public storefront, customer account, order/checkout flow, a customer-support/returns area and an internal admin panel. The 20 captures are approved visual design references and should all remain in the theme's visual coverage matrix. They group into repeatable templates—not 20 independent application routes. The goal of the pack is to recreate as much of their appearance/composition as the current stack supports, while recording unsupported regions instead of inventing behavior.

The repository already has strong foundations for the **storefront and basic commerce**: landing, catalog, dynamic product detail, cart, checkout, order confirmation, account, login, refunds/legal, product/inventory admin, dashboard, and contact inbox. The proposed design could be applied to those surfaces using the existing theme tokens and storefront composition.

The reference also depicts several **new operational capabilities** that the current app does not appear to provide end to end: customer return/warranty cases, carrier tracking and delivery appointments/manoeuvre status, customer-facing support tickets, SAT/CFDI fiscal profiles and invoice files, and merchandising/review data. ARCO has meaningful existing backend support, but the exact self-service form shown is not currently present as an account screen.

**Important limitation:** these HTML files reference, but do not include, the shared compiled stylesheet, WOFF2 font, or image directory. Therefore the exact palette values, typography, image choices/crops and screenshot-level visual fidelity cannot yet be established. Class names provide useful clues, not computed style evidence. This document records that boundary instead of inventing values.

## 2. Source inventory and evidence quality

The 20 supplied HTML captures were inventoried. There is no accompanying manifest or `/assets` directory in the attachment set. All pages refer to the same stylesheet `../assets/_next/static/chunks/00avi1yxla7bs.css` and a hashed WOFF2 at `../assets/_next/static/media/e8f2fbee2754df70-s.p.1dqa_6e_ad4sj.woff2`; the files themselves are absent. Product and home pages also reference `../assets/images/...`, which are not supplied. Screenshots at desktop/tablet/mobile viewports were not available or generated in this initial pass.

| Page family | Captures | Observed content/state |
|---|---|---|
| Storefront landing | `home.html` | Electronics hero, category shortcuts, promoted products, stock/pricing, trust/delivery claims and add-to-cart calls to action. |
| Product listing | `store.html` | TV catalog with brand/size/price/filter and sort controls; product grid and inventory messaging. |
| Product detail | `product-hisense-75.html`, `product-tcl-50.html` | Two static TV PDP examples with gallery, sale price, stock, postal-code delivery check, warranty/trust claims, specs, reviews and purchase CTA. |
| Account shell | `account.html` | Left navigation/account dashboard overview with orders, returns, support, fiscal profile and privacy/closure destinations. Static demo identity/role content appears. |
| Account detail sections | `account-orders.html`, `account-returns.html`, `account-invoice.html`, `account-support.html`, `account-arco.html` | Order/shipping and invoice history; return/warranty case; SAT fiscal profile form; ticket list; ARCO request and account closure. |
| Auth | `auth-login.html` | Login form plus visible demo-role shortcuts. These shortcuts are not a production auth pattern. |
| Cart/checkout/order result | `cart.html`, `checkout-2.html`, `checkout-success.html` | Two separate empty-cart/empty-checkout guards and one populated order-success/shipping-progress state. **No populated checkout-form state is included.** |
| Contact and legal | `contact.html`, `refunds.html` | Static contact channels/business information and a detailed returns/warranty policy. |
| Admin operations | `admin.html`, `admin-products.html`, `admin-returns.html`, `admin-support.html` | Revenue/stock dashboard, inventory management, return queue and customer-support ticket queue. These show sample metrics and data. |

The capture set contains several repeated shell elements (storefront header/search/account/cart/footer; account navigation; separate admin rail/top bar). Markup and class names are evidence. Missing CSS/font/image resources mean the current pass cannot certify their rendered measurements or asset appearance.

## 3. Observed visual direction (preliminary)

**Observed from markup/class names, not yet confirmed from computed styles:**

- Consumer-retail hierarchy: large product photography, product/model-led titles, sale/discount and rating badges, strong price and purchase actions, category/product discovery.
- Likely white/light-neutral storefront surfaces with blue actions and ink/dark text; class vocabulary includes `brand-blue`, `brand-ink`, `brand-gold`, `bg-surface-page`, `bg-surface-subtle`, and neutral/blue utilities.
- A named `container-bune` utility suggests a custom content-width/container convention. The shared header markup includes a 72px height utility and desktop nav breakpoints (`lg`, `xl`) in class names; computed measurements and actual mobile menu behavior still need the referenced CSS/runtime or browser renders.
- Admin uses a visibly different information architecture: dark/strongly branded left rail, operations nav, metric cards and dense tables. It should be assessed as an admin surface, not assumed to be a storefront slot.
- Account uses a left-side customer navigation and content panel; order/return/support/fiscal/privacy functions appear as related account sections.
- Custom class names include `shadow-1`, `shadow-2`, `shadow-3`, `brand-gold`, `brand-blue`, `brand-ink` and `container-bune`. Their actual values are in the missing CSS file and remain unknown.

### Token mapping status

| Design role | Evidence | Current stack fit | Current value/status |
|---|---|---|---|
| Page/card/elevated surfaces | `surface-page`, `surface-subtle`, `bg-white` classes | Existing semantic surface roles | Likely supported; exact source values unavailable. |
| Brand/action color | `brand-blue`, `text-blue-600`, `bg-blue-600` | `brandPrimary`/action/link roles can express it | Candidate mapping only; exact hex/hover/contrast unavailable. |
| Text/ink | `brand-ink`, `text-text-primary`, neutral text utilities | Existing foreground roles | Candidate mapping only; exact values unavailable. |
| Accent | `brand-gold`, gold icon fills | `brandAccent` can express one accent role | Candidate mapping only; contrast and intended usage unknown. |
| Borders/focus/status | Neutral and blue utility classes; custom focus/shadow names | Existing border/focus/status roles | Need computed CSS and state captures; do not infer all 64 required color values. |
| Typography | Next font variable class plus hashed WOFF2 preload | Theme supports font stacks | Actual family/weight file and license unavailable. |
| Spacing/layout | `container-bune`, 72px header, Tailwind responsive classes | Existing spacing/layout/density tokens cover most | Need measurements and tablet/mobile captures. |
| Elevation/shape | `shadow-1/2/3`, repeated rounded utility classes | Existing shape/elevation tokens likely cover it | CSS definitions and exact radii/shadow values unavailable. |

Do not create a final preset or promise visual fidelity until the stylesheet, font and intended image assets (or explicit approved replacements) are supplied and the template’s fixed-viewport comparison is completed. The current HTML does not establish dark-mode design.

## 4. Current-stack fit by page

| Reference | Existing route/component fit | What can be reused now | What is missing or must be decided |
|---|---|---|---|
| `home.html` | `/{locale}` landing + existing landing slots/screen | Hero, featured products/categories, trust/story/FAQ/newsletter and product CTAs. | Exact hero/category imagery and copy require assets/content. Stock, prices, discount badges and claims must come from real catalog/policy data; source fixture numbers are not reusable. |
| `store.html` | `/{locale}/catalog` | Live product list, search, category, stock, attribute facets, pagination and product cards. | Reference includes size/brand/price facets and merchandising controls. Existing UI exposes only part of the catalog contract; range filtering, rating sort, and bestseller/rating ranking require explicit query/data support. |
| Product Hisense/TCL captures | `/{locale}/products/[slug]` | Existing dynamic PDP supports physical product, variants, sale price, images, stock, product options, cart, metadata and SEO. | Postal-code delivery estimate, carrier/manoeuvre promise and delivery slot need a real fulfillment/availability service. Reviews/ratings have no verified review model. Do not hard-code sample ratings, inventory or specifications. |
| `cart.html`, `checkout-2.html` | `/cart`, `/checkout` | Empty cart and empty-checkout guards already exist; real checkout uses current cart and consent/payment path. | Both references show empty states; neither specifies a populated checkout layout. The “12 MSI” payment presentation is not a generic product/checkout field and needs provider/configuration confirmation. |
| `checkout-success.html` | `/orders/[orderNumber]` OrderConfirmationScreen | Existing authorized order page has items, totals, payment/order status and secure order proof. | Shipping timeline, Estafeta tracking, GPS/manoeuvre progress and invoice file attachment are not backed by current order/shipment data. The mock order/address/customer values are fixtures. |
| `auth-login.html` | `/login` and `/register` | Login/registration, session checks, MFA and role authorization already exist. | Remove demo role-switch shortcuts from any production interpretation. The current app’s auth flows are authoritative; don’t re-create admin access from public UI. |
| Account overview/orders | `/account`, `/orders/[orderNumber]` | `AccountSurface` and account order list, order detail, guest/account authorization and downloadable deliverables exist. | Reference left-nav hierarchy can be composed, but account is not currently a replaceable ThemePack screen. Shipment tracking/fiscal files need backend data. |
| Account ARCO | account security/privacy + `/admin/arco` | Privacy request lifecycle, admin ARCO queue, data export, rectification and account deletion exist. | The exact customer self-service form/list view is not wired as an account surface. If this visual is selected, evaluate the presentation within existing privacy services and safeguards; governed legal/process behavior remains stack-owned. |
| Account returns | No exact current account feature | Account shell/order ownership can be reused. | No returns feature is implied. If selected as a product requirement, evaluate a returns/warranty domain against the current payment, order, privacy and admin architecture before proposing upstream work. |
| Account fiscal invoice | No exact current feature | Existing order/billing address and legal infrastructure are a foundation only. | No invoice feature is implied. A future proposal could evaluate profile capture and a supported issuance/integration path; treat fiscal data as protected customer data. |
| Account support | Contact form/admin contact inbox | Contact messages are persisted, consent/rate limited, and staff can respond/manage the inbox. | No customer-facing ticket list/thread/reply view is apparent. If selected, evaluate extending the current inbox or adding a distinct feature; the HTML does not decide the architecture or SLA. |
| `contact.html` | `/contact` | Contact submission and admin inbox are real. | Contact channels and business details must come from approved configuration/content; the capture itself has no contact form. |
| `refunds.html` | `/refunds` governed legal document | Legal document/version system supports styling and published policy content. | The HTML can inform visual treatment only. Governed legal-document content and regulatory requirements come from the stack and approved content, not this capture. |
| `admin.html` | `/admin` dashboard + `AdminShell`/`AdminTemplate` | Existing admin dashboard, order/product/inventory/job/booking metrics and tables. | New return/ticket metrics require real domain data; current revenue/stock stats will not match demo values. Admin screens are not part of the storefront ThemePack screen registry. |
| `admin-products.html` | `/admin/products`, `/admin/inventory`, product edit | Product CRUD, images, variants, attributes, options and inventory adjustment exist. | Reference includes product cost in USD; current product variant schema is price-only. Add cost/margin fields only with explicit accounting/security requirements; never display revenue/cost to unauthorized roles. Exact single-screen inventory design may need composition changes. |
| `admin-returns.html` | No current returns queue | Admin shell/data table/status patterns can be reused. | No returns feature is implied. If selected as a product requirement, evaluate the domain and staff actions through the stack-first/upstream process in §5. |
| `admin-support.html` | `/admin/contact` contact inbox | Persisted customer messages, staff replies/internal notes, tags, assignment and status actions can cover a basic inbox. | A proper order-linked support ticket portal may require schema/API/UI expansion beyond the contact inbox. Confirm if a ticket is a contact conversation or a distinct service case. |

## 5. Capability gaps to evaluate separately from styling

**These are stack-gap findings and evaluation candidates, not requirements inferred from the HTML.** The reference pages communicate approved visual/brand direction only; they are not system, schema, API, workflow, policy or security blueprints. For each candidate below, first determine whether the current stack already provides a supported capability or whether an upstream feature should be proposed. The upstream project decides whether and how a reusable feature is provided. A downstream implementation may add its own feature, but owns its maintenance, compatibility and operational risk. Do not imply a candidate is committed to this release until scope is approved.

1. **Returns and warranty candidate:** current stack fit is partial/no dedicated return-case lifecycle. If evaluated, consider order-item linkage, eligibility inputs, reason/remedy, pickup/inspection, refund/replacement coordination, communications and audit. Refunds must use the existing payment-provider integration path; an order status change is not a payment refund. The reference’s specific time windows, warranty coverage and freight promises are not requirements.
2. **Shipping/tracking/manoeuvre candidate:** current orders contain address snapshots and basic lifecycle status, but no evident carrier tracking-event capability; physical logistics fields are marked future-facing. If evaluated, define an upstream-compatible carrier/fulfillment integration and data contract before adding any specific milestones. GPS, scheduled delivery, “any floor” service and carrier names in the capture are examples, not requirements or approved claims.
3. **SAT/CFDI candidate:** no CFDI issuance subsystem was found. If evaluated, determine the appropriate integration boundary for fiscal profile, SAT catalog validation, invoice issuance, XML/PDF delivery and provider reconciliation. The capture does not prescribe a schema or provider.
4. **Customer support candidate:** the stack already has a persisted contact-message/admin-inbox capability. Evaluate whether that capability should be extended for authenticated customer threads, order association, assignment/status, notifications and audit, or whether a distinct ticket feature is warranted. The screenshot does not decide that architecture.
5. **Customer ARCO self-service candidate:** the stack has privacy request services and an admin queue, alongside account deletion/rectification safeguards. Evaluate whether authenticated request creation/list/status is an upstream gap; retain current stack privacy safeguards. The capture does not define identity verification or legal process.
6. **Retail data and merchandising candidates:** the stack already has products, variants, attributes, inventory, price and catalog sort primitives. Evaluate any remaining needs separately: canonical brand/size facets, sale-price semantics, review/rating data and aggregation, ranking/bestseller criteria, or cost/margin fields and their access controls. These are feature/data-model candidates, not inferred requirements. The references do not define sources of truth, calculations, permissions or freshness expectations.

A later plan should distinguish (a) presentation work implementable with current supported stack contracts, (b) upstream feature proposals, and (c) downstream-only extensions taken at downstream risk. Keep presentation and domain-feature scope separable; do not add behavior merely to imitate static reference states.

## 6. Reference content handling and stack boundaries

- **Brand identity is inconsistent in the captures.** Titles/meta mostly say `Benu.mx`; body/navigation and contact/legal content frequently say `Bune.mx`/`BUNE`; canonical URL metadata and email domains also vary. Treat this as an asset/content question for the user, not an invitation to choose a brand spelling, legal entity, domain or contact details.
- **Sample content is fixture evidence only.** Product stock/counts/prices, discounts, review aggregates, customer names/addresses/RFC, order and ticket IDs, admin email, carrier/tracking numbers, metrics, and delivery/warranty claims should not be treated as production facts or implementation specifications. Use only approved assets/content and stack-backed data in any later work.
- **Demo access is not a design requirement.** The login capture exposes demo-role shortcuts and the account/admin captures show a fixed administrator identity. Do not reproduce those fixtures; preserve the current stack’s server-controlled authentication, authorization and capability checks.
- **Untrusted review content:** one captured review string resembles an HTML/script test payload. It is fixture content, not a requested feature. Any future user-generated content must continue to use the stack’s safe handling/rendering conventions.
- **Legal and regulatory content is stack-driven.** Legal pages, required disclosures, privacy/retention behavior and regulatory wording come from the stack’s governed legal/compliance mechanisms and approved content—not from these visual references. Do not import or derive legal terms, deadlines, guarantees or deletion promises from the captures. Any brand-specific contact/business copy must be supplied or approved separately.
- **Admin data boundaries remain stack-owned.** Preserve existing role-based access, collaborator revenue opacity and privileged product/customer data boundaries. Static visible controls or figures do not authorize changes to those rules.

## 7. Theme architecture and remaining evidence

A token preset can represent the high-level retail palette/typography/shape once exact CSS/resources are available. The current theme pack is storefront-focused: 14 storefront slots and 10 CommerceScreen contracts exist, while admin and account have their own surface contracts (`AdminShell`, `AdminTemplate`, `AccountSurface`) but are not screen-pack override keys. A storefront pack can style the public header/footer/home/catalog/PDP; it cannot by itself replace the account/admin templates. Account/admin can still inherit global token values where their components consume semantic tokens, but fidelity may require migrating literals or deliberately extending the surface theming contract.

Before a theme plan is drafted, obtain or approve:

- The shared CSS file (`00avi1yxla7bs.css`) and referenced WOFF2 font asset, or a clear permission to use approved replacements.
- The image/logo assets referenced under `../assets/images/`, with rights/source, crop intent and alt text; otherwise provide replacements.
- Canonical brand spelling/legal entity/domain, brand color values, logo variants, font license/weights and target viewport screenshots (or permission to render the source build once its referenced assets are available).
- Confirmation of which account/admin/business capabilities are genuinely in scope for this release versus visual concepts only.

**Current visual sign-off:** `Evidence extracted — partial; screenshot comparison blocked on missing CSS/font/image resources and viewport references.`
**Current implementation status:** `No theme pack or product functionality implemented.`
