# Design-system stream contracts — proposed v1

**Status:** Draft for Stream A/B/C agreement
**Scope:** ISS-202–ISS-205 parallel implementation
**Authority:** `docs/specs/DESIGN-SYSTEM_SPEC.md`, ADR-034, and the current screen/slot registries

This document freezes the seams between the three streams. It does not change route ownership,
authorization, commerce behavior, the screen registry's key set, or the ISS-200 token foundation.

## Cross-stream rules

1. **Routes own data and behavior.** Pages/services authorize, fetch, mutate, redirect, validate, and
   choose the active state. Surfaces receive presentation props and compose regions; they do not
   perform those route duties.
2. **State is route-authored.** Shared state vocabulary is:

   ```ts
   export type SurfaceState = "ready" | "loading" | "empty" | "error" | "unauthorized";
   ```

   A surface may accept route-rendered content for the active state. An explicitly present
   `stateContent[state]` entry takes precedence even when its value is `null`; only an absent entry
   falls back to `children`. It must not invent an empty or error state that contradicts what the route
   knows. Error regions use `aria-labelledby` to reference the localized heading when rendered.
3. **Density is global.** `data-density="comfortable|compact"` on `<html>` is authoritative. Do not
   add a competing `density` prop to individual shells or templates. Components use existing density
   tokens; they do not branch on density in markup.
4. **Server/client boundary.** Surfaces are Server Components by default. `ReactNode` regions may be
   supplied by a route, including client controls. Event handlers and state remain inside client
   controls; do not pass arbitrary callbacks or non-serializable domain objects through a Server
   Component boundary.
5. **No business-rule changes.** In particular preserve checkout consent, legal publication/integrity
   warnings, MX statutory identity, auth/RBAC, collaborator revenue opacity, and the existing order
   submission path.

## Stream A — ISS-202 forms and auth routes

### `AuthTemplate`

```ts
export interface AuthTemplateProps {
  locale: string;
  title: string;
  description?: string;
  children: React.ReactNode; // route-owned form and validation UI
  footer?: React.ReactNode;  // route-owned register/login links or help
  state?: SurfaceState;
}
```

**Contract:** render card → heading/description → `children` → optional footer. `login`, `register`,
owner setup, and product forms retain their existing actions, field names, validation, redirects, and
MFA/owner-only boundaries. The template does not receive an action callback, session, user role, or
credentials. `locale` is presentation/routing context, not an authorization input.

**Ownership:** Stream A owns the exact ISS-202 route/form files. It may consume `AuthTemplate`, but does
not edit its implementation or any Stream B shell. For `admin/products/new/page.tsx`, Stream A owns
markup only; coordinate with ISS-170 before editing, and never overlap concurrent edits to that file.

## Stream B — ISS-203 admin and account surfaces

### Navigation and shell

```ts
export interface AdminNavigationItem {
  href: string;               // already locale-aware
  label: string;              // already translated by the route/layout
  current?: boolean;
  icon?: React.ReactNode;     // decorative; links still have visible text
}

export interface AdminShellProps {
  locale: string;
  navigation: readonly AdminNavigationItem[]; // server-resolved and role-filtered
  children: React.ReactNode;
}
```

The shell renders admin chrome and the supplied navigation. It does not fetch, authorize, infer
capabilities from a client role, or filter sensitive page data. Route/layout guards remain authoritative;
filtered navigation is only presentation. It reads density from the root HTML attribute.

### Page template

```ts
export interface AdminTemplateProps {
  title: string;
  description?: string;
  breadcrumbs?: readonly { label: string; href?: string }[];
  actions?: React.ReactNode;
  toolbar?: React.ReactNode;
  state?: SurfaceState;
  children: React.ReactNode;
}
```

`AdminTemplate` composes one page's header/actions/toolbar/state/content inside `AdminShell`. A page
must keep its existing route-side authorization, server data projection, pagination/filter behavior,
and collaborator monetary-data exclusions. `AdminShell` does not own `pageHeader`; that belongs to
`AdminTemplate` so shell chrome stays reusable.

**Ownership:** Stream B owns admin presentation TSX except the five exact Stream A files, plus the
account route. It owns density behavior for admin consumers. Stream A's migrated files count toward
ISS-203's combined coverage; Stream B must not overwrite them.

## Stream C — ISS-204 storefront screens and slots; storefront slice of ISS-205

### Storefront content surface

```ts
export interface StorefrontTemplateProps {
  state?: SurfaceState;
  stateContent?: Partial<Record<SurfaceState, React.ReactNode>>;
  children: React.ReactNode;
}
```

This is a **storefront page-content** surface, not the localized root shell. The locale layout also
wraps account/admin routes, so global Header/Footer, statutory identity, cookie consent, and overlays
stay there. PromoBar and CartDrawer are replaceable slots at that shared boundary. The active state
content is route-supplied; omitted state regions fall back to `children`.

### Specialized templates

```ts
export interface CheckoutTemplateProps {
  checkoutForm: React.ReactNode; // complete route-owned form; includes consent + submit
  summary?: React.ReactNode;
  status?: React.ReactNode;
  state?: SurfaceState;
  stateContent?: Partial<Record<SurfaceState, React.ReactNode>>;
}

export interface AuthTemplateProps { /* Stream A contract above */ }

export interface LegalTemplateProps {
  children: React.ReactNode; // safe legal content, rendered as React text
  state?: SurfaceState;
}

export interface ErrorTemplateProps {
  title: string;
  description?: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
}
```

The route still owns checkout submission and consent resolution. The mandatory consent region and
submit path must not be removable by a theme override. Legal draft/integrity warnings and mandatory
statutory identity remain outside the replaceable legal/footer regions. Error actions remain real
controls/links with accessible names.

### Commerce screens and slots

- Retain the existing ten `CommerceScreenName` keys and `CommerceScreenPropsMap`; do not add a new key
  just to represent a template. Every current key has a built-in default surface when no pack override
  is registered.
- Preserve screen pack fallback and current last-registration-wins `Map.set` behavior. Current screen
  pack validation does **not** prove runtime key validity; do not rely on it. If a future key is added,
  update the name union, props map, pack fixture, and usage/registry tests together.
- Keep the existing typed `StorefrontSlotName`/`SlotPropsMap` relationship and runtime slot-name check
  in `validateThemePack`. Register `PromoBar` and `CartDrawer` as used slots; every declared slot must
  have a `<StoreSlot>` use or an explicit `@slot-reserved <name>` annotation, enforced by a test.
- `PromoBar` has no inputs: it reads the existing feature flag and translation context.
- `CartDrawer` is a client overlay inside `CartProvider`. Its slot contract has no serialized props;
  implementations consume the existing client cart context. Do not pass callbacks from the server
  layout or duplicate cart state in theme data.

### PDP component seams

```ts
export interface PdpMediaGalleryProps {
  title: string;
  images: readonly { url: string; altText: string }[];
  availableStock: number;
  children?: React.ReactNode; // resolved gallery slot
}

export interface PdpProductView {
  id: string;
  title: string;
  slug: string;
  description: string;
  attributes?: Readonly<Record<string, string>>;
}

export interface PdpAddToCartInput {
  variantId: string;
  quantity: number;
  selectedOptions: SelectedOptionsInput; // option IDs/value IDs or validated text, never client prices
  optionSummaries: readonly { name: string; label: string; priceDeltaInCents: number }[]; // display only
  optionsDeltaInCents: number; // display only; server resolves authoritative pricing
}

export interface PdpBuyBoxProps {
  locale: string;
  product: PdpProductView;
  variants: readonly PdpVariant[];
  customOptions?: readonly PdpCustomOption[];
  onAddToCart: (input: PdpAddToCartInput) => Promise<void>; // client-only callback
}

export interface PdpDetailsProps {
  description: string;
  attributes?: Readonly<Record<string, string>>;
  trustItems: readonly string[]; // translated by the route/controller
}

export interface PdpBookingProps {
  children?: React.ReactNode; // resolved booking slot
}
```

These are presentation seams, not new commerce APIs. The buy box may own client interaction state, but
only the server revalidates/reprices customization references. Product media, booking, stock, and add-to-
cart behavior must remain unchanged.

### Ownership

Stream C owns `src/components/surfaces/storefront/**`, `src/components/surfaces/auth/**`, `src/components/pdp/**`,
storefront screen/page wiring, `src/themes/screen-*`, `src/themes/slot-*`, and the minimum locale-layout
slot wiring needed for PromoBar/CartDrawer. It does not edit Stream A's auth route files, Stream B's
admin/account files, or checkout/legal services/actions.

Stream C adopts tokens only in files it owns. It does not edit the ISS-200 preset/type/generator/generated
CSS/Tailwind foundation. If a mapping is missing, report the gap rather than define a parallel token.

## Shared-file ownership and handback

- **Integration owner:** the user owns `src/components/ui/manifest.ts` integration and runs
  `npm run catalog:build`; the generated catalog is never hand-edited. Streams A/B/C submit component
  metadata instead of editing these files concurrently.
- Every stream owns its tests for its components/routes. Do not edit the same test file from multiple
  streams; send an additive test request to the file owner if shared coverage is needed.
- Handoff includes changed-file inventory, acceptance-criterion mapping, tests/evidence, token-consumer
  delta, and any issue outside the stream boundary.
- Full `scripts/verify.sh` runs are serialized because Docker and Playwright ports are shared.
