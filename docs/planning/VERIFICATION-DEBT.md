# Verification Debt

Gates deferred during the two-agent sequence. Each entry must name the phase that pays
it off; the file must be empty before the final release gate.

| Item | Deferred in | Payoff |
|---|---|---|
| Playwright: storefront + theme-fallback/override after ISS-104 parts 2-3 | Phase 1b | Phase 6 |
| `tests/integration/payments.test.ts` + `webhooks.test.ts` after ISS-105 merge | Phase 1b | Phase 6 |
| Session/authz integration suite (`auth-session.test.ts` additions) | Phase 1a | Phase 6 |
| `tsc` full run on `main` after the ISS-105 merge (killed under load) | Phase 1a | Phase 6 |
| ISS-121 AC-2: re-seed over an existing DB (NULL-hash repair via `onConflictDoUpdate`) never executed/captured — CI databases are fresh per run and the sandbox has no Docker; needs one Docker-host run | PR #28 (2026-12-03) | One captured re-seed run, or the ISS-118 release gate |
| `theme-override` E2E spec has never executed in CI (`test.skip` without `THEME_PACKS`); needs the env var set in a Gate 6 run or a local themed server | First Gate 6 run 2026-12-03 (run 47057686332) | ISS-104 theme parts 2-3 verification |
