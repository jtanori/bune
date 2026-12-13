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

The shipped `themePacks: ["bune-retail"]` pins Bune on all localized routes. Leave `THEME_PACKS`
unset/blank for this deployment, or explicitly set it to `bune-retail`. It is selected once per
server process, not per page. Do not combine Bune with another pack. Check the actual remote
value: a blank deployment template does **not** clear a previous override. `THEME_PACKS=none`
turns off pack registrations after restart; it does not disable valid preset cookies or undo the
shared retail components. See [THEMING_SPEC §5](../specs/THEMING_SPEC.md).

To run a core preset as the unpinned default instead, clear the deployment override and use:

```ts
export const activeThemeConfig = {
  activeTheme: "warm-editorial",
  themePacks: [] as string[],
};
```

For a bundled pack, name it in `themePacks` or `THEME_PACKS`, not just `activeTheme`.
`getActiveThemePreset()` uses the first selected pack preset, otherwise the configured core fallback
(`minimal-mono` here). Validate both the fresh HTML attributes and the registered slots.

For Bune Lite, change the single home product at `/{locale}/admin/settings/configuration` →
Business, not in the theme or environment. Search, choose and save separately from the tier form.
Automatic follows the first savings-ranked item. The pin and grid use one catalog snapshot. Check
an empty store and one with only sold-out products: both link to the full catalog, but only the
former has no products there. Keep metadata and `src/config/navigation.ts` independent of sample
categories. Check public photos, prices, stock, legal links,
store currency through checkout and [the release checklist](../planning/BUNE-RETAIL-STOREFRONT-PLAN.md).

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

Before deploying any customized theme or integration to production, run all nine stages of the verification suite:

~~~bash
bash scripts/verify.sh
~~~

1. **Gate 1 (`npm run typecheck`)**: Ensures zero TypeScript strict-mode or `noUncheckedIndexedAccess` violations.
2. **Gate 2 (`npm run lint`)**: Enforces ESLint rules across all components and server actions.
3. **Gate 2b (`npm run catalog:check`)**: Checks component catalog freshness.
4. **Gate 2c (`npm run audit:design-system -- --error` and `npm run theme:check`)**: Checks design rules, generated CSS and size budget.
5. **Gate 3 (`npm run test:unit`)**: Verifies pricing math, slot generation, state machine cutoffs, theming tokens and `en`/`es-MX` translation key parity.
6. **Gate 4 (`npm run test:integration`)**: Exercises PostgreSQL transactions, row locking, collaborator privacy, S3-compatible storage and the local email adapter. Record the actual services used; an HTTP stub is not SMTP delivery evidence.
7. **Gate 5 (`npm run build`)**: Compiles the production Next.js 16 bundle.
8. **Gate 6 (`npx playwright test`)**: Runs browser journeys including storefront, cart, checkout and admin.
9. **Gate 6b (`npm run test:e2e:theme:screens`)**: Starts separate servers for pack-free, slot and screen overrides.
