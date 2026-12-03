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

## Profile and availability

`collaborator_profiles(display_name, bio, timezone, is_accepting_bookings)`;
weekly windows in `collaborator_availability`; exceptions in `availability_exceptions`.

## Tests

`tests/unit/permissions.test.ts` (3), `tests/integration/collaborators.test.ts` (2).
