# ISS-203 AC-02 admin list inventory

Inventory before implementation, 2026-12-08. All paths below are under
`src/app/[locale]/admin`. Browse lists must not silently truncate. Browse routes have scoped
loading/query boundaries and share the admin error state; empty collections use existing state/table
contracts. No authorization or surface API changes are intended.

| Route / collection                                                  | Classification and pagination decision                                                                                                                                 |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `products`                                                          | Full browse; move q/type/archived predicates to SQL; page products before loading variant relations.                                                                   |
| `orders`                                                            | Full browse; SQL q/status on order/customer join; page before rendering.                                                                                               |
| `customers`                                                         | Full browse; existing email predicate, replace silent 100-row cap with pagination.                                                                                     |
| `users`                                                             | Full browse; currently unbounded; paginate.                                                                                                                            |
| `inventory`                                                         | Full browse; currently unbounded; paginate variants and their relations.                                                                                               |
| `jobs` failed / recent                                              | Two browse lists; replace both silent 50-row caps with independent pages (`failedPage`, `page`). Queue health is a grouped summary, not a browse list.                 |
| `sessions`                                                          | Full browse; retain date/status/collaborator SQL filters, replace 200-row cap with pagination.                                                                         |
| `newsletter`                                                        | Full browse; replace 200-row cap with pagination; CSV export stays whole-dataset.                                                                                      |
| `deliverables` generated / failed generations                       | Two browse lists; replace 100/50 caps with independent pages (`page`, `failedPage`).                                                                                   |
| `contact`                                                           | Full inbox browse (cards, not table); paginate status-filtered query. Fix `status=all` normalization while preserving default open filter.                             |
| `my-orders`, `my-sessions`                                          | Collaborator-scoped full browse collections; paginate operational results in SQL, preserve DTO/revenue opacity.                                                        |
| `customers/[id]` orders / bookings / deliverables                   | Support history, not a deliberately ranked preview; replace three silent 50-row caps with independent pages.                                                           |
| dashboard recent orders                                             | **Bounded preview exception:** newest 20, with browse link to orders. Not a full order history.                                                                        |
| dashboard inventory                                                 | Not currently bounded; make a stable SKU-ordered 20-variant preview with link to inventory; KPI calculation must still cover full inventory.                           |
| dashboard collaborator assigned orders / sessions                   | KPI counts and navigation cards, not rendered browse lists; no paging of counts. Full views live at my-orders/my-sessions.                                             |
| `llm-costs` top spenders                                            | **Bounded preview exception:** ranked top 5 aggregate in service, intentionally not a user directory.                                                                  |
| `orders/[orderNumber]` line items / payments / bookings / addresses | **Detail collection exception:** constituents of one immutable order, not independently browsable histories; render complete collection, no truncation/pagination.     |
| product edit variants / options / images / prompts                  | **Editor exception:** one product's constituent form controls; must stay complete for safe submission, not paginated.                                                  |
| `my-calendar` weekly windows / exceptions                           | Weekly windows are fixed seven-day editor. Exceptions are an unbounded dated collection; paginate exceptions independently without changing whole-week save semantics. |
| compliance/readiness and settings legal/configuration/setup         | Finite checklists, configured field/document/status sets and editor controls, not database browse lists. No pagination.                                                |
| `bookings`                                                          | Redirect-only alias to sessions; no collection.                                                                                                                        |
| `my-profile`, products/new                                          | Single-record/create forms; no list.                                                                                                                                   |

Navigation arrays, status options, assignee selects, and KPI aggregates are not
browse tables. They remain complete; limiting them would hide valid actions.
Exceptions above are explicit implementation scope decisions, not a claim that
the literal original “every list” wording exempts arbitrary capped queries.

## Implemented follow-up

The decisions above are implemented; see the [per-route evidence and current
verification](./ISS-203-CLOSEOUT-REVIEW.md). All full browse queries fetch 25
rows plus one lookahead with a unique sort tie-breaker. Valid page input is
bounded at `MAX_PAGE = 40_000` (offset ≤ 999,975), with a visible status notice
when lookahead confirms more rows; malformed input normalizes to page 1. The
bound and the 13 measured browse indexes are documented in
[ADR-039](../adr/ADR-039-admin-pagination-work-bound.md). Dashboard inventory
is bounded at rendering to 20 rows while its existing KPI input remains
complete; this work does not redesign dashboard aggregation. No root admin
loading file is installed, because it changes owner-only denial HTTP statuses
through early streaming. Dashboard loading is page-local; browse loading is
route-local.
