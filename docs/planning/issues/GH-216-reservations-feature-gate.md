# GH-216 — Global reservations gate — implementation plan

> **Plan, not a status mirror.** GitHub issue [#216](https://github.com/jtanori/com/issues/216)
> is the record for scope and acceptance criteria. This file is the step-by-step
> implementation plan and is updated only while #216 is open (ADR-037).

- **Issue:** #216
- **Priority:** P1 — hide a disabled product capability
- **Subsystem:** settings registry/policy, admin layout/dashboard, booking
  routes/services/actions, PDP/checkout, tests, booking docs
- **Depends on:** none
- **Related:** #215 (sidebar hierarchy). This issue adds the feature flag; #215
  changes grouping/order.

## 1. Outcome

A single admin setting, `booking.enabled`, controls whether the store takes
bookings/reservations. When it is off:

- the sidebar hides My Sessions, Sessions, My Calendar, and booking dashboard
  cards;
- the admin booking routes redirect;
- the public PDP hides the slot picker and checkout cannot reserve;
- the booking service/API rejects **new** availability/reservations;
- existing bookings remain readable, cancellable, and reschedulable, and their
  reminders continue.

Turning it back on restores every surface without data loss.

## 2. Current state (verified)

| Fact                                                    | Evidence                                                                                                             |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| No global booking flag exists                           | `src/modules/settings/registry.ts` 131–286; no `booking.*` setting                                                   |
| Per-collaborator acceptance exists                      | `src/infrastructure/db/schema.ts` 703–706; `src/modules/booking/service.ts` 58–68                                    |
| Per-variant config exists                               | `src/infrastructure/db/schema.ts` 745–763; `src/modules/booking/service.ts` 34–56                                    |
| Sidebar always shows My Sessions, Sessions, My Calendar | `src/app/[locale]/admin/layout.tsx` 65–88                                                                            |
| Dashboard shows booking KPIs and the acceptance card    | `src/app/[locale]/admin/page.tsx` 47–58, 124, 141–144                                                                |
| `/admin/bookings` redirects to `/admin/sessions`        | `src/app/[locale]/admin/bookings/page.tsx` 12–14                                                                     |
| Public booking picker for `productType === "booking"`   | `src/app/[locale]/products/[slug]/page.tsx` 100–167; `src/components/pdp/booking-slot-picker.tsx`                    |
| Booking actions/APIs                                    | `src/app/actions/booking.ts`; `src/app/api/v1/booking/slots/route.ts`; `.../reserve/route.ts`                        |
| Admin/account session APIs                              | `src/app/api/v1/admin/sessions/**`; `src/app/api/v1/account/bookings/**`                                             |
| Existing flag pattern to copy                           | `module.generatedDeliverables` in `src/modules/settings/registry.ts` 131–142; `src/modules/settings/policy.ts` 33–49 |

## 3. Setting definition

Add to `ADMIN_SETTINGS` in `src/modules/settings/registry.ts`:

```ts
{
  key: "booking.enabled",
  envVar: "BOOKING_ENABLED",
  home: "admin-setting",
  tier: "business",
  labelKey: "Settings.bookingEnabledLabel",
  helpKey: "Settings.bookingEnabledHelp",
  schema: booleanFlag,
  fallback: true,
  safeDefaultOff: false,
}
```

- `fallback: true` preserves existing behavior on upgrade; an operator turns it
  off deliberately.
- Add `BOOKING_ENABLED` to `.env.example` (commented as an install default) and
  to `docs/operations/SETTINGS-MATRIX.md`.
- Add the label/help to `messages/en.json` and `messages/es-MX.json`; add the
  key to `SETTING_COPY_KEYS` **and** to `buildSettingCopyMap` in
  `src/modules/settings/copy.ts`. The configuration page throws when a
  business-tier setting has no runtime copy entry.
- Add a resolver in `src/modules/settings/policy.ts` that distinguishes a
  missing key from a failed read:

```ts
export async function isBookingEnabled(): Promise<boolean> {
  try {
    const settings = await getSettingValuesStrict(); // throws on read failure
    return settings["booking.enabled"] !== false;
  } catch {
    return false; // fail closed: an unknown gate must not enable bookings
  }
}
```

`getSettingValues()` currently degrades to `{}` on a read failure; add a strict
read (or expose the failure) so an operator who saved `false` is not silently
re-enabled when the database read fails. A genuinely missing key still uses the
`true` fallback. After a setting change, the existing settings action
revalidates the configuration path.

## 4. Enforcement layers

Hiding a link is not authorization. Gate every layer.

### 4.1 Admin navigation and dashboard

- `src/app/[locale]/admin/layout.tsx`: `const bookingEnabled = await isBookingEnabled();`
  - Filter `My Sessions`, `Sessions`, and `My Calendar` out of the navigation
    groups when false.
  - Keep the owner/admin/collaborator role filters intact.
- `src/app/[locale]/admin/page.tsx`: hide the “Today’s sessions” / “All Bookings”
  sections, the collaborator My Sessions count, the My Calendar card, and the
  “Accepting bookings” card when false. Do not query booking data when the flag
  is off (avoid unnecessary work/leaks).
- The sidebar hierarchy itself is #215; this issue only adds the conditional
  filter.

### 4.2 Admin routes

When false, redirect to `/${locale}/admin` at the top of the server component,
before auth/data work where possible (after the session guard):

- `src/app/[locale]/admin/my-sessions/page.tsx`
- `src/app/[locale]/admin/sessions/page.tsx`
- `src/app/[locale]/admin/my-calendar/page.tsx`
- `src/app/[locale]/admin/bookings/page.tsx`

Use the existing `redirect` helper. Do not render a partial page. The
`/admin/bookings` alias already redirects; add the flag check before it.

### 4.3 Public PDP and checkout

- `src/app/[locale]/products/[slug]/page.tsx`: only build `bookingPicker` when
  `productType === "booking"` **and** `isBookingEnabled()`. When off, render the
  product without the picker (no error page).
- `src/components/pdp/booking-slot-picker.tsx` and
  `src/app/actions/booking.ts`: return a typed `feature_disabled` state if the
  action is invoked anyway; the client shows a disabled message or hides the
  control.
- Checkout/orders: the ordinary buy button can put a stocked booking variant in
  the cart and `src/modules/orders/service.ts` creates a pending-payment order
  without a reservation. Add a server-side check in the order/checkout path that
  rejects any line whose variant belongs to a `productType === "booking"`
  product when the flag is off, including items already in carts. Do not rely on
  a booking handoff guard; that path has none.

### 4.4 APIs and services

- `src/modules/booking/service.ts`:
  - `getAvailableSlotsForVariant`: `if (!(await isBookingEnabled())) throw new DomainError("not_found", "Bookings are disabled")`.
  - `reserveSlotForCheckout`: same guard at the top.
  - `cancelBooking` / `rescheduleBooking`: **allow** for existing bookings even
    when off (customers can wind down).
- `src/app/api/v1/booking/slots/route.ts` and `.../reserve/route.ts`: the service
  guard is the source of truth; map the domain error to the standard 404
  `feature_disabled`/`not_found` envelope (do not leak whether a variant has a
  booking config).
- `src/app/api/v1/admin/sessions/**`: decide explicitly. Recommended: keep
  read/update/reassign available for support **but unlinked**; the user-facing
  admin pages are redirected. If the owner wants a hard block, return 404 here
  too. Document the choice.
- `src/app/api/v1/account/bookings/**`: keep list/cancel/reschedule for existing
  bookings; do not expose availability/reserve.
- Booking reminder jobs (`src/modules/booking/jobs.ts`) continue for existing
  bookings; no new booking is created.

### 4.5 Per-collaborator and per-variant settings

- `collaborator_profiles.is_accepting_bookings` and `booking_configs` remain
  independent. The global flag is an additional gate; turning it off does not
  mutate those rows.
- Turning the global flag on restores the previous per-collaborator/per-variant
  behavior.

## 5. Implementation phases

### Phase 1 — setting and resolver

- Add the registry entry, copy keys, messages, `.env.example`, and
  `SETTINGS-MATRIX.md`.
- Add `isBookingEnabled()` and unit tests for `true`, `false`, missing → true.
- Extend `tests/unit/settings-audit.test.ts` / settings copy tests if needed.
- Run `npx tsx scripts/check-settings-audit.ts`.

### Phase 2 — admin nav/dashboard

- Await the flag in the admin layout and dashboard.
- Filter the three links and the booking sections.
- Add E2E assertions for collaborator, admin, and owner.
- Keep the settings page reachable so the operator can turn it back on.

### Phase 3 — routes and public surfaces

- Add the redirect guards to the four admin pages.
- Hide the PDP picker when off.
- Add the typed `feature_disabled` state to the booking action/client.

### Phase 4 — API/service gates

- Add the service guard to `getAvailableSlotsForVariant` and
  `reserveSlotForCheckout`.
- Map the error in the routes; keep cancel/reschedule for existing bookings.
- Integration tests: slots/reserve return 404/feature_disabled; cancel/reschedule
  still work for an existing booking; re-enable restores availability.

### Phase 5 — tests and docs

- Unit: setting resolver, copy/classification.
- Integration: service/API gates, existing booking cancellation/reschedule,
  no new booking, re-enable.
- E2E: nav/dashboard hidden for each role, route redirects, PDP picker hidden,
  configuration toggle persists, re-enable restores.
- Docs: `docs/domains/booking.md` (global flag + interactions),
  `docs/specs/ADMIN_SPEC.md` (nav visibility), `docs/specs/PAGES_SPEC.md`
  (booking surfaces), `docs/operations/SETTINGS-MATRIX.md`, `.env.example`,
  messages, and `docs/specs/COMPONENT-CATALOG.md` if the shell/component
  contract changes.

## 6. Test matrix

| Layer       | Test                                                    | Asserts                                                                                                                                                   |
| ----------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | settings registry/copy/policy                           | `booking.enabled` registered, copy present, fallback true, resolver.                                                                                      |
| Unit        | settings audit                                          | `settings-copy-translated`, classification counts, `.env.example` entry.                                                                                  |
| Integration | `tests/integration/booking-flag.test.ts`                | Slots/reserve reject when off; checkout/orders reject a booking line (including a pre-existing cart item); cancel/reschedule still work; re-enable works. |
| Integration | admin/account route handlers                            | Standard error envelope; no booking data leak.                                                                                                            |
| E2E         | `tests/e2e/admin-booking-flag.spec.ts`                  | Nav/dashboard hidden for collaborator/admin/owner; routes redirect; PDP picker hidden; settings toggle; re-enable.                                        |
| E2E         | `tests/e2e/theme-token-contract.spec.ts` (unrelated)    | No regression.                                                                                                                                            |
| Static      | `npm run audit:design-system -- --error`, catalog check | UI changes stay in the design system.                                                                                                                     |

## 7. Rollout and rollback

- No database migration; the setting is stored in the existing
  `app_settings.configuration` JSON row.
- Default true: existing installs keep bookings.
- Turning the flag off is reversible. Existing rows are untouched; turning it
  on restores the surfaces.
- If the flag is off and an operator needs emergency support, the account
  cancel/reschedule path and (by decision) the admin session API remain
  available; document the exact support path.

## 8. Risks

| Risk                                   | Mitigation                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------- |
| Hiding nav but leaving APIs open       | Service-level guard on availability/reserve; route guards; integration tests. |
| Booking data queried while disabled    | Skip the dashboard queries when off; guard pages before data access.          |
| Existing customers cannot cancel       | Keep cancel/reschedule enabled for existing bookings; test it.                |
| Settings cache serves a stale value    | Use the existing settings revalidation path; E2E toggles and reloads.         |
| Per-collaborator toggle confusion      | Document that the global flag is an additional gate, not a replacement.       |
| A direct caller bypasses the UI        | Service guard is the source of truth; the API maps it.                        |
| Default false breaks existing installs | Default true; only explicit configuration disables it.                        |

## 9. Definition of done

- All `BOOK-AC-*` criteria in #216 have evidence.
- `npx tsx scripts/check-settings-audit.ts` passes.
- `npm run test:integration` and the booking E2E pass.
- `npm run verify` (or focused commands plus CI) is green.
- The booking docs and settings matrix show the new flag and the existing-booking
  support path.
- The PR uses `Closes #216` and includes off/on E2E evidence.
