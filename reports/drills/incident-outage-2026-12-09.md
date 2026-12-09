# Incident drill — 2026-12-09 — database outage

Executable record of the ISS-164 drill: **DB outage → maintenance mode → status
page → recovery**, driven by `scripts/deploy/incident-drill.ts`.

Unlike `restore-branch.md`, this drill could be run to completion locally: the
database was a real PostgreSQL 16 instance on `localhost:5433`, stopped with
`SIGSTOP` so that every query hung rather than failing fast — the failure shape
that a killed postgres does not reproduce.

- **Mode**: local, real server (`next start`, production build)
- **Target**: `http://localhost:3000`
- **Result**: PASS (all four phases, in order, as the environment changed)
- **Run by**: sandbox
- **Reviewed**: `docs/operations/incidents/2026-12-09-database-outage-drill.md`

## How the outage was induced

```bash
# DRILL HOST ONLY. `pgrep -f postgres` matches every cluster on the machine;
# on a shared host this freezes unrelated databases and the drill becomes an
# incident. Use a disposable host, or narrow the match to the drill cluster's
# PIDs and its client backends.

# `pgrep -f postgres` also matches the SHELL RUNNING THIS COMMAND, because the
# word "postgres" is in its own command line. The shell then SIGSTOPs itself and
# the terminal appears to hang — this happened twice while running this drill.
# Resolve the PIDs first, in a process whose command line does not match:

# Freeze every postgres process, not just the postmaster:
#   the client backends are separate PIDs and keep answering pooled queries.
PIDS=$(ps -eo pid,args | grep -E "native/bin/postgres|^ *[0-9]+ postgres:" \
  | grep -v grep | awk '{print $1}')
echo "freezing: $PIDS"
for p in $PIDS; do kill -STOP $p; done

# Recover (same list):
for p in $PIDS; do kill -CONT $p; done

# A stopped process stays stopped until SIGCONT. If a run looks hung, check
# `ps -o stat -p <pid>` for `T` before assuming the database is at fault.
```

The first attempt froze only the postmaster and its workers. The running server
still answered `select 1` from an already-established backend connection, so the
status page reported `operational` while a *fresh* client failed to connect. That
is worth recording: a pooled connection is more forgiving than the deployment is,
and `nominal` passing after that freeze was a false negative, not a bug in the
probe.

## Phases

### 1. Nominal

```
[incident-drill] PASS nominal: ready=200 status-page=200 overall=ok
```

### 2. Outage (database frozen)

```
[incident-drill] PASS outage: ready=503 status-page=200 overall=outage
```

Observed during this phase:

| Endpoint | Before | During outage |
| --- | --- | --- |
| `/api/ready` | 200 | **503** (3s connect timeout) |
| `/en/status` | 200, `ok` | 200, `outage`, in **2.03s** |
| `/en` (storefront) | 200 | **500** |

The storefront's 500 is the reason the runbook's next step is maintenance mode:
an unhandled database error is a worse customer experience than an honest 503
with a retry hint.

The status page's 2.03s is the probe's timeout doing its job. The first value
(5s) meant the page took five seconds to say "outage" — measured, not guessed —
and was reduced to 2s.

### Correction, measured later the same day

That 2.03s was **not** the page's cost. It was measured against a warm
`unstable_cache` for legal content: the layout's database reads were already
resolved, so all that remained was the 2s probe. With `.next/cache` cleared and
the database frozen before the first request, the same anonymous page took
**10.2s** — three layout reads (session, legal identity, legal bundle) each
waiting out the pool's 10s `connect_timeout`, in series.

Worse, and missed entirely by this drill because it only ever probed
anonymously: for a visitor **with a session cookie** the page never answered at
all. It hung past 55s. Most people checking a status page mid-incident are
signed in.

Both are fixed (ADR-043): the middleware marks `/status`, and the layout skips
its database reads on that route. Re-measured after the fix, with no cache and
the database frozen from the start:

| Case | Before | After |
| --- | --- | --- |
| anonymous `/en/status` | 10.2s | **2.02s** |
| `/en/status` with a session cookie | never (hung >55s) | **2.02s** |
| `/es-MX/status` | not measured | **2.02s** |

The lesson is the drill's own: it tested the case that was easiest to test
(anonymous `curl`) and reported the number it got. Nothing in the procedure
required a signed-in request, so nothing caught the path almost every real
visitor takes.

### 3. Maintenance mode (still during the outage)

```
[incident-drill] PASS maintenance: storefront=503 ready=503 status-page=200 admin=307
```

| Endpoint | Status | Meaning |
| --- | --- | --- |
| `/en` | 503 | Maintenance page, `Retry-After: 3600` |
| `/en/status` | **200** | Still reachable — the whole point |
| `/en/admin` | 307 | Redirects to login: the admin surface stays reachable while the storefront is down. Turning maintenance *off* is `MAINTENANCE_MODE=false` + redeploy — there is no admin toggle |
| `/api/ready` | 503 | Still honest about the database |

**Finding fixed during this drill:** `/status` was *not* on the maintenance
bypass list. The page customers are told to check was returning the maintenance
page. `src/config/maintenance.ts` now bypasses it, and
`tests/integration/maintenance-mode.test.ts` asserts it.

### 4. Recovery

```
[incident-drill] PASS recovery: storefront=200 ready=200
```

Database unfrozen, maintenance off, storefront and readiness green again.

## What the drill actually proved

1. The operator sequence in `OPERATIONS.md` works as written, in order.
2. The status page tells the truth during a real outage (503 readiness → `outage`
   on the page) and does not require the database it is reporting on.
3. The status page survives maintenance mode, which it previously did not.
4. A frozen database costs the page ~2s, not an unbounded hang.
5. **Rollback (phase 5) was not exercised.** ISS-164 asks the game day to cover
   outage → maintenance → rollback → review. `rollback.yml` needs a release tag
   and a live target deployment; the only tag is `v0.1.1` and no production
   deployment has shipped against it, so there is no `previous` to roll back to.
   Recorded as an unverified phase rather than described as done.
6. **Not** proven here: a real Resend delivery, a real Vercel rollback, and the
   paging path (no alert channel exists yet — ISS-158 Phase D). The review
   records those as open.
