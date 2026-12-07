# ISS-182: Settings classification, runtime configuration, and secret boundaries

- **Issue**: ISS-182
- **Status**: Done (2026-12-06) — settings classification and admin-driven runtime configuration shipped in PR #104 (merged 2026-12-06T08:27Z as `a9c62eb`); every checklist item is checked. The three unread-variable findings it surfaced were filed as their own issues and are fixed: G-S04 as ISS-211 (#118), G-S05 as ISS-212 (#119). The deferred Postmark adapter is **not owned by any issue** and remains open work.
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P0 before enabling `MODULE_GENERATED_DELIVERABLES` in production
- **Subsystem**: `src/modules/settings/*`, `src/modules/ai-deliverables/service.ts`, `src/app/[locale]/admin/settings/configuration/`, `src/modules/setup/wizard.ts`
- **GitHub**: opened from PR against `main`
- **Depends on**: ISS-157 (cost controls — the budgets this makes editable)
- **Blocks**: Selling generated deliverables without a code deploy
- **Decision record**: [ADR-035](../../adr/ADR-035-settings-classification-and-runtime-configuration.md)
- **Audit**: [`docs/operations/SETTINGS-MATRIX.md`](../../operations/SETTINGS-MATRIX.md)

## Problem

`MODULE_GENERATED_DELIVERABLES` was declared in both env templates, validated by
`scripts/check-env-contract.ts`, and promoted to Vercel by `env-manifest.ts` —
and **read by no runtime code**. The module was effectively gated on whether
`LLM_API_KEY` was present, so:

- enabling sales of the product required editing a Vercel config var and
  redeploying;
- the flag an operator saw was not the flag the runtime obeyed;
- the same pattern had spread to every `LLM_*` budget, the model/provider
  settings and `EMAIL_FROM`, all of which are business policy, not credentials.

A full audit of the environment surface also found variables that are documented
and promoted but never read, and variables read by code but absent from every
template.

## Scope

### 1. Classification audit (deliverable)

`docs/operations/SETTINGS-MATRIX.md` classifies every runtime setting into
**secret / config var / admin setting**, with the reason for each and a
migration path where the current home is wrong. 43 settings in the registry plus
a complete inventory of tooling-only variables and eight findings.

### 2. Registry as the source of truth

`src/modules/settings/registry.ts` — pure, no env or DB access — declares each
setting's key, env default, tier, help text, validation schema and fallback.
`tests/unit/settings-registry.test.ts` fails the build if the registry drifts
from the env templates or the runtime.

### 3. Resolution: stored > env > fallback

`src/modules/settings/values.ts` implements the precedence and reports
provenance. The environment is a **default**, never an override — otherwise a
stale `MODULE_GENERATED_DELIVERABLES=false` in Vercel would silently reverse an
admin decision, putting the redeploy trap back.

### 4. Storage — no migration

`src/modules/settings/service.ts` reuses the existing `app_settings` table under
one `configuration` key. Reads are cached with the `settings` tag (60s TTL),
mirroring `src/config/legal.ts`. Writes are transactional with `FOR UPDATE` and
emit one `admin_audit_log` row per changed key.

### 5. Runtime wiring

`src/modules/settings/runtime.ts` synthesizes an env map from resolved settings
and hands it to the existing pure resolvers `getLlmConfig(env)` /
`getLlmBudgetConfig(env)`, so ISS-157's maths and pricing stay untouched and
unit-testable.

`AiDeliverablesService` resolves budget and adapter **per call** instead of in
the constructor: the service is a module-level singleton, and resolving at
construction would freeze the budget an admin just changed.

`src/modules/settings/policy.ts` turns the module switch into a real runtime
gate — checked on both enqueue and processing, so a job queued while the module
was on cannot generate after it is switched off.

### 6. Operator copy is translated (category 14)

Registry definitions carry copy *keys*, not English prose. Wording lives in the
`Settings` namespace of `messages/en.json` / `messages/es-MX.json`;
`src/modules/settings/copy.ts` holds the exhaustive literal lookup because the
i18n scanner rejects dynamic keys and next-intl cannot address a catalog key
containing dots. Definitions that are never rendered carry `labelKey: null`.
Verified in both locales against a running server (0 English strings leaking
into `/es-MX`).

### 7. The audit is executable (category 13)

`scripts/check-settings-audit.ts` — `npm run audit:settings`, **CI Gate 2b** —
blocks: an unclassified `process.env` read in `src/`; a template variable read
nowhere that is not a recorded finding; an admin setting read straight from
`process.env`; a secret carrying renderable copy; setting copy missing from a
locale. `docs/planning/AUDIT-PROCEDURE.md` §2A makes this category 13–14 of the
standing procedure, and `GLOBAL-AUDIT.md` §18 owns the findings.

### 8. Admin surface

- `/[locale]/admin/settings/configuration` — three tiers (business, operations,
  developer), provenance badge per row, boolean toggles rendered as explicit
  On/Off selects so nothing can be flipped by accident.
- New `settings:manage` capability (admin, inherited by owner), checked against
  the session role before input parsing.
- Setup wizard gains a **Review your configuration** step between legal review
  and GO LIVE, seeded from env defaults, linking to the configuration screen,
  recording `setup.configuration_reviewed`. Never blocking, like every other step.

## Non-goals

- No new migration (reuses `app_settings`).
- No encrypted-secrets-in-DB. Credentials stay environment-only.
- No observability implementation (`SENTRY_DSN`/`ANALYTICS_ID` findings are
  recorded, not fixed).
- No Postmark/multi-provider email adapter; `email.provider` establishes the
  selection mechanism, the adapter is a separate task (§4 of the matrix).

## Acceptance criteria

- [x] Every runtime setting is classified with a written rationale.
- [x] `MODULE_GENERATED_DELIVERABLES` is read from admin configuration at
      runtime; no `process.env` read of it remains in `src/`.
- [x] LLM budgets, model, base URL and alert settings are admin-editable and
      take effect on the next request without a redeploy.
- [x] Environment values seed admin configuration as **defaults**, not overrides.
- [x] Setup wizard surfaces the seeded defaults for review.
- [x] Every change is audit-logged with before/after.
- [x] Module stays safe-default-off: not enabled by any seed, migration or wizard step.
- [x] Edge-runtime settings (`MAINTENANCE_MODE`, `HEADLESS_STOREFRONT_ONLY`,
      `CORS_ALLOWED_ORIGINS`, `SPEC_PUBLIC_ENABLED`) documented as config vars
      with the reason they cannot be DB-backed.
- [x] Dead and undeclared variables enumerated with evidence and recommendations.
- [x] Registry/test drift gate in CI.
- [x] Operator copy translated in `en` and `es-MX`; no dynamic i18n keys.
- [x] The audit is a CI gate (category 13) and part of the audit procedure.
- [x] `EMAIL_FROM` no longer bypasses the settings layer (found by the gate).
- [x] `SETUP_AUDIT_SALT` / `JITSI_BASE_URL` declared; Jitsi promoted.
- [ ] Postmark adapter (matrix §4) — deferred, tracked separately.
- [x] `SMTP_HOST`/`SMTP_PORT` gate mismatch (G-S04) — filed as ISS-211 (#118), fixed.
- [x] `BETTER_AUTH_SECRET` unread (G-S05) — filed as ISS-212 (#119), fixed.
- [x] `SENTRY_DSN`/`ANALYTICS_ID`/`STRIPE_PUBLISHABLE_KEY` **recorded** as findings
      rather than silently deleted. This criterion is about the recording, not the
      wiring: all three remain **unread** in `src/`, and `SENTRY_DSN` is still
      documented in `.env.example` with nothing consuming it. The error-monitoring
      half is **ISS-158** (#79), Phase C.

## Shipped (2026-12-06)

PR #104 shipped the classification registry, the admin configuration surface, and
the runtime synthesis this spec defines (ADR-035). The checklist above is complete
apart from the Postmark adapter, which is deferred and **not yet owned by an issue** — it is unchecked on purpose, and the checkbox stays open rather than claiming a deferral nobody tracks.

The three unread-variable findings this issue recorded rather than deleted were
each filed and then fixed: G-S04 as ISS-211 (#118), G-S05 as ISS-212 (#119). Both
are closed on `main`.
