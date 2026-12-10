# GH-216 — Per-user booking preference — implementation plan

> **Plan, not a status mirror.** GitHub issue [#216](https://github.com/jtanori/com/issues/216)
> is the record for scope and acceptance criteria. This file is the step-by-step
> implementation plan and is updated only while #216 is open (ADR-037).

- **Issue:** #216
- **Priority:** P1 — personal booking surfaces
- **Subsystem:** `src/app/[locale]/admin/layout.tsx`,
  `src/app/[locale]/admin/page.tsx`, `my-sessions`/`my-calendar` routes,
  `src/modules/collaborators`, `src/modules/booking`, admin E2E
- **Depends on:** none
- **Related:** #215 (sidebar hierarchy). This issue adds per-user visibility; it
  does **not** add a global store switch.

## 1. Outcome

A portal user can turn off their own booking preference. When it is off:

- **My Sessions** and **My Calendar** disappear from that user’s sidebar and
  their routes redirect;
- the collaborator dashboard’s My Sessions / My Calendar / Accepting bookings
  cards disappear;
- the **admin Sessions** screen and the admin dashboard’s Today’s sessions / All
  Bookings KPIs remain for staff;
- another user’s preferences are unaffected. Because this reuses the
  availability flag, the user is also removed from new-booking availability; if
  no other collaborator is available, the public slots endpoint returns none.

The preference is per user. It is primarily for collaborators, but admins can
use it too.

## 2. Current state (verified)

| Fact                                                    | Evidence                                                                                                |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| The existing booking toggle is per user                 | `src/infrastructure/db/schema.ts` 703–706 (`collaborator_profiles.is_accepting_bookings`, default true) |
| Every portal user gets a collaborator profile           | `src/app/[locale]/admin/my-profile/page.tsx` 21–25; `src/modules/collaborators/service.ts` 59–68        |
| My Sessions / My Calendar are always in the primary nav | `src/app/[locale]/admin/layout.tsx` 65–71                                                               |
| Admin Sessions is staff-only and separate               | `src/app/[locale]/admin/layout.tsx` 75–88 (`nav-sessions`)                                              |
| Collaborator dashboard cards                            | `src/app/[locale]/admin/page.tsx` 47–66                                                                 |
| Admin dashboard KPIs                                    | `src/app/[locale]/admin/page.tsx` 124, 141–144                                                          |
| No global booking flag exists                           | `src/modules/settings/registry.ts`; do not add one                                                      |

## 3. Decision

**Reuse `collaborator_profiles.is_accepting_bookings` as the per-user
`booking.enabled` preference.** It is already per user, default true, and
already controls public availability for collaborators. The UI can label it
“Accepting bookings” or “Booking enabled” and explain that turning it off hides
the personal session/calendar surfaces.

This deliberately avoids:

- a global `app_settings` row or `BOOKING_ENABLED` env var;
- a second booking preference that could disagree with availability;
- a database migration (the column exists);
- changes to the public booking engine, PDP picker, checkout, or APIs.

If the owner later wants a UI-only preference separate from availability, add an
explicit `booking_enabled` column to `collaborator_profiles` in a separate
issue. Do not overload the global settings system.

## 4. Semantics

| Actor          | Preference off                                                                                                                                                                                                                                                 | Preference on    |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Collaborator   | My Sessions/My Calendar hidden; routes redirect; collaborator dashboard cards hidden; removed from the availability query and from explicit `collaboratorId` reservations, so new bookings are not assigned to them; admin Sessions never visible (capability) | Current behavior |
| Admin          | Personal My Sessions/My Calendar hidden; routes redirect; **admin Sessions remains**; admin dashboard KPIs remain. If the admin is in the availability pool, they are excluded like any collaborator.                                                          | Current behavior |
| Owner          | Same as admin; owner governance links unchanged                                                                                                                                                                                                                | Current behavior |
| Another user   | Unaffected                                                                                                                                                                                                                                                     | Unaffected       |
| Public visitor | Slots reflect the remaining available collaborators; `/api/v1/booking/slots` returns none when nobody is available. An explicit `collaboratorId` for an off collaborator is rejected, never silently reassigned.                                               | Unchanged        |

The admin Sessions screen and `/admin/bookings` alias are **not** gated by this
preference. They remain capability-gated (`bookings:manage_all`).

## 5. Implementation phases

### Phase 1 — preference read helper

- Add `src/modules/booking/preference.ts`:

```ts
export async function isBookingEnabledForUser(userId: string): Promise<boolean> {
  const [profile] = await db
    .select({ enabled: collaboratorProfiles.isAcceptingBookings })
    .from(collaboratorProfiles)
    .where(eq(collaboratorProfiles.userId, userId))
    .limit(1);
  return profile?.enabled ?? true; // no profile → default on
}
```

- Do **not** create a profile just to read the preference.
- Unit test: profile on → true; profile off → false; no profile → true.
- The helper takes the authenticated user id from the server session, never a
  client-supplied id.

### Phase 2 — sidebar

- `src/app/[locale]/admin/layout.tsx`:
  - `const bookingEnabled = await isBookingEnabledForUser(user.id);`
  - Filter `My Sessions` and `My Calendar` when false.
  - Keep `Sessions` (staff) and the rest of the operations/catalog/owner groups
    unchanged.
  - This integrates with the #215 group builder; if #215 ships first, filter the
    items inside the Sales & Bookings group rather than concatenating arrays.

### Phase 2b — explicit collaborator reservations

- `reserveSlotForCheckout` can receive an explicit `collaboratorId`
  (`src/modules/booking/service.ts`; `src/app/api/v1/booking/reserve/route.ts`).
  The availability query filters by `isAcceptingBookings`, but an explicit id can
  bypass that list.
- When `collaboratorId` is supplied, load the profile and reject the reservation
  with `collaborator_unavailable`/`not_found` if the user is inactive or
  `isAcceptingBookings=false`. Do not fall back to another collaborator.
- Add an integration test: explicit `collaboratorId` off → rejected; on → accepted.

### Phase 3 — routes

When false, redirect to `/${locale}/admin` at the top of the server component,
after the session guard and before data access:

- `src/app/[locale]/admin/my-sessions/page.tsx`
- `src/app/[locale]/admin/my-calendar/page.tsx`

Do **not** change:

- `src/app/[locale]/admin/sessions/page.tsx`
- `src/app/[locale]/admin/bookings/page.tsx` (redirect alias)

### Phase 4 — dashboard cards

- `src/app/[locale]/admin/page.tsx`:
  - Collaborator branch: hide the My Sessions count, My Calendar card, and
    Accepting bookings card when false. Do not query the sessions/booking data
    in that branch.
  - Admin branch: keep Today’s sessions / All Bookings KPIs and all admin
    sections; the admin’s personal preference does not hide store operations.

### Phase 5 — preference UI and persistence

- My Calendar already renders an `isAcceptingBookings` checkbox
  (`src/app/[locale]/admin/my-calendar/page.tsx` 106–114). It redirects when the
  preference is off, so it **cannot be the only control**.
- Add a visible `isAcceptingBookings` checkbox to My Profile (always reachable at
  `/admin/my-profile`) with label/help stating that off hides My Sessions/My
  Calendar and stops new bookings from being assigned to the user.
- Remove the existing hidden `isAcceptingBookings` input from My Profile when
  adding the visible checkbox. If both remain, an unchecked box still submits
  the hidden `on` value and the preference cannot be turned off. The presence
  marker is the only hidden field for this control.
- Every form that renders the control must include a hidden
  `isAcceptingBookingsPresent=1` marker. Update
  `saveCollaboratorProfileAction` (`src/app/actions/portal.ts` 149–164) so:
  - marker present + checked → true;
  - marker present + unchecked → false;
  - marker absent → preserve the existing value.
    A bare `formData.get(...) === "on"` cannot distinguish unchecked from omitted.
- Keep the My Calendar checkbox for convenience, with the same marker.
- Add copy in `messages/en.json` and `messages/es-MX.json` (label + help,
  including the availability effect). The i18n parity test must pass.

### Phase 6 — tests and docs

- Unit: preference helper, no-profile default, per-user isolation.
- Integration: saving the preference for one user does not change another;
  route guards use the session user.
- E2E:
  - collaborator off → My Sessions/My Calendar absent; routes redirect;
    collaborator dashboard cards hidden; admin Sessions absent (capability);
    My Profile still reachable and its checkbox turns the preference back on.
  - collaborator on → restored.
  - admin off → personal My Sessions/My Calendar absent; admin Sessions and
    dashboard KPIs present.
  - admin on → restored.
  - second user unaffected.
  - unchecked checkbox turns the preference off; an omitted control preserves
    the existing value.
  - availability excludes the user; the slots endpoint returns none when they
    are the only available collaborator.
- Docs: `docs/domains/booking.md` (per-user preference semantics),
  `docs/specs/ADMIN_SPEC.md` (nav visibility + admin Sessions exception),
  `docs/specs/PAGES_SPEC.md` (my-sessions/my-calendar/my-profile). If the #215
  shell contract changes, update `docs/specs/COMPONENT-CATALOG.md` and the
  manifest.

## 6. Test matrix

| Layer       | Test                                                | Asserts                                                                                                                    |
| ----------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Unit        | `tests/unit/booking-preference.test.ts`             | On/off/missing profile; per-user id; no global setting dependency.                                                         |
| Unit        | settings/i18n tests                                 | New copy keys exist in en/es-MX; no `SETTINGS-MATRIX` change because this is not an admin setting.                         |
| Integration | `tests/integration/booking-preference.test.ts`      | Save one user's flag; another user unchanged; route guard uses the session user; explicit `collaboratorId` off → rejected. |
| E2E         | `tests/e2e/admin-booking-preference.spec.ts`        | Collaborator/admin off/on nav + routes + dashboard; admin Sessions exception; per-user isolation.                          |
| E2E         | existing admin/legal/owner specs                    | No regression in nav visibility or owner secondary groups.                                                                 |
| Static      | typecheck, lint, design-system audit, catalog check | If the shell/component contract changes.                                                                                   |

## 7. Rollout and rollback

- **No migration** when reusing `is_accepting_bookings`; the column already
  exists with default true.
- No global setting, env var, or public API change.
- Rollback removes the conditional nav/route checks, the My Profile checkbox,
  and the Phase 2b service-level rejection of explicit `collaboratorId`
  reservations. The per-user values remain.
- Existing bookings are untouched; turning the preference back on restores the
  personal surfaces.

## 8. Risks

| Risk                                         | Mitigation                                                                                                        |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| A collaborator loses access to past sessions | The request explicitly hides My Sessions; document it. If the owner wants read-only history, that is a follow-up. |
| Admin Sessions is accidentally hidden        | Keep the staff check independent of the preference; E2E asserts it stays.                                         |
| Admins have no collaborator profile          | The helper defaults true when no profile exists; My Profile creates one on demand.                                |
| One user changes another user’s flag         | The action reads the current user from the session; never accept a user id from the client.                       |
| The profile form resets the flag             | Test the hidden/visible toggle and the save action; keep the existing preservation behavior.                      |
| The preference is treated as a global switch | The plan and docs explicitly scope it per user; the public booking flow is untouched.                             |
| Hiding nav is mistaken for authorization     | Routes re-check the preference for the current user; capabilities remain.                                         |

## 9. Definition of done

- All `BOOK-AC-*` criteria in #216 have evidence.
- Collaborator and admin off/on E2E pass; admin Sessions remains.
- The existing `is_accepting_bookings` toggle remains the single source; no
  global setting or migration is added.
- `npm run verify` (or focused commands plus CI) is green.
- The PR uses `Closes #216` and includes desktop/mobile screenshots and the
  per-user isolation evidence.
