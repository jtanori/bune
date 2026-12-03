# Verification Debt

Gates deferred during the two-agent sequence. Each entry must name the phase that pays
it off; the file must be empty before the final release gate.

| Item | Deferred in | Payoff |
|---|---|---|
| Playwright: storefront + theme-fallback/override after ISS-104 parts 2-3 | Phase 1b | Phase 6 |
| `tests/integration/payments.test.ts` + `webhooks.test.ts` after ISS-105 merge | Phase 1b | Phase 6 |
| Session/authz integration suite (`auth-session.test.ts` additions) | Phase 1a | Phase 6 |
| `tsc` full run on `main` after the ISS-105 merge (killed under load) | Phase 1a | Phase 6 |
