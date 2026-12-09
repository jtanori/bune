# Incident review — 2026-12-09 — database outage (drill)

First entry under this process, and deliberately a **drill** rather than a real
incident: the point of ISS-164 is that the runbook has been *used once* before it
is needed for real. Everything below was executed locally against a production
build; the evidence is `reports/drills/incident-outage-2026-12-09.md`.

- **Severity**: SEV-1 (simulated)
- **Status**: reviewed
- **Detected**: 2026-12-09 07:50 UTC (by the drill, i.e. by design)
- **Mitigated**: 2026-12-09 07:51 UTC (maintenance mode)
- **Resolved**: 2026-12-09 07:52 UTC (database unfrozen)
- **Duration (customer impact)**: ~4 minutes, all simulated
- **Reviewer**: sandbox
- **Related**: #85 (ISS-164), #79 (ISS-158)

## Summary

The PostgreSQL instance was frozen so that every query hung. `/api/ready` began
returning 503, the storefront returned 500, and the status page — after a 2s
probe timeout — correctly reported the database as `outage`. Enabling maintenance
mode replaced the 500s with an honest 503 while leaving admin, readiness and the
status page reachable. Unfreezing and disabling maintenance restored service.

## Timeline (UTC)

| Time | Event |
| --- | --- |
| 07:50:26 | `SIGSTOP` on all postgres PIDs. Detected immediately by the drill. |
| 07:50:27 | `/api/ready` → 503 (3s connect timeout). Storefront `/en` → 500. |
| 07:50:31 | Status page → `outage` after 2.03s. Legal rendering logged the fallback. |
| 07:51:09 | Maintenance mode on. Storefront 503, `/status` 200, admin 307, ready 503. |
| 07:51:43 | `SIGCONT` on postgres. |
| 07:52:10 | `/api/ready` 200, status page `ok`, storefront 200. |

## Customer impact

- **Surface**: storefront (500s), checkout implicitly.
- **Who was affected**: nobody — simulated.
- **Orders or messages lost or duplicated**: none.
- **Data exposure**: none.

## Detection

- **How was it noticed**: the drill asserted it; in production the signal would
  be the readiness endpoint going 503.
- **Time from start to detection**: immediate *because it was induced*. This is
  the one number a drill cannot measure honestly, and it is why ISS-158 Phase D
  (external pinger + alert) is still the open gap: without it, the real detection
  path is a customer.
- **If a customer reported it first**, that is the finding. Here, the finding is
  that **there is still no pager**, so the drill exercised the runbook from
  "operator already knows" onward.

## Root cause

Simulated: a hung database. The realistic equivalent is a Neon compute stall, a
connection-pool exhaustion, or a paused project.

## What went well

- `/api/ready` distinguishes "process alive" from "can serve" and flipped to 503
  within its 3s budget, exactly as the runbook's step 1 says.
- The status page answered **without the database it was reporting on**, which is
  the only property that makes such a page meaningful.
- Maintenance mode kept the admin surface answering, so the operator could still
  read the state of the system while the storefront returned an honest 503.
  (Turning it *off* is an environment change — `MAINTENANCE_MODE=false` plus a
  redeploy. There is no admin toggle; the drill report's earlier wording said
  otherwise and was wrong.)

## What went badly

1. **`/status` returned the maintenance page during maintenance.** The page a
   customer is directed to was itself unavailable at the only moment it mattered.
   Fixed in this change; asserted by
   `tests/integration/maintenance-mode.test.ts`.
2. **The first outage simulation lied.** Freezing only the postmaster left an
   established backend answering pooled queries, so the status page said
   `operational` while a new client could not connect. Two lessons: the drill
   procedure must freeze backend processes too, and a status page that probes
   through a warm pool is *more forgiving* than readiness by design — documented
   in `src/modules/status/service.ts` rather than left implicit.
3. **2 seconds to say "outage" is long.** The initial 5s budget was measured, not
   guessed, and halved. A page someone loads *because they are worried* should
   not pause for five seconds before confirming their fear.

## Action items

| Action | Issue | Owner | Due |
| --- | --- | --- | --- |
| External pinger on `/api/ready` + 5-minute paging path | #79 (ISS-158 Phase D) | owner | before first real traffic |
| Re-run this drill against a preview deployment with real env (needs `RESTORE_SCRATCH_URL`-class access) | #80 (ISS-159) | owner | next quarterly game day |
| Add a `game-day` calendar recurrence with a named owner | #85 (ISS-164) | owner | at handover |
| Exercise rollback (game-day phase 5) once a second release tag exists; currently blocked — `v0.1.1` has no shipped deployment to roll back to | #85 (ISS-164) | owner | first game day after the next release |

## Review of this review

The PIR had a second reader before merge — an automated reviewer — and it found
fourteen problems in the drill artifacts across three rounds. All fourteen were real. That is worth writing
down, because "the drill passed" is exactly the claim a blameless review must be
most suspicious of:

| What was wrong | Where | Class |
| --- | --- | --- |
| "Maintenance mode can be turned off from the UI" — there is no admin toggle; it is `MAINTENANCE_MODE` + redeploy | this file | **The review described a recovery path that does not exist** |
| The page told customers "our team is aware" when detection may be their report | messages/en, es-MX | **A claim that could suppress the report that starts the response** |
| The drill passes when admin returns 500 or 404 — `!(admin === 503)` is not "reachable" | `incident-drill.ts` | False pass |
| The documented drill command runs all four phases against one environment, so it always "fails" | `OPERATIONS.md` | Instruction that cannot be followed |
| `pgrep -f postgres` freezes every cluster on the host | `reports/drills/…` | A drill that can cause the incident it rehearses |
| "Tells you which component is failing" overstated the email/storage checks | `OPERATIONS.md` | Overstated detection |
| `FINAL_RELEASE_REPORT.md` was truncated by a `verify.sh` run and committed | `reports/` | Unreviewed generated churn |
| The Spanish footer link rendered the English label — `footerLinkLabels` is a literal map and `zServiceStatus` was never added | `footer.tsx` | Translation that silently falls back, and an E2E that checked the href but not the text |
| Mailpit with `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION` reported `operational` while capturing mail | `health.ts` | Green page on a staging config that delivers nothing |
| The database probe keyed on `DATABASE_URL` and reported `not_configured` for a `POSTGRES_URL` deployment — which `runtimeDatabaseUrl()` supports | `service.ts` | The page denying the database the app was using |
| `pgrep -f postgres` also matches the shell running the freeze command, so the shell SIGSTOPs itself and the terminal hangs | drill procedure | Two lost commands during this drill |
| The reported 2.03s was measured against a warm legal cache; with the cache cold the page took 10.2s, because the layout makes three database reads for every page | drill measurement | **A performance claim that only held for the second request** |
| With a session cookie the page never answered at all (hung >55s) — the drill only ever probed anonymously | drill coverage | **The page was broken for the visitors most likely to use it** |
| The game day omitted rollback entirely, though ISS-164 names it as a phase | runbook | A required phase described as covered when it was not |

The ones to remember are the prose that described a non-existent recovery path,
and the two probes that reported healthy states for configurations that were not
healthy. None was caught by a test: the maintenance claim was caught by re-reading
the code it described, the "team is aware" line by a reader who noticed it
contradicted the detection section, and the mailpit and `POSTGRES_URL` bugs by
someone asking what the probe actually keys on rather than what it claims to
check. A green status page is a claim about the world; each of these made it a
claim about a variable.

## Audit cross-reference

- **Finding this validates**: **G-I02** ("no status page, on-call rota, or
  post-incident review") — all three were genuinely absent; two now exist and the
  third (on-call) is documented as a single-owner rotation.
- **Finding this validates**: **G-O03** ("no uptime monitoring or alerting") —
  the drill could not measure detection time for exactly this reason.
- **Finding this invalidates**: none. **G-I01** claimed `OPERATIONS.md` had no
  incident content; the section was added by fix 06 and this drill exercised it
  rather than contradicting it.
- **Findings still untested**: the rollback half of the decision tree (needs a
  real release to roll back — ISS-159's blocker).

## Did the runbook work?

- **Usable under pressure?** Yes, in order, with one correction: step 1 says
  `curl -sf /api/ready`; an operator should also load `/status`, which now
  survives both outage and maintenance. Added to the runbook.
- **Did the status page reflect reality?** Yes — after the probe timeout was
  reduced, and after `/status` was exempted from maintenance mode.
- **Rollback vs. fix?** Not exercised (no release to roll back locally). The
  decision tree was not changed.
