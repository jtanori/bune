# ADR-035: Settings Classification, Runtime Configuration, and Secret Boundaries

- **Status:** Accepted
- **Date:** 2026-12-06
- **Issue:** ISS-182
- **Supersedes:** the environment-variable-as-policy pattern used by `MODULE_GENERATED_DELIVERABLES`, the `LLM_*` budget family, and `EMAIL_FROM`.

## Context

`MODULE_GENERATED_DELIVERABLES` was declared in `.env.example` and
`.env.production.example`, validated by `scripts/check-env-contract.ts`, and
promoted to Vercel by `scripts/deploy/env-manifest.ts`. **No runtime code read
it.** The module was in fact gated on "is `LLM_API_KEY` set", so enabling sales
of a product required editing a Vercel config var and redeploying — and the
flag an operator saw in the dashboard did not control anything.

The same pattern had spread to the LLM budgets (`LLM_DAILY_TOKEN_BUDGET`,
`LLM_MAX_TOKENS_PER_ORDER`, `LLM_MAX_COMPLETION_TOKENS`, `LLM_COST_ALERT_PCT`),
the model and provider settings, and `EMAIL_FROM`. Every one of these is a
*business or operational policy decision*, not a credential, yet all of them
were only changeable by redeploying.

A full audit of the environment surface (see
`docs/operations/SETTINGS-MATRIX.md`) also found variables that were documented
and promoted but never read by any runtime code, and variables read by code but
absent from every template. Both categories are a maintenance hazard: the
templates describe a system that does not exist, and operators cannot tell which
of the two hundred lines in `.env.production` actually matter.

## Decision

Every runtime setting is classified into exactly one of three homes, recorded in
one registry (`src/modules/settings/registry.ts`) that is the single source of
truth for the audit, the admin UI and the release checks.

### 1. Secret — environment only, never stored, never rendered

Credentials and integrity keys. The value is never a business choice, its
compromise is catastrophic, and rotating it is a security action.

`DATABASE_URL`, `BETTER_AUTH_SECRET`, `SETUP_AUDIT_SALT`, `CRON_SECRET`,
`OWNER_SETUP_TOKEN`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
`CONEKTA_PRIVATE_KEY`, `CONEKTA_WEBHOOK_SECRET`, `RESEND_API_KEY`,
`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `LLM_API_KEY`.

**Rule:** if a value authenticates, signs or decrypts, it is a secret. Secrets
are excluded from the admin UI entirely except for a configured/not-configured
indicator. If a future setting must be both secret *and* admin-editable, it is
stored encrypted under a master key that is itself a secret — a design this
repository does not currently need and therefore does not implement.

### 2. Config var — environment only, not secret, cannot be a DB read

Infrastructure identity and decisions the database cannot answer. Changing one
is a deployment change, and that is tolerable because the value describes *what
the deployment is*, not *how the business should behave*.

`APP_URL`, `NEXT_PUBLIC_APP_URL`, `MAINTENANCE_MODE`,
`HEADLESS_STOREFRONT_ONLY`, `CORS_ALLOWED_ORIGINS`, `SPEC_PUBLIC_ENABLED`,
`COOKIE_DOMAIN`, `S3_BUCKET_NAME`, `S3_REGION`, `S3_ENDPOINT`,
`S3_FORCE_PATH_STYLE`, `SMTP_HOST`, `SMTP_PORT`, `JITSI_BASE_URL`,
`OWNER_SETUP_EMAIL`.

Two hard constraints force this classification, and both are documented in the
registry as a `reason` per entry:

- **`MAINTENANCE_MODE`, `HEADLESS_STOREFRONT_ONLY`, `CORS_ALLOWED_ORIGINS` and
  `SPEC_PUBLIC_ENABLED` are read in `src/middleware.ts`.** The Edge runtime has
  no database client, so these cannot be DB reads without an extra network hop
  on every request. Maintenance mode additionally must keep working *when the
  database is down* — a DB-backed maintenance flag fails exactly when it is
  needed. These stay config vars, and redeploying to change them is accepted.
- **`NEXT_PUBLIC_*` values are inlined at build time.** They cannot be read from
  a database at runtime by definition.

### 3. Admin setting — database-backed, editable at runtime

Business policy. Stored in `app_settings` under the `configuration` key and
edited at `/[locale]/admin/settings/configuration`. The environment supplies a
*default*; the database wins once set.

`module.generatedDeliverables`, `llm.dailyTokenBudget`,
`llm.maxTokensPerOrder`, `llm.maxCompletionTokens`, `llm.costAlertPct`,
`llm.alertEmail`, `llm.model`, `llm.baseUrl`, `llm.temperature`,
`llm.timeoutMs`, `llm.responseFormat`, `llm.authScheme`, `email.fromAddress`,
`email.provider`, `legal.smokeRoutesEnabled`.

Admin settings are split into three tiers for the UI:

- **business** — decides what the store sells and what it spends.
- **operations** — affects monitoring and lifecycle, low blast radius.
- **developer** — safe to change but requires understanding the integration
  (base URL, timeout, auth scheme). Rendered behind an explicit disclosure so
  they are not changed casually.

### Resolution precedence

```
stored admin value  >  environment variable  >  registry fallback
```

The environment is a *default*, never an override. This is the opposite of the
usual twelve-factor instinct and it is the correct direction here: an operator
who switches the module on in the admin UI must not be silently switched back
off by a `MODULE_GENERATED_DELIVERABLES=false` left over in Vercel. A stored
value that fails validation is reported to the operator and the environment
default is used, rather than silently substituting a value nobody chose.

### Where the read happens

`src/modules/settings/service.ts` reads `app_settings` behind
`unstable_cache` with the `settings` tag and a 60-second TTL, mirroring
`src/config/legal.ts`. `src/modules/settings/runtime.ts` bridges resolved
settings into the existing pure resolvers (`getLlmConfig(env)` and
`getLlmBudgetConfig(env)`) by synthesizing an env map, so the ISS-157
cost-control maths and pricing table are unchanged and still unit-testable
without infrastructure.

`AiDeliverablesService` resolves its budget and adapter **per call**, not in the
constructor. The service is a module-level singleton; resolving configuration at
construction would freeze a budget the administrator just changed, which is the
same redeploy trap in a different place.

### Storage and audit

- One `app_settings` row per concern, key `configuration`, JSONB value.
  **No migration is needed** — the table already exists and is used by
  `owner_governance` and owner bootstrap.
- Writes are a single read-modify-write inside a transaction with
  `SELECT ... FOR UPDATE`, so two administrators saving different tabs cannot
  drop each other's keys.
- Every changed key writes one `admin_audit_log` row
  (`action = settings.updated`, `entityType = settings`, `entityId = <key>`)
  carrying before and after values. Sensitive settings are redacted by the
  writer even though none exist today, so adding one later cannot leak it into
  an append-only table.
- Authorization is the `settings:manage` capability, granted to `admin` and
  inherited by `owner`. The check runs against the session-derived role before
  any input is parsed.

### Setup wizard

The install wizard (`ISS-131`) gains a **Review your configuration** step
between the legal review and GO LIVE. It shows how many editable settings were
inherited from this deployment's config vars versus already set in admin, states
plainly whether AI deliverables are on sale, and links to the configuration
screen. Confirming writes a `setup.configuration_reviewed` audit row.

Like every other wizard step it **never blocks**. It is a statement of fact —
"the defaults were put in front of me" — not a gate. Nothing seeds, enables or
pre-approves a paid feature: `module.generatedDeliverables` defaults to false and
is never written by a migration, a seed, or the wizard.

## Consequences

**Positive**

- Enabling or disabling the sale of generated deliverables, and changing every
  spend limit, takes effect on the next request. No redeploy.
- The flag an operator sees in the dashboard is the flag the runtime obeys.
  `MODULE_GENERATED_DELIVERABLES` is no longer decorative.
- The classification is executable: `tests/unit/settings-registry.test.ts`
  fails if an admin setting's env default is undocumented, if a secret is not
  flagged sensitive, if the module default drifts away from off, or if the
  service goes back to reading `process.env` directly.
- The audit (`docs/operations/SETTINGS-MATRIX.md`) records the real state of
  every variable, including the ones that do nothing.

**Negative / accepted**

- Configuration is eventual within a 60-second cache window. A save revalidates
  the tag immediately, so the operator sees their own change at once; another
  warm instance may lag by up to the TTL. Accepted: it is a policy value, not a
  security control.
- `MAINTENANCE_MODE` still requires a redeploy. Accepted and documented — the
  Edge constraint and the database-outage requirement are genuine.
- A stored value can drift from the config var that seeded it. The admin screen
  shows provenance on every row exactly so this is visible rather than
  mysterious.

## Findings that are *not* part of this decision

Recorded here so they are not lost; each is tracked in the matrix with a
recommendation.

1. `SMTP_HOST` and `SMTP_PORT` are **required** by `scripts/check-env-contract.ts`
   and `scripts/deploy/preflight.ts`, and the release audit **blocks** a deploy
   whose `SMTP_HOST` is localhost — but the mailer reads neither. Email goes
   through HTTP (`MAILPIT_URL` or `RESEND_API_KEY`). The deploy gate therefore
   enforces a value that has no effect on delivery.
2. `EMAIL_PROVIDER` was declared "legacy/unused until ISS-127" and never read;
   transport selection is an implicit `NODE_ENV === "production" && RESEND_API_KEY`.
   It is now a real admin setting, which is what makes a Postmark-style provider
   swap a configuration change rather than a code change.
3. `JITSI_BASE_URL` is read by `src/modules/booking/jitsi.ts` but declared in no
   env template.
4. `SENTRY_DSN` and `ANALYTICS_ID` are documented, promoted and audited as
   "optional monitoring", but nothing reads them. Implementing observability is
   out of scope for this issue.
5. `STRIPE_PUBLISHABLE_KEY` is promoted but never read; no Stripe Elements
   integration exists yet.
6. `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` are promoted but never read by
   application code. Session signing is handled inside `src/modules/auth/service.ts`
   without them. **This is the highest-risk finding** and needs its own issue:
   either the variables are wired up or the template must stop implying they
   protect sessions.
7. `LEGAL_ROUTES_ENABLED` is consumed only as a workflow variable in
   `contract-migration.yml`; it is now also an admin setting with the same
   meaning, defaulting to on.

## Alternatives considered

- **Feature-flag service (LaunchDarkly-style).** Rejected: adds a paid external
  dependency and a second source of truth for values that are small, stable and
  already in Postgres.
- **A dedicated `settings` table with typed columns.** Rejected: a migration for
  what is fundamentally key/value configuration, against the standing preference
  to avoid migrations where the existing table fits. The registry supplies the
  typing that columns would have.
- **Environment as override rather than default.** Rejected: it reintroduces the
  redeploy trap the issue exists to remove.
- **Store secrets in the database, encrypted.** Rejected for now: it converts
  every credential into a row protected only by one master key, and widens the
  blast radius of a database compromise. Revisit only if operators make a
  concrete request for it.
