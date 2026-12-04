# Verification Debt

No open items. The final release gate (ISS-118) requires this file to be empty; the open-debt
table below is intentionally empty and `scripts/check-verification-debt.ts` enforces it.

| Item | Deferred in | Payoff |
|---|---|---|

## Resolved (2026-12-04)

| Item | Paid off by |
|---|---|
| Playwright: storefront + theme-fallback/override after ISS-104 parts 2-3 | Gate 6 on `main` run [47279223063](https://github.com/jtanori/com/actions/runs/47279223063) (post-ISS-104/119). Storefront, catalog/PDP, and theme-fallback specs all passed. |
| `tests/integration/payments.test.ts` + `webhooks.test.ts` after ISS-105 merge | Gate 4 on `main` run [47279223063](https://github.com/jtanori/com/actions/runs/47279223063): the full 28-file integration suite (including payments/webhooks) passed. |
| Session/authz integration suite (`auth-session.test.ts` additions) | Gate 4 on `main` run [47279223063](https://github.com/jtanori/com/actions/runs/47279223063): `auth-session.test.ts` and the admin RBAC suites passed. |
| `tsc` full run on `main` after the ISS-105 merge (killed under load) | Gate 1 has been green on every `main` push since, including run [47279223063](https://github.com/jtanori/com/actions/runs/47279223063). |
| `theme-override` E2E spec never executed in CI (`test.skip` without `THEME_PACKS`) | ISS-118 adds Gate 6b to `scripts/verify.sh` **and** `ci.yml`; PR run [47293840580](https://github.com/jtanori/com/actions/runs/47293840580) executed `THEME_PACKS=atelier-sample npx playwright test tests/e2e/theme-override.spec.ts` — **1 passed (2.6s)**, not skipped. |

## Resolved earlier

- **ISS-121 AC-2** (re-seed over an existing DB — NULL-hash repair via `onConflictDoUpdate`):
  paid off 2026-12-03 with a real PostgreSQL 16.16 run (embedded binaries in the sandbox, no
  Docker needed after all): NULL hashes repaired, absent `customer@example.com` recreated, all
  three seeded users authenticate; commands + captured output in the issue spec's AC-2 evidence.
