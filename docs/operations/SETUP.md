# First-run setup

The setup wizard lives at `/<locale>/admin/setup` and is visible to the owner
only (`legal:manage`). It is resumable at any point and its state survives
deployments because it is derived from the database, not from a cookie.

## The four steps

| Step                      | Complete when                                               | Where it writes                                          |
| ------------------------- | ----------------------------------------------------------- | -------------------------------------------------------- |
| 1. Take ownership         | an active owner exists                                      | `users` (existing owner-setup flow)                      |
| 2. Read our disclaimer    | an acceptance exists for the **current** disclaimer version | `admin_audit_log`, action `setup.disclaimer_accepted`    |
| 3. Review legal documents | the operator marked the editors reviewed                    | `admin_audit_log`, action `setup.legal_editors_reviewed` |
| 4. Go live                | mode is `live`, or `setup.went_live` exists                 | `legal_settings.compliance_mode` + `admin_audit_log`     |

The admin nav marks the wizard with a dot until all four are complete.

## What "going live" changes

`demo` and `live` differ in exactly one observable way: **the version strings
recorded on a new order's consent**. In `demo`, consent is stored prefixed
`demo:` so a demo-era acceptance can never later be mistaken for acceptance of
a published policy. In `live`, the published versions are recorded verbatim.

Everything else — the draft banner, the readiness checks, the legal pages —
behaves the same in both modes. Going live does **not** withdraw the draft
banner: it stays visible until the draft copy is actually replaced.

## Why it does not block

Any hard gate can be satisfied by pasting arbitrary text into the legal
editors, so a gate protects nobody while breaking legitimate preview
deployments. The wizard therefore:

- shows every unresolved readiness problem on the GO LIVE screen;
- records the exact warning list, and whether the operator acknowledged it,
  in `setup.went_live`;
- proceeds anyway.

"A deployment that went live with three unresolved warnings" is therefore a
fact you can query afterwards, which is the only durable form of a warning.

What still fails closed is unrelated to business policy and unchanged: a
database outage, an unknown compliance mode and a damaged schema all continue
to fail closed, because those are data-integrity conditions rather than a
judgement about how someone should run their business.

## Reading the state

```bash
npx tsx --conditions=react-server scripts/setup-state.ts
npx tsx --conditions=react-server scripts/setup-state.ts --json
```

Both flags matter, and both were verified rather than assumed:

- `--conditions=react-server` makes Node resolve the `server-only` marker to
  its no-op build. That package throws by design outside a React Server
  Component context, which is the guard working correctly — a CLI is not a
  client bundle, so opting in is the honest fix.
- the script exists instead of `tsx -e` because `tsx -e` evaluates as CommonJS,
  where top-level await is unavailable.

With no database reachable the script prints `mode: unknown` and one
"Draft fallback: database unavailable" warning rather than crashing — the same
degradation the admin page has, so the CLI can never report a healthier state
than the operator sees.

`complete` is true only when all four steps are done. `warnings` is the list
the GO LIVE screen would show right now — it is computed from
`readComplianceReport`, which degrades to "unavailable" rather than throwing, so
a broken database shows up as a warning instead of a 500.

## Disclaimer versioning

The disclaimer text lives in `src/config/legal-disclaimer.ts` and carries a
version. Bump it whenever the wording changes: an acceptance only counts for
the version it was given under, so editing the disclaimer re-opens step 2 for
everyone. That is deliberate — a stale acceptance that still looks valid is
worse than asking again.

## Operational notes

- Step 1 is the existing `owner-setup` flow (token, email allowlist, rate
  limit, zero-owner lock). The wizard links to it rather than reimplementing it.
- Step 4 reuses `saveLegalJurisdiction`, which serializes on the settings row,
  checks the revision and writes the `legal.jurisdiction` audit projection. The
  wizard adds a second audit row rather than a second write path.
- `SETUP_AUDIT_SALT` seeds the IP hash stored with an acceptance. It is not a
  security control; it only keeps two acceptances from the same address
  comparable without storing the address.
- A disclaimer edit that changes the version will make previously "complete"
  installs show the wizard as incomplete again. That is intended.

## Docs-to-issues sync — retired (ADR-037)

`scripts/sync-issue-plans.ts` and `scripts/sync-issue-state.ts` were retired on
2026-12-06. GitHub Issues are the single copy of record; there is no spec mirror to
keep in step and no status line for a script to reconcile.

**Consequence for older notes:** anything in this repository that says the spec files
are the canonical record, or that tells you to run `issues:sync` / `issues:state`,
predates the retirement and is wrong. Planning documents under
`docs/planning/issues/` are kept only while their issue is open — as context, not as
a record — and are archived once it closes. See
`docs/planning/TRACKER-RETIREMENT-PLAN.md` for the phases.

The 403 recorded in earlier revisions of this section is historical:
`gh api PATCH /issues/{n}` was blocked for the token this environment used, which is
part of why the sync never stayed current. `docs/planning/PENDING-GITHUB-SYNC.md` is
a historical runbook, not an outstanding task list.
