# Domain: Collaborators & RBAC Isolation

Sources: `modules/collaborators/service.ts`, `modules/auth/permissions.ts`,
`app/actions/portal.ts`, `app/[locale]/admin/**`.

## Roles and capabilities

Roles: `customer`, `collaborator`, `admin`. Capabilities are explicit (`permissions.ts`):
`portal:access`, `orders:view_assigned`, `orders:update_assigned`, `orders:view_all`, `orders:assign`,
`bookings:manage_own_schedule`, `bookings:conduct_session`, `bookings:manage_all`, `catalog:manage`,
`inventory:manage`, `users:manage`, `jobs:manage`.

- `customer`: no portal capabilities.
- `collaborator`: portal access, assigned orders, own schedule and session conduct.
- `admin`: full set (assignment, catalog, inventory, users, jobs, all orders/bookings).

Server actions call `assertCan(actor, capability)`; admin routes are additionally guarded by the admin layout.

## Revenue opacity (non-negotiable)

Collaborator queries return **operational fields only** and are scoped to assigned orders/bookings.
No `subtotalInCents`, `totalInCents`, tax, or store revenue. This is documented in
`collaborators/service.ts` and enforced by `tests/integration/collaborators.test.ts`.

## Headless API (ADR-031)

`/api/v1/admin/*` enforces the same capability matrix server-side
(`requireApiUser()` + `requireCapability()`). Collaborator order list/detail responses are built
from `getAssignedOrdersForCollaborator()` and contain no monetary keys (recursively asserted by
`tests/integration/headless-api.test.ts`). Product, inventory, and session-reassignment endpoints
require admin-only capabilities and return `403` for collaborators.

## Profile and availability

`collaborator_profiles(display_name, bio, timezone, is_accepting_bookings)`;
weekly windows in `collaborator_availability`; exceptions in `availability_exceptions`.

## Tests

`tests/unit/permissions.test.ts` (3), `tests/integration/collaborators.test.ts` (2).

## Admin query windows (ISS-203)

Assigned-order, assigned-booking and availability-exception list services accept an
optional window, defaulting to limit 2,147,483,647 and offset 0 for existing callers.
Admin browse routes request 26 rows for 25 visible rows plus lookahead. Orders sort
by createdAt then ID descending; bookings by scheduledStartAt then ID descending;
exceptions by startsAt then ID descending. Assignment predicates remain in SQL
before limit/offset, and collaborator results retain operational-only money opacity.
Weekly availability remains a complete seven-day editor, not a paginated list.

Booking assignment and activation can be refused when the active-session exclusion would be violated. The staff Sessions forms report this conflict inline and leave the stored assignment/status unchanged; unrelated persistence failures remain generic and do not expose database details.

Expected collaborator order denials use typed public error contracts, without exposing database exception details.
