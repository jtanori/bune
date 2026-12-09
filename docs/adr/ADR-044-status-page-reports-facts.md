# ADR-044: The Status Page Reports Facts, Not Incidents

- **Status:** Accepted
- **Date:** 2026-12-09
- **Issue:** ISS-164 (audit findings G-I01, G-I02; depends on ISS-158, ISS-159)
- **Related:** ISS-158 (observability — the pager this page is *not*), ISS-159
  (restore/rollback drills — the sibling drill pattern this follows)

## Context

Audit G-I02 found no status page, no on-call rota and no post-incident review.
`/api/ready` already existed and was good: 200/503, real database connectivity,
explicit `ok | not_configured | fail` per dependency. But it is a readiness gate,
not a status page, and the difference is not cosmetic:

- It has no history. A page showing only the present second is either flapping or
  lying, depending on when it is loaded.
- Its 3s connect timeout is the right budget for a load balancer and too short to
  distinguish "database down" from "database slow".
- It is a JSON endpoint. Directing a worried customer at it is not an option.

The obvious design — have the status page call `/api/ready` — is wrong for a
second reason: the page would then inherit the endpoint's *application* dependency
being the thing it reports on.

## Decision

**A separate probe, dependency-injected, rendered by a public page that decides
nothing.**

1. `src/modules/status/health.ts` is pure. It takes probe functions and returns
   four fixed components in a fixed order. It has no database, no `server-only`,
   and no knowledge of Next — so the interesting failure modes (hung dependency,
   throwing probe, Mailpit-in-production) are unit-testable without a socket.

2. `src/modules/status/service.ts` binds real probes: a `select 1` **through the
   shared pool**, the real `resolveEmailTransport()` decision, and storage
   presence.

3. `/status` is `force-dynamic`, public, linked from the footer and every error
   boundary, and exempt from maintenance mode.

4. The page **does not announce an incident**. Deciding that a blip is a SEV-1 is
   a human judgement (a two-minute disruption during a deploy is not a SEV-1),
   and encoding it would produce automatic false alarms. The page reports
   dependency state; `OPERATIONS.md` says what an operator does about it.

## Consequences

**The pool trade-off, accepted deliberately.** Probing through the shared pool
costs nothing per load and avoids opening TCP connections during exactly the
incident being investigated. The cost is that this probe is *more forgiving* than
readiness: a warm connection can answer `select 1` while new connections are
refused. The drill hit this directly — freezing only the postmaster left an
established backend answering, so the page said `operational` while a fresh
client could not connect.

That is not a bug to hide. The roles are now explicit: **readiness gates
deploys**, the **status page explains components**. Both are documented, and the
drill procedure says to freeze *all* postgres PIDs.

**A timeout is a load time.** Measured during the drill: with a frozen database
the page took the full 5s budget to report `outage`. Five seconds to confirm a
customer's fear is the worst possible moment to be slow. Reduced to 2s, which
still comfortably contains a healthy query. This is recorded because "5s seems
safe" is the kind of default that never gets measured otherwise.

**Mailpit in production is `degraded`, never green.** An email configuration that
accepts every message and delivers none (G-S04) is an outage the application does
not otherwise notice. The status page is one of the few surfaces where it becomes
visible without reading the release audit.

**The page must survive what it reports on.** `/status` was initially gated behind
maintenance mode — the page customers are told to check returned the maintenance
page. Found by the drill, not by review, and now asserted in
`tests/integration/maintenance-mode.test.ts`. This is the strongest argument for
the issue's "review the runbook against a real drill" criterion: the defect was
invisible on paper.

## Alternatives considered

**Serve `/api/ready` at a human URL.** Rejected: inherits the JSON shape, the
short timeout, and the coupling above; adds no history.

**A hosted status page (Better Stack, Statuspage).** Deferred, not rejected. It
is the right answer once there is a pager (ISS-158 Phase D) and real traffic,
because an external provider is *outside* the infrastructure it reports on. This
page is a stopgap that is honest about its own limits, and the runbook says so.

**Derive the verdict from incident records in the database.** Rejected outright: a
status page that needs the database to answer "is the database down" cannot
answer the only question it exists for.

## Amendment: the page must render without the database, for everyone

The drill measured `/en/status` at 2.03s during a database outage and this ADR
recorded that as the page's cost. That number was wrong, and the way it was
wrong is the reason this section exists.

**What was actually happening.** The locale layout resolves the current user
(`getCurrentUser()` → a query on `sessions`), the legal identity, and the legal
bundle — three database reads — for *every* page, including `/status`. With the
database unable to hand out a connection, each read waits out the pool's 10s
`connect_timeout`, in series. With `.next/cache` cleared and the database frozen
before the first request, the anonymous page took **10.2s**. The 2.03s was the
probe alone, measured against a warm legal cache.

**And for signed-in visitors it did not answer at all.** With a session cookie,
`getCurrentUser()` cannot return — it has a token and nowhere to validate it —
and the request hung past 55s. Every earlier measurement was anonymous, so this
was invisible. Most people checking a status page mid-incident are signed in.

**Why the obvious fixes do not work.** Each was tried and rejected:

- A nested `status/layout.tsx` cannot opt out of the parent layout; Next.js runs
  both, so the parent's reads still happen.
- A `statement_timeout` on the pool does nothing here. It is enforced by the
  server, so a server that is not scheduling cannot enforce it. Measured: 5s
  bound, 12s frozen, query neither rejected nor timed out.
- A route group to give `/status` a different root layout means moving ~30 route
  directories, most of the diff, for one page.

**The decision.** The middleware marks the status route with a request header,
and the layout skips its three database reads when it sees one. The header is set
from the path and never trusted from the client — an inbound value on any other
route is deleted, or a crafted request could render signed-out chrome for other
pages.

**The trade, stated plainly.** `/status` renders a signed-out header, and the
legal identity block shows its "unavailable" state. Both are cosmetic; the page
is not. The fallback identity is the same placeholder the layout already renders
when the database is down mid-outage, so the page looks like the rest of the site
during an incident rather than like a second, different failure.

**Measured after the fix**, no cache, database frozen before the first request:
anonymous 2.02s, signed-in 2.02s, `/es-MX/status` 2.02s. An E2E test covers the
signed-in path, and it was checked against the bug — disabling the header makes
it hang again.

The general lesson belongs in the runbook: a status page's claims should be
measured the way a customer encounters them, and "anonymous `curl`" is not that.
