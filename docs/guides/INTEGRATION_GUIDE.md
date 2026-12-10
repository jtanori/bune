# Commerce Starter — Downstream Project Integration Guide (`INTEGRATION_GUIDE.md`)

**Version:** 1.0.0  
**Target Audience:** Full-Stack Engineers, Agency Teams, and AI Coding Agents

---

## 1. Choosing Your Integration Pattern

Commerce Starter is architected as a **modular monolith** with strict boundaries between `src/modules/*` (headless domain logic), `src/themes/*` (design tokens & slot registry), and `src/app/*` (Next.js 16 App Router views). You can integrate it into new or existing systems using one of three patterns:

| Pattern | Best For | Effort | What You Reuse |
| :--- | :--- | :--- | :--- |
| **A. White-Label Fork / Template** | New standalone stores, SaaS storefronts, consultancy portals | **15 mins** | 100% of the repo; customize `store.config.ts` and theme preset |
| **B. Monorepo / Route-Group Mount** | Adding commerce & booking to an existing Next.js 16 app | **1–2 hours** | Copy `src/modules`, `src/infrastructure`, `src/themes`, and mount routes |
| **C. Headless Domain Modules** | Custom UI (e.g., Mobile app, custom React/Canvas frontend) | **2–4 hours** | Import `src/modules/booking`, `auth`, `pricing`, `collaborators` directly |

---

## 2. Pattern A: White-Label Standalone Store (Recommended)

> **Pulling starter updates later?** Each copy becomes its own repository. Keep this starter as an
> `upstream` remote and merge tagged releases (`v*`) — never `main`. The current anchor is
> [`STARTER_VERSION`](../../STARTER_VERSION) (`0.1.2`). Full procedure:
> [`STARTER-UPGRADES.md`](./STARTER-UPGRADES.md). For the complete fork-to-production runbook
> (repo, Vercel, domain, secrets, first release, theme), see
> [`FORK-TO-PRODUCTION.md`](./FORK-TO-PRODUCTION.md).

### Step 1: Clone & Configure Environment
1. Clone this repository into your new project directory.
2. Copy `.env.example` to `.env.local` (never overwrite existing production secrets) and configure:
   - `DATABASE_URL`: PostgreSQL 16 connection string.
   - `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET`: MinIO, AWS S3, or Cloudflare R2.
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`: Mailpit (local) or Resend/Postmark/SES (production).
   - `JITSI_BASE_URL`: Defaults to `https://meet.jit.si` (or your self-hosted Jitsi domain).

### Step 2: Customize Brand, Policy, Features, Navigation & Theme
Edit the focused config modules: `src/config/brand.ts`, `src/config/policy.ts` (free-shipping and
returns policy), `src/config/features.ts`, `src/config/navigation.ts`, and `src/config/theme.ts`.
`src/config/store.config.ts` remains a compatibility aggregate for downstream templates.

Set the active theme preset in `src/config/theme.ts`:
~~~ts
export const activeThemeConfig = {
  activeTheme: "warm-editorial", // "minimal-mono" | "warm-editorial" | "cyber-modern"
  /** Bundled packs activated at server start; THEME_PACKS env overrides this for tests. */
  themePacks: [] as string[],
};
~~~
The preset must be in the generated bundle and the closed cookie allowlist before it can be selected —
see [`THEMING_SPEC.md` §4](../specs/THEMING_SPEC.md). There is no runtime-preview flag: previewing a
theme means selecting an allowlisted ID (the switch is server-rendered, not a dev-mode overlay).

**`atelier-sample` is a pack, not a core preset.** Its preset is registered only when the pack is
activated, so selecting it as the *default* requires naming it in both fields:

~~~ts
export const activeThemeConfig = {
  activeTheme: "atelier-sample",
  themePacks: ["atelier-sample"],
};
~~~
With `themePacks: []` the sample preset is never registered and `getActiveThemePreset()` returns
`minimal-mono`; because it returns a *valid* preset, the layout's invalid-config warning does not fire —
the fallback is silent. Select the pack, then confirm the rendered `data-theme` is `atelier-sample`.
Every other bundled preset is always registered and needs only `activeTheme`.
To import a pack instead of using a bundled preset, follow
[`THEME_IMPORT_PROMPT.md`](../prompts/THEME_IMPORT_PROMPT.md); `theme:import` validates but does not
register, so bundling is the reviewed step.

### Step 3: Replace Brand Logo & Translations
- **Logo:** Customize `src/components/layout/brand-logo.tsx` or register a `BrandLogo` override.
- **Copy & Translations:** Update `messages/en.json` and `messages/es-MX.json`. Run `npm run test:unit` to verify 100% bilingual key parity via `tests/unit/i18n.test.ts`.

### Step 4: Provision Database & Seed Initial Accounts
~~~bash
npm run db:seed:clean
npm run admin:create -- founder@yourcompany.com StrongPass123! admin
npm run admin:create -- specialist@yourcompany.com CollabPass123! collaborator
~~~

---

## 3. Pattern B: Mounting into an Existing Next.js 16 Monorepo

If you already have an existing Next.js 16 application and want to embed the Commerce & Consultation Booking engine:

### Step 1: Copy Domain & Infrastructure Layers
Copy the following directories into your host Next.js project:
- `src/infrastructure/db/*` (Drizzle schema and PostgreSQL client)
- `src/modules/*` (`auth`, `booking`, `collaborators`, `pricing`, `inventory`, `deliverables`)
- `src/themes/*` (Token presets and slot registry)
- `src/app/actions/*` (Server Actions for auth, commerce, booking, contact, portal)

### Step 2: Merge Database Schema
If your host project already uses Drizzle ORM:
1. Re-export the tables from `src/infrastructure/db/schema.ts` in your central schema index:
   - `users`, `products`, `product_variants`, `orders`, `order_items`, `jobs`, `deliverables`, `collaborator_profiles`, `collaborator_availability`, `availability_exceptions`, `booking_configs`, `bookings`.
2. Run `npx tsx scripts/migrate-16a.ts` (or `drizzle-kit push`) against your target PostgreSQL database.

### Step 3: Mount Storefront & Portal Routes
Mount the route handlers under your localized App Router tree (`src/app/[locale]/...`) or under a dedicated `/store` prefix. Wrap the mounted layout with `<ThemeProvider>` and `<CartProvider>`.

---

## 4. Pattern C: Consuming Headless Modules in Custom Frontends

All core business logic is decoupled from Next.js UI components and can be invoked from custom API routes, tRPC routers, or Server Actions:

### 4.1 Deterministic Slot Calculation & Atomic Reservation
~~~ts
import { getAvailableSlotsForVariant, reserveSlotForCheckout, confirmBookingForOrder } from "@/modules/booking/service";

// 1. Query open slots for a date
const { slots, config } = await getAvailableSlotsForVariant({
  variantId: "uuid-of-variant",
  date: "2025-06-02",
  timezone: "UTC",
});

// 2. Lock slot during checkout (SELECT ... FOR UPDATE row lock + 15-min expiry)
const reservation = await reserveSlotForCheckout({
  variantId: "uuid-of-variant",
  startTime: "2025-06-02T14:00:00.000Z",
  endTime: "2025-06-02T14:30:00.000Z",
  customerEmail: "client@example.com",
  customerName: "Jane Doe",
});

// 3. Confirm upon payment webhook or order creation
await confirmBookingForOrder({
  bookingId: reservation.bookingId,
  orderId: "uuid-of-paid-order",
});
~~~

### 4.2 Role-Based Access & Operational Privacy
~~~ts
import { can, assertCan } from "@/modules/auth/permissions";
import { getAssignedOrdersForCollaborator } from "@/modules/collaborators/service";

// Verify permission before executing sensitive action
assertCan(currentUser.role, "manage_own_sessions");

// Fetch strictly non-financial order items assigned to a collaborator
const operationalOrders = await getAssignedOrdersForCollaborator(currentUser.userId);
~~~

### 4.3 Background Cron / Worker Integration
Schedule the durable booking maintenance jobs in your cron runner (Vercel Cron, GitHub Actions, or BullMQ/pg-boss worker):
~~~ts
import { processExpiredPendingBookings, processUpcomingBookingReminders } from "@/modules/booking/jobs";

// Run every 5 minutes:
await processExpiredPendingBookings();   // Releases abandoned 'pending' slots > 15m old
await processUpcomingBookingReminders(); // Sends -24h and -1h Jitsi reminder emails
~~~

---

## 5. Pre-Deployment Verification Checklist

Before deploying any customized theme or integration to production, run the 6-gate verification suite:

~~~bash
bash scripts/verify.sh
~~~

1. **Gate 1 (`npm run typecheck`)**: Ensures zero TypeScript strict-mode or `noUncheckedIndexedAccess` violations.
2. **Gate 2 (`npm run lint`)**: Enforces ESLint rules across all components and server actions.
3. **Gate 3 (`npm run test:unit`)**: Verifies pricing math, slot generation, state machine cutoffs, theming tokens, and 100% `en`/`es-MX` translation key parity.
4. **Gate 4 (`npm run test:integration`)**: Verifies live PostgreSQL transactions, concurrency row locking, collaborator operational privacy, S3 storage, and Mailpit SMTP delivery.
5. **Gate 5 (`npm run build`)**: Compiles the production Next.js 16 bundle.
6. **Gate 6 (`npx playwright test`)**: Runs end-to-end browser journeys across Storefront, Cart, Checkout, Admin Inventory, and 1-on-1 Consultation Bookings.
