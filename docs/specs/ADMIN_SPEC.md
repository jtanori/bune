# Admin Spec

## Access control (server-side, non-negotiable)

Every `src/app/[locale]/admin/**` page and every admin server action calls
`getCurrentUser()` and a capability check (`can(...)` / `assertCan`) **before** any
data access or mutation. The admin layout's check is a UI convenience only; it is not
authorization.

Sessions are opaque tokens stored in `sessions.token`; the `commerce_session_user`
cookie holds only that token. Forged or expired tokens and users with
`is_active = false` resolve to no user (`getCurrentUser()` returns `null`).

| Surface | Capability |
|---|---|
| Admin layout / portal | `portal:access` |
| Inventory page + `adjustInventoryAction` | `inventory:manage` |
| `createProductAction` | `catalog:manage` |
| Orders (planned) | `orders:manage` (via `assertCan`) |
| Collaborator views | scoped queries; no monetary fields |

## Surfaces

- Dashboard home, inventory, orders, products, sessions, customers, jobs,
  deliverables, newsletter — see ISS-117 phases.
- Collaborator variants must never receive `totalInCents`/`subtotalInCents` or
  aggregates.
