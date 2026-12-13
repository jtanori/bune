# Settings Matrix — Secrets, Config Vars and Admin Settings

**Issue:** ISS-182 · **Decision record:** [ADR-035](../adr/ADR-035-settings-classification-and-runtime-configuration.md)
**Baseline audit:** 2026-12-06 · **Lite settings update:** 2026-12-11 · **Registry:** `src/modules/settings/registry.ts`

This is the audit of every runtime setting in the application: where its value
comes from, why it lives there, and what an operator has to do to change it.

**This document is enforced, not just written.** `npm run audit:settings`
(`scripts/check-settings-audit.ts`, CI Gate 2b, audit procedure category 13)
warns about unclassified environment reads and fails on a variable declared but
read nowhere, an admin setting read straight from `process.env`, a secret that
carries renderable copy, or setting copy missing from a locale catalog. The
registry (`src/modules/settings/registry.ts`) is the machine-readable form of
this document; `tests/unit/settings-registry.test.ts` covers the finer
invariants.

**Rule of thumb**

| Home              | Choose it when                                                                        | To change it                                                                     |
| ----------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Secret**        | The value authenticates, signs or decrypts something.                                 | Rotate in Vercel; redeploy. Never in the DB.                                     |
| **Config var**    | The value describes what the deployment _is_, or is read where the DB is unavailable. | Edit in Vercel; redeploy.                                                        |
| **Admin setting** | The value is a business or operational _policy_.                                      | Edit in `/{locale}/admin/settings/configuration`; effective on the next request. |

---

## 1. Admin settings (15) — editable at runtime, no redeploy

Stored in `app_settings` under the `configuration` key. An environment variable,
where present, supplies a **default**; once set in admin, the database
wins. Every change writes an `admin_audit_log` row with before and after.

Labels and help text are **translated**, not embedded in the registry: each
definition carries copy _keys_ (`Settings.<slug>Label` / `Settings.<slug>Help`)
and the wording lives in `messages/en.json` + `messages/es-MX.json`. The
exhaustive literal lookup is `src/modules/settings/copy.ts` — literal because
the i18n scanner rejects dynamic keys, and dot-free because next-intl splits
catalog keys on dots.

### Business

| Setting key                    | Env default                     | Default        | What it decides                                                               |
| ------------------------------ | ------------------------------- | -------------- | ----------------------------------------------------------------------------- |
| `module.generatedDeliverables` | `MODULE_GENERATED_DELIVERABLES` | `false`        | Whether AI deliverables are on sale. **Default-off, never seeded on.**        |
| `llm.dailyTokenBudget`         | `LLM_DAILY_TOKEN_BUDGET`        | `0` (uncapped) | Tokens per UTC day across all generations.                                    |
| `llm.maxTokensPerOrder`        | `LLM_MAX_TOKENS_PER_ORDER`      | `8000`         | Total tokens one order may ever consume.                                      |
| `llm.maxCompletionTokens`      | `LLM_MAX_COMPLETION_TOKENS`     | `2000`         | Hard `max_tokens` on every provider call.                                     |
| `storefront.heroProductId`     | —                               | `auto`         | One eligible product UUID or Automatic (largest saving); no deployment value. |

The **Home page featured product** has its own search, selector and Save button. The setting is
shared between locales. Search results are not the source of truth: the server checks eligibility
again on save and on every fresh home request. No editor-provided URL, copy, price or photo is
stored here. A stale reference is marked unavailable and can be replaced or cleared, but the public hero
falls back to the first ranked product (or a catalog link) until it is valid again. If the public
pin query fails, `getHeroProductId` uses `auto` for that request only. It retries on every new
request, but emits a `storefront.hero` warning just once per process until a read succeeds.
The [editor](../specs/ADMIN_SPEC.md#home-page-featured-product-bune-lite) requires a fresh
configuration read, never that fallback. The selection read is independent of the [single catalog
snapshot](../domains/catalog-inventory.md#home-offers-bune-lite) for the hero and grid. This
read-side guarantee is not protection against delayed write replay after reset (F03).

### Operations

| Setting key                | Env default            | Default                 | What it decides                                                |
| -------------------------- | ---------------------- | ----------------------- | -------------------------------------------------------------- |
| `llm.costAlertPct`         | `LLM_COST_ALERT_PCT`   | `80`                    | Share of the daily budget that triggers one alert per day.     |
| `llm.alertEmail`           | `LLM_ALERT_EMAIL`      | _(empty)_               | Destination for that alert. Empty keeps it in the audit trail. |
| `email.fromAddress`        | `EMAIL_FROM`           | `orders@commerce.local` | From address on transactional mail.                            |
| `legal.smokeRoutesEnabled` | `LEGAL_ROUTES_ENABLED` | `true`                  | Whether post-deploy smoke checks /privacy and /terms.          |

### Developer

Shown behind an explicit disclosure: safe to change, but they require knowing
how the integration works.

| Setting key          | Env default           | Default                     | What it decides                                                |
| -------------------- | --------------------- | --------------------------- | -------------------------------------------------------------- |
| `llm.model`          | `LLM_MODEL`           | `gpt-4o-mini`               | Model id sent to the provider.                                 |
| `llm.baseUrl`        | `LLM_BASE_URL`        | `https://api.openai.com/v1` | OpenAI-compatible endpoint; provider name is inferred from it. |
| `llm.temperature`    | `LLM_TEMPERATURE`     | `0.3`                       | 0–2 sampling temperature.                                      |
| `llm.timeoutMs`      | `LLM_TIMEOUT_MS`      | `30000`                     | Milliseconds before a provider call is abandoned.              |
| `llm.responseFormat` | `LLM_RESPONSE_FORMAT` | `auto`                      | `auto` / `json_schema` / `json_object` / `none`.               |
| `llm.authScheme`     | `LLM_AUTH_SCHEME`     | `bearer`                    | How the API key is presented.                                  |

> `LLM_PROVIDER` is no longer read: the provider is inferred from `llm.baseUrl`
> (`inferProvider`) unless `LLM_PROVIDER` is set explicitly, which only the pure
> resolver does for compatibility. Set `llm.baseUrl` and the inference follows.

---

## 2. Config vars (27) — environment only, redeploy to change

### Storefront selection

| Variable      | Default                  | What it decides                                                                                                                                                                                                |
| ------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `THEME_PACKS` | configured `bune-retail` | Server process selection, including the DB-independent status shell. Bune alone pins the preset. Unknown names and conflicts with Bune warn and use config. Set `none` for no packs, then restart or redeploy. |

`storePolicy.featuredCurrency` is source policy, not an extra runtime variable or an exchange
rate. It is a display preference for a mixed catalog only.

### Edge-runtime and build-time constraints (cannot be DB reads)

| Variable                   | Why it cannot be an admin setting                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `MAINTENANCE_MODE`         | Read in `src/middleware.ts` (Edge, no DB client). Must also work **when the DB is down** — a DB-backed flag fails exactly when needed. |
| `HEADLESS_STOREFRONT_ONLY` | Read in `src/middleware.ts` to route before any Node runtime is reached.                                                               |
| `CORS_ALLOWED_ORIGINS`     | Read in `src/middleware.ts` to answer preflight before routing.                                                                        |
| `SPEC_PUBLIC_ENABLED`      | Read in `src/middleware.ts`.                                                                                                           |
| `NEXT_PUBLIC_APP_URL`      | `NEXT_PUBLIC_*` is inlined into the client bundle at build time.                                                                       |

### Order proofs (ISS-181)

| Variable                  | Default               | What it decides                                                                                                                                                                                                                                                 |
| ------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ORDER_PROOF_TTL_SECONDS` | `15552000` (180 days) | How long a guest order link stays valid. Shortening it is the safer direction; links already sent stop working. A config var, not an admin setting, because `issueOrderProof`/`verifyOrderProof` are synchronous and run on every guest order page — see §6.12. |

### Operational controls

| Variables                                                            | Deployment responsibility                                                          |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `EMAIL_PROVIDER`, `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION`, `MAILPIT_URL` | Transport selection and environment safety, also checked outside the DB (ADR-036). |
| `EMAIL_REPLY_TO`, `CONTACT_ACKNOWLEDGMENT`, `CONTACT_EMAIL`          | Mail routing and response policy.                                                  |
| `RETENTION_MODE`, `RETENTION_BATCH_SIZE`, `RETENTION_AUDIT_PURGE`    | Operator-controlled retention jobs and explicit purge protection.                  |
| `SESSION_TOKEN_LEGACY_ACCEPT`                                        | Compatibility during session migration.                                            |

### Infrastructure identity

| Variable                                                            | Why not an admin setting                                                                                                                                                                   |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `APP_URL`                                                           | Absolute origin for payment redirects; a deployment property.                                                                                                                              |
| `COOKIE_DOMAIN`                                                     | A cookie domain that disagrees with the host logs everyone out.                                                                                                                            |
| `S3_BUCKET_NAME`, `S3_REGION`, `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE` | Provisioning identity, paired with credentials that are secrets.                                                                                                                           |
| `SMTP_HOST`, `SMTP_PORT`                                            | Read by `modules/email/transport.ts` to decide whether a selected provider can deliver. No longer required by the gate; selected transport must be `resend` in production (ISS-211, §6.1). |
| `JITSI_BASE_URL`                                                    | Third-party service identity. See §6.3 and §6.10.                                                                                                                                          |
| `OWNER_SETUP_EMAIL`                                                 | Bootstrap allowlist that must be enforced before an owner exists.                                                                                                                          |

---

## 3. Secrets (15) — environment only, never stored or displayed

| Variable                                        | Protects                                                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                  | Database access (pooled runtime endpoint).                                                                                     |
| `BETTER_AUTH_SECRET`                            | Session signing (ISS-212). Signs `v1.<sid>.<mac>`; rotating it revokes every session. Read by `modules/auth/session-token.ts`. |
| `SETUP_AUDIT_SALT`                              | Salting the IP hash stored with disclaimer acceptance.                                                                         |
| `CRON_SECRET`                                   | Bearer token for `/api/jobs/process`.                                                                                          |
| `OWNER_SETUP_TOKEN`                             | One-time ownership claim.                                                                                                      |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`    | Stripe API and webhook verification.                                                                                           |
| `CONEKTA_PRIVATE_KEY`, `CONEKTA_WEBHOOK_SECRET` | Conekta API and webhook verification (`CONEKTA_SECRET_KEY` honored as legacy alias).                                           |
| `RESEND_API_KEY`                                | Resend transport.                                                                                                              |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`      | Object storage.                                                                                                                |
| `LLM_API_KEY`                                   | LLM provider (`OPENAI_API_KEY` alias). Unset **refuses** at a remote endpoint; local endpoints need no key (ISS-229).          |

`UNSUBSCRIBE_SECRET` and `ORDER_PROOF_SECRET` sign opt-out and guest order proofs respectively;
neither is public or editable in admin.

**Why these are not admin settings.** An operator changing a policy and an
operator rotating a credential are different actions with different review
needs. Storing credentials in the database would make one master key the only
thing protecting all of them, and would put them in every backup.

---

## 4. Provider swap: "what if we move from Resend to Postmark?"

The initial proposal treated provider choice as a business setting. ADR-036 supersedes it:
`EMAIL_PROVIDER` is deployment-only. Credentials remain secrets; `email.fromAddress` is a separate
admin setting. A future provider needs a real adapter and transport/readiness checks, not a new
choice on the Business form.

---

## 5. Variables outside the runtime registry

These are operational tooling, not application settings. They are listed so the
audit is complete.

| Variable                                                                                                                                                                                 | Consumed by                                 | Notes                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL_UNPOOLED`, `PROD_DATABASE_URL_UNPOOLED`                                                                                                                                    | migrations, backup, restore                 | Direct (non-pooled) endpoint.                                                                                                                                                                                                                    |
| `PROD_DATABASE_URL`                                                                                                                                                                      | release preflight audit                     | Protected copy of runtime URL; distinct runtime role.                                                                                                                                                                                            |
| `DIRECT_DATABASE_URL`, `POSTGRES_URL_NON_POOLING`, `POSTGRES_URL`                                                                                                                        | `infrastructure/db/urls.ts`                 | Provider-injected aliases for the direct endpoint, resolved by keyed lookup so the migration helper works with whatever name the integration injects. Leave empty unless the provider supplies one; `POSTGRES_URL` is accepted but never pushed. |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `NEON_API_KEY`, `NEON_PROJECT_ID`                                                                                                  | deploy scripts                              | Deployment credentials, GitHub-only.                                                                                                                                                                                                             |
| `BACKUP_PASSPHRASE`                                                                                                                                                                      | `scripts/deploy/backup.ts`                  | Encrypts backups.                                                                                                                                                                                                                                |
| `RELEASE_GATE_ENABLED`                                                                                                                                                                   | GitHub repository variable                  | Release kill switch.                                                                                                                                                                                                                             |
| `ALLOW_DEMO_SEED`                                                                                                                                                                        | `src/infrastructure/db/production-guard.ts` | Must never be true in production.                                                                                                                                                                                                                |
| `GITHUB_SHA`, `GITHUB_TOKEN`, `GITHUB_REPOSITORY`, `GITHUB_OUTPUT`, `GITHUB_STEP_SUMMARY`, `GITHUB_REF_NAME`, `GITHUB_ACTOR`                                                             | CI only                                     | Injected by Actions.                                                                                                                                                                                                                             |
| `PROD_APP_URL`, `RELEASE_TAG`, `RELEASE_SHA`, `RELEASE_STATE_DIR`, `HEALTH_OK`, `READY_OK`, `CONTRACT_APPLIED`, `MIGRATION_FAILED`, `RESTORE_TARGET_URL`, `RESTORE_SCRATCH_URL`, `DRILL` | deploy/drill scripts                        | Script-local.                                                                                                                                                                                                                                    |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`                                                                                                                                      | `llm-config.ts` fallbacks                   | Accepted as aliases, intentionally undeclared.                                                                                                                                                                                                   |
| `LLM_HTTP_REFERER`, `LLM_APP_NAME`                                                                                                                                                       | `llm-config.ts` (OpenRouter headers)        | Intentionally undeclared; optional.                                                                                                                                                                                                              |
| `PLAYWRIGHT_TEST_BASE_URL`                                                                                                                                                               | E2E tests                                   | Test-only.                                                                                                                                                                                                                                       |

---

### 6.12 `ORDER_PROOF_*` arrived unclassified — **Classified here**

The order-proof work (ISS-181) added two reads that no document mentioned. The
audit gate reported both the moment this branch was rebased onto `main`:

- `ORDER_PROOF_SECRET` — **secret**. It signs guest order links and must never
  render; it now also appears in both templates, so the "declared somewhere"
  check is satisfied rather than waived.
- `ORDER_PROOF_TTL_SECONDS` — **config var**, deliberately _not_ an admin
  setting. `issueOrderProof`/`verifyOrderProof` are synchronous pure functions
  called on every guest order page; making them async to read `app_settings`
  would add a database round-trip to a hot path for a value that changes
  approximately never. Promoting it is a real change with a real cost, so the
  matrix records the reason instead of shipping a rendered field that would not
  take effect — which is exactly the failure mode ADR-035 exists to prevent.

## 6. Findings — declared but never read, or read but never declared

Each finding states the evidence and a recommendation. None is a security
defect on its own; several are correctness or maintenance hazards.

### 6.1 `SMTP_HOST` / `SMTP_PORT` gate a deploy but not email delivery — **Fixed (ISS-211)**

`scripts/check-env-contract.ts` used to fail a production deploy when
`SMTP_HOST` was missing or pointed at localhost, while **no runtime code read
either variable**: transport was chosen by `RESEND_API_KEY` presence and mail
went out over HTTP. The gate enforced a value with no bearing on whether mail
sends, and an operator could pass it with mail silently going to Mailpit.

Both halves are gone (ADR-036). `modules/email/transport.ts` is now the single
decision, called by the runtime _and_ by the gate, so they cannot disagree:

- Mailpit can never be selected in production.
- `EMAIL_PROVIDER` selects the transport and is required in production.
- A production env with no working transport is a **blocking** failure.
- `SMTP_HOST`/`SMTP_PORT` are read by the resolver (so they are no longer
  exempt in `KNOWN_UNREAD`) but are no longer required by the manifest, because
  **no SMTP transport is implemented**. Selecting `smtp` in production fails
  with a message naming Resend as the working option.

### 6.2 `EMAIL_PROVIDER` was dead — **Fixed (ISS-211)**

Declared "legacy/unused until ISS-127" and filed under `targets: "never"` in the
deploy manifest; read by nothing. It is now the transport selector, read at
runtime and by the release gate, and required in production. The historical
value `smtp` is still accepted and keeps its local meaning (Mailpit).

### 6.3 `JITSI_BASE_URL` is read but never declared — **Medium**

`src/modules/booking/jitsi.ts:10` reads it; it appears in no env template and in
no `env-manifest` entry, so it is never promoted to Vercel. Production therefore
always uses the public default. Now documented as a config var.

**Recommendation:** add it to `.env.production.example` and the manifest if
self-hosted Jitsi is intended.

### 6.4 `SENTRY_DSN` / `ANALYTICS_ID` are promoted but unread — **Medium**

Both are documented, pushed to Vercel, and audited as "optional monitoring", but
nothing reads them. The release audit warns when they are absent, implying
observability exists when it does not. Implementing observability is out of
scope for ISS-182; recorded so the misleading audit text can be fixed.

### 6.4b `LLM_ALERT_EMAIL` is promoted and editable but unread — **Low** (ISS-229 follow-up)

The registry, the copy, both env templates and the promotion manifest all carry it,
and nothing reads it: `recordDailyCostAlertOnce` (`modules/ai-deliverables/service.ts`)
writes one `admin_audit_log` row per UTC day plus a `console.warn`, and never calls an
email transport. It is also absent from `LLM_ENV_BRIDGE` (`settings/runtime.ts`), so a
stored value cannot reach the budget resolver either.

Not fixed here, because wiring it is a feature (outbound alerting) and deleting it
discards a stored value: the label now reads **"Cost alert email (not sent yet)"**, the
help text says **recorded only**, the manifest note says the same, and this entry keeps
the variable visible to the audit instead of letting it read as consumed. The honest end
states are "wire it to `EmailService`" or "delete the key"; both are a decision, not a
cleanup.

### 6.5 `STRIPE_PUBLISHABLE_KEY` is promoted but unread — **Low**

No Stripe Elements integration exists. Harmless, but it implies a payment UI
that has not been built.

### 6.6 `BETTER_AUTH_SECRET` — **Fixed (ISS-212)**; `BETTER_AUTH_URL` remains unread — **Low**

`.env.example` presented `BETTER_AUTH_SECRET` as the session signing secret and
the manifest pushes it to production, but **no application code read it**:
sessions were opaque random rows, so rotating the secret revoke nothing. An
operator reasonably believed a control existed.

It now signs session tokens (ADR-036 is unrelated; the rule is in
`modules/auth/session-token.ts`): the browser holds `v1.<sid>.<mac>`, the row
holds only the `sid`, the MAC is verified with `timingSafeEqual` **before** any
query, and rotating the secret invalidates every issued session immediately.
Production fails closed when it is unset. Its `KNOWN_UNREAD` exemption is gone.

`BETTER_AUTH_URL` is still read by no runtime code. It is canonical-origin link
building for deployment tooling; removing it from the templates needs a decision
about absolute links in email, so it stays listed with that reason rather than
being deleted to make the report look clean.

### 6.7 `LEGAL_ROUTES_ENABLED` was workflow-only — **Narrowed here**

Consumed only as a GitHub repository variable in `contract-migration.yml`. It is
now also an admin setting with the same meaning for the smoke check.

### 6.8 `EMAIL_FROM` was read around the settings layer — **Fixed here (G-S08)**

The transports read `process.env.EMAIL_FROM` directly while `email.fromAddress`
became an admin setting. That combination is worse than either alone: the admin
field renders, accepts a save, writes an audit row — and changes nothing.
Found by the new gate (`settings-no-ambient-admin-reads`), not by review.

`mailpit.ts`/`resend.ts` now take the sender from the caller, and
`EmailService.send` resolves it from the admin setting with a safe fallback.

### 6.9 `SETUP_AUDIT_SALT` was classified but undeclared — **Fixed here (G-S09)**

Read by `src/app/actions/setup.ts`, absent from every template, so production
silently used the `"setup-audit"` default — a salt that is in the source tree.
Now declared in `.env.example` with an explanation of what changing it does.

### 6.10 `JITSI_BASE_URL` could never reach production — **Fixed here (G-S07)**

Read by `src/modules/booking/jitsi.ts`, in no template, and in no
`env-manifest` entry — so the promotion script had no way to set it and every
deployment silently used the public default. Now documented in both templates
and promoted to Vercel by the manifest.

### 6.11 `MODULE_GENERATED_DELIVERABLES` was decorative — **Fixed here**

Declared, validated, promoted, read by nothing. The module was effectively gated
on `LLM_API_KEY` presence. Now the switch the runtime actually obeys; see
`src/modules/settings/policy.ts` and the module gate added to
`AiDeliverablesService`.

---

## 7. What an operator does

**Turn AI deliverables on, now, without a redeploy**

1. `admin/settings/configuration` → Business → the generated-deliverables switch → **On** → Save.
2. Set _Daily token budget_ and _Token cap per order_ on the same screen.
3. Confirm `LLM_API_KEY` is present in Vercel (shown as configured; the value is never displayed).
4. The next request obeys the new policy. `/admin/llm-costs` shows the module state.

**Review the defaults a deployment shipped with**

The setup wizard's _Review your configuration_ step lists how many settings were
inherited from config vars versus already set in admin, and whether deliverables
are on sale. Confirming records `setup.configuration_reviewed` in the audit trail.

**Find out why a value is what it is**

Every row on the configuration screen shows its provenance: _set in admin_, _env
default_, or _built-in default_. A stored value that fails validation is flagged
rather than silently replaced.

---

## 8. Re-running this audit

`docs/planning/AUDIT-PROCEDURE.md` §2A is the procedure (categories 13–14).
The short form:

```bash
npm run audit:settings                      # the gate: classification + honesty
npx vitest run tests/unit/i18n.test.ts \
                tests/unit/settings-registry.test.ts   # copy + registry invariants
```

Then read §6 and confirm every recorded finding is still accurate. A finding
that has been fixed gets marked addressed with its commit — per the audit
procedure, findings are never deleted, because the history is the evidence
that the audit worked.
| `ORDER_PROOF_SECRET` | Signs guest order links (ISS-181); falls back to `BETTER_AUTH_SECRET`. |
