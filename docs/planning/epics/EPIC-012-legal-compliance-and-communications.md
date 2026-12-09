# EPIC-012 — Legal, Compliance & Communications

> **Historical planning document (restored 2026-12-09).** The GitHub issues below
> are the system of record (ADR-037). The child specs that used to be linked here
> were retired with the spec tree; use the issue links and
> [`docs/planning/EPICS.md`](../EPICS.md) for current state. Table statuses are the
> last recorded planning state, not live status.

- **Status**: Open — only **ISS-127 (#54)** remains open; every other listed child is closed. The contact-inbox helpdesk remainder is tracked in #175.
- **Baseline**: `main` @ `db54079`
- **ADR**: [ADR-032](../../adr/ADR-032-legal-data-model-owner-governance.md) (Proposed)
- **Goal**: ship a production-safe legal/compliance layer, owner governance, and the
  communications surfaces (Resend email, newsletter lifecycle, contact inbox) without
  weakening the existing commerce, auth, or release contracts.

## Why this epic exists (original planning context)

The storefront currently renders legal pages from i18n catalogs and reads merchant
identity from a client-bundled config. That is not enough for a real Mexican business:
the owner must be able to update identity and legal text without a redeploy, drafts
must be distinguishable from reviewed documents, changes need an audit trail, and a
production release must not ship with placeholder identity or draft legal text.

At the same time, the production target is Vercel + Neon PostgreSQL. The current
database client is not Neon-safe (prepared statements, oversized pool, no production
cache), migrations use the pooled URL, and the release workflow does not run
production migrations. Communications are also incomplete: email provider selection is
implicit, newsletter lacks a status/consent lifecycle, and contact requests are emailed
but never persisted.

## Children

| Issue   | Scope                                                         | Priority | Depends on                               | GitHub                                          | Current implementation state                                                                                                                                                                                                                                                                                                           |
| ------- | ------------------------------------------------------------- | -------- | ---------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ISS-123 | Neon/Vercel DB and migration safety                           | P0       | —                                        | [#50](https://github.com/jtanori/com/issues/50) | Closed/merged #63.                                                                                                                                                                                                                                                                                                                     |
| ISS-124 | Owner governance and bootstrap                                | P0       | ISS-123                                  | [#51](https://github.com/jtanori/com/issues/51) | Merged #64; follow-ups #66/#67 merged                                                                                                                                                                                                                                                                                                  |
| ISS-125 | Legal model, base pack, public rendering                      | P0       | ISS-124                                  | [#52](https://github.com/jtanori/com/issues/52) | Merged [PR #68](https://github.com/jtanori/com/pull/68) as `88715db`; premerge CI green; [evidence](../../../reports/ISS-125-VERIFICATION.md)                                                                                                                                                                                          |
| ISS-126 | Owner legal editor, Mexico pack, consent and gate             | P1       | ISS-125, ISS-118                         | [#53](https://github.com/jtanori/com/issues/53) | Closed/merged [PR #72](https://github.com/jtanori/com/pull/72); the guard/bootstrap follow-up is retired in ISS-131.                                                                                                                                                                                                                   |
| ISS-127 | Production email, newsletter, contact inbox and consent audit | P1       | ISS-125, ISS-126                         | [#54](https://github.com/jtanori/com/issues/54) | Open — Phases A (transport), B (newsletter lifecycle) and D (consent audit) shipped with Phase C in [PR #166](https://github.com/jtanori/com/pull/166). The full helpdesk remainder is [#175](https://github.com/jtanori/com/issues/175). Evidence: [`reports/ISS-127-LOCAL-EVIDENCE.md`](../../../reports/ISS-127-LOCAL-EVIDENCE.md). |
| ISS-167 | Contact inbox persistence (ISS-127 Phase C)                   | P1       | ISS-126                                  | [#88](https://github.com/jtanori/com/issues/88) | Closed; migration `0010`, persist-first inbox, `/admin/contact`.                                                                                                                                                                                                                                                                       |
| ISS-131 | Production legal-mode guard and safe first-release bootstrap  | P1       | ISS-126, ISS-118/128; coordinate ISS-129 | Closed/merged into #57 (ADR-032)                | Retired with the spec tree per ADR-037; no separate GitHub issue.                                                                                                                                                                                                                                                                      |

Child specs were retired with the spec tree (ADR-037). The GitHub issues in the
table above are the record; historical spec text remains available in git history.

## Execution order

1. **ISS-123** — make the runtime and migration path Vercel/Neon-safe. Nothing else
   should be deployed to production before this is verified against a Neon branch.
2. **ISS-124** — establish owner governance and the Vercel-safe bootstrap path. This
   unblocks every owner-only legal surface.
3. **ISS-125** — add the legal data model, `base` pack, and public rendering. This is
   the first customer-visible slice; drafts carry the review banner.
4. **ISS-126** — add the owner editor, Mexico pack, consent capture, and the release
   gate. This is the first slice that can block a production release.
5. **ISS-127** — wire Resend, the newsletter lifecycle, the contact inbox, and the
   remaining consent audit. This is intentionally phased: Phase A email, Phase B
   newsletter, Phase C contact inbox. If Phase C grows beyond a reviewable PR, split it
   into `ISS-128` before implementation rather than weakening the acceptance criteria.

ISS-126 and ISS-127 both touch the schema. Their migrations must be numbered in
sequence and must follow the expand/contract policy in ISS-123; do not run them in
parallel against the same branch.

## Owner decision after PR #72 re-review

The owner accepted the technical revision at `2896416` and explicitly instructed:

> Let's merge, log the guard with full details and we will discuss it in a follow up session.

Merge the verified implementation after the documentation head passes required
checks; preserve current known-demo behavior. Seeded demo still warns in the
release checker and can create orders with `demo:` consent against unreviewed
drafts, including under a production runtime. **No production-only guard is
implemented or approved by this sequencing decision.** It is not authorization to
deploy, enable releases, change production data/secrets or certify real-sale consent.

ISS-131 (the guard/bootstrap follow-up; merged into #57 and closed, see
[ADR-032](../../adr/ADR-032-legal-data-model-owner-governance.md)) held the full
guard/bootstrap risk, decisions, proposed acceptance criteria, test matrix and
residual cleanup. The historical spec is available in git history; ADR-037
retired the spec tree. A strict live-only normal release must not prevent the
owner from first accessing an authenticated legal editor; solve restricted
bootstrap and checkout closure together without bypassing backup-before-expand.
The commercial production policy remains a separate owner/product/legal decision.
ISS-127/#54 remains subsequent implementation scope, not added to this merge.

## Migration and deployment contract

- The database is the source of truth (`schema.ts` + generated `drizzle/` migrations,
  ADR-029).
- Migrations run from the GitHub release workflow against `DATABASE_URL_UNPOOLED`
  (Neon direct), never from a Vercel build.
- Production Vercel Git auto-deploy is disabled for the production branch; the release
  workflow is the sole deploy path. Preview deployments may remain automatic.
- Expand/contract only: no destructive change in the migration that introduces its
  replacement. Dual-write during the transition; contract in a later release.
- A `MAINTENANCE_MODE` window is reserved for breaking migrations that cannot be made
  backward-compatible. Storefront returns 503; admin, login, health, and readiness stay
  reachable.
- Before a contract migration, take a Neon branch/snapshot or verified backup. Rollback
  is “redeploy previous code against the expanded schema”, not an automatic down
  migration.

## Security invariants

- Authorization always resolves the actor from the server-side session joined to
  `users`; role is never read from request payloads, cookies, headers, or client state.
- Owner-only surfaces are enforced in server actions and route handlers, not only by
  hiding navigation.
- Collaborators never receive financial fields; adding `owner` must not widen that
  projection.
- The owner bootstrap token is a one-time secret, only valid while zero owners exist,
  and is removed from Vercel after the first owner is promoted.
- Contact/newsletter submissions are rate-limited; personal data is never logged.
- Legal templates are `DRAFT — REQUIRES LEGAL REVIEW` and are not legal advice.

## Out of scope

- CFDI/SAT invoicing.
- Postmark or any additional email provider; provider abstraction/contract; console
  email provider; `List-Unsubscribe` headers.
- PostgreSQL RLS (after-production review).
- Multi-tenant legal identity or multiple simultaneous jurisdiction packs beyond
  `base` + `mx`.
- A full CMS/rich-text editor; the legal editor is structured sections.
- Automatic down migrations.

## Definition of done

- All five original delivery specs are `Done` with evidence per EVIDENCE-STANDARD,
  or explicitly re-scoped with the reason recorded. The ISS-131 merge-time deferral
  above is explicit; resolve its production policy before claiming a strict
  production-only legal gate or commercial launch clearance.
- CI is green for every merge, including integration and E2E gates.
- A Neon branch smoke test records the exact runtime and migration commands and
  results.
- The owner bootstrap is performed once on the production deployment without a
  terminal, and the setup token is removed afterwards.
- `docs/planning/VERIFICATION-DEBT.md` has no open rows attributable to this epic.
- ADR-030 Doc-Touch Matrix files for every touched subsystem are updated in the same
  commit as the code.
