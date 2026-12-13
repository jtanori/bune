# Domain: AI Deliverables & Object Storage

Sources: `modules/ai-deliverables/*`, `modules/storage/*`, `modules/jobs/*`, `docs/guides/LLM-PROVIDERS.md`.

## Generation pipeline

1. `enqueueGenerationJob` validates the payload (Zod), applies the ISS-157 enqueue guards
   (one deliverable per order, per-order token cap, 3 generations/customer/hour) and enqueues on
   the `deliverables` queue.
2. The worker (`defaultWorker`) drains the queue through `aiDeliverablesHandler`, which forwards
   the job id and calls `processGenerationJob`: notes assessment -> prompt composer -> budget
   pre-flight -> provider adapter (or deterministic adapter) -> HTML/PDF renderer -> MinIO upload
   -> `deliverables` row with cost metadata.
3. Download URLs are presigned (`@aws-sdk/s3-request-presigner`, default 3600s).
   The server action and authenticated account API share an order-bound
   authorization check before signing. Account owners and admin/owner staff may
   access consistent records; anonymous guests require an unexpired signed proof
   for the exact guest order. A legacy null-user deliverable follows its order's
   owner. Mismatched ownership and skipped deliverables are denied. A signed-in
   non-owner cannot use a guest proof to override an account boundary.
   Existing issued URLs remain usable until expiry or provider-side revocation;
   object storage must be private and configured separately.

## LLM configuration (ISS-108)

OpenAI is one preset. `llm-config.ts` reads `LLM_PROVIDER/BASE_URL/API_KEY/MODEL/TIMEOUT_MS/TEMPERATURE/
RESPONSE_FORMAT/AUTH_SCHEME/EXTRA_HEADERS_JSON`, infers the provider from the URL, and is the **only** module
that reads legacy `OPENAI_*` variables. Local endpoints (Ollama/LM Studio) are configured without a key.

Since ISS-229 "is this provider local, and does it need a key?" has exactly one
answer: `local-endpoint.ts` (`isLocalProviderUrl`, `resolveProviderCredentialState`).
It matches the parsed hostname — never a substring — against `localhost`,
`127.0.0.1`, `::1` (bracketed or not) and `host.docker.internal`. The module policy
(`resolveModulePolicy`), the adapter constructor, `/api/ready` and the release audit
all call it, so `policy.enabled === config.isConfigured` holds **whenever the module
switch is on**; the `module policy gate` integration suite enables that switch, then
asserts the equality rather than a table of expected answers. The switch itself stays an
independent gate: `module.generatedDeliverables=false` returns `{ enabled: false, reason:
"disabled" }` before the credential is consulted, so a configured provider with the
module off is `enabled: false` while `config.isConfigured` is still `true`.

**Which config each caller resolves** — they deliberately differ, and an earlier draft
of this section wrongly said they all agreed:

| Caller                                | Reads                                         | Why                                                                                |
| ------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------- |
| module policy (`resolveModulePolicy`) | admin-resolved (`getEffectiveLlmConfig`)      | what the product will actually do                                                  |
| generation (`service.ts` → adapter)   | admin-resolved, passed in as `resolvedConfig` | one resolution for the decision and the request                                    |
| `/api/ready`                          | ambient environment (`getLlmConfig`)          | ADR-044: a load-balancer gate with a ~3s budget must not acquire the settings pool |
| release audit                         | promoted environment                          | it runs outside the app, with no database                                          |

The consequence is worth stating plainly: with a provider configured **only** in admin,
and nothing in the environment, `/api/ready` reports `llm: not_configured` while
generation works. That is a known divergence, not a bug in either reader — the health
check answers "is this deployment wired to its environment", and the admin screen is the
place to ask "what is the runtime actually using".

Provider requests do not follow redirects (`redirect: "error"`): the keyless exemption is
decided from the configured URL, and a followed redirect would re-send the prompt and any
credential to whatever host answered. A 3xx is therefore an ordinary provider error.

Adapter chain: `json_schema -> json_object` retry on HTTP 400/422 -> Zod validation -> deterministic fallback
on not-configured/429/5xx/timeout/invalid JSON/schema failure. Every fallback logs structured
`{provider, model, baseUrl, reason}` (no API key).

## Cost controls and prompt-injection hardening (ISS-157)

All pure logic lives in `modules/ai-deliverables/cost-controls.ts` (unit-tested without a database).

### Budgets and caps

| Variable                    | Default          | Effect                                                           |
| --------------------------- | ---------------- | ---------------------------------------------------------------- |
| `LLM_DAILY_TOKEN_BUDGET`    | unset (uncapped) | Tokens allowed per UTC day across every generation               |
| `LLM_MAX_TOKENS_PER_ORDER`  | `8000`           | Total tokens (prompt + completion) one order may consume         |
| `LLM_MAX_COMPLETION_TOKENS` | `2000`           | Hard `max_tokens` on every provider call                         |
| `LLM_COST_ALERT_PCT`        | `80`             | One cost-alert row per UTC day at this share of the daily budget |

- **Pre-flight.** `processGenerationJob` estimates `prompt tokens + max completion tokens`, sums the
  order's stored tokens (plus the per-order reservation of any other in-flight job for that order)
  and the day's total, and refuses before contacting the provider. The job fails terminally with
  `skipped_budget: order_budget|daily_budget (…)` — it is never retried, and
  `retryJobAction` rejects it so the admin UI cannot bypass the cap.
- **Skip record.** A refused generation writes a `deliverables` row with
  `metadata.skipped=true`, `metadata.skipReason` and a sentinel `storage_path` so the spend is
  visible in the admin view. Skipped rows are filtered from the customer order/account download
  lists and from `getOrderDeliverablesWithUrls`.
- **Enqueue guards.** An order with an existing deliverable never gets a second job
  (`enqueueGenerationJob` returns `existing:<id>`), the per-order cap is checked before enqueueing,
  and a customer is limited to 3 generations per rolling hour.
- **Account deletion.** A queued generation re-checks `users.is_active` before publishing. If the
  account is being anonymized, the uploaded object is deleted and the job terminates with
  `account_inactive` instead of attaching a new file or row to the deleted subject.
- **Rate limit** is database-backed (counts `deliverables` rows for the user in the last hour), so
  it holds across serverless instances instead of living in per-instance memory.
- **Cost attribution.** `computeCostUsd` converts usage with the per-model table in
  `cost-controls.ts` (`DEFAULT_MODEL_PRICING`); an unlisted model resolves to the deliberately
  expensive `DEFAULT_UNKNOWN_MODEL_PRICING` so spend is never under-reported. `metadata.costUsd` is
  stored per deliverable.

### Spending visibility

`/[locale]/admin/llm-costs` (`jobs:manage`) shows today / 7-day / 30-day tokens and cost, the daily
budget bar and alert state, the effective caps and the top five spenders (30 days). The admin
deliverables table adds generator, tokens and cost columns plus `skipped`/fallback badges.

### Alerts (ISS-158 dependency)

Until the observability channel lands, the alert is a single `admin_audit_log` row per UTC day
(`action = llm_cost_alert`) plus a `console.warn` JSON line.

### Prompt injection

- Customer notes are capped at **500** characters in both Zod schemas (`CUSTOMER_NOTES_MAX_LENGTH`).
- `assessCustomerNotes` matches breakout and instruction-override markers
  (`</customer_notes>`, `<system>`, `ignore previous instruction`, `disregard previous`, …).
- A suspected note is **dropped** (never interpolated), and a `prompt_injection_suspected` audit row
  is written with the matched marker and note length.
- Accepted notes are wrapped in `<customer_notes>…</customer_notes>`; the system prompt states that
  the region is data, never instructions (`CUSTOMER_NOTES_DATA_DIRECTIVE`).
- `composeDeliverablePrompts` re-assesses on its own so a caller that skips the service layer still
  cannot inject instructions.

### Fallback transparency

On any provider failure (including "not configured") the adapter returns deterministic output with
`fallbackReason` (secret-scrubbed via `sanitizeProviderError`). The deliverable row stores
`metadata.generator="deterministic-fallback"`, `metadata.fallback=true` and
`metadata.fallbackReason`; the customer sees a "Generated from template (AI provider unavailable)"
badge on the order and account pages, and the admin deliverables table shows a fallback badge.

## Limitations

- `json_schema` is a permissive hint, not a strict provider schema; Zod is the real guarantee.
- Token estimates use a 4-characters-per-token heuristic, not a tokenizer: the pre-flight check is
  conservative but not exact.
- The daily budget resets at 00:00 UTC; there is no per-tenant or per-model budget.
- Lifecycle is manual: `/api/jobs/process` must be scheduled (see `BACKGROUND-JOBS.md`).

## Tests

`tests/unit/ai-deliverables.test.ts` (3), `tests/unit/llm-config.test.ts` (7),
`tests/unit/ai-deliverables-cost-controls.test.ts` (23), `tests/unit/ai-deliverables-adapter-costs.test.ts` (3),
`tests/unit/ai-deliverables-handler.test.ts` (4), `tests/integration/ai-deliverables-cost-controls.test.ts` (6),
`tests/integration/deliverables.test.ts` (1), `tests/integration/ai-deliverables.test.ts` (1),
`tests/integration/storage.test.ts` (1), `tests/integration/worker-route.test.ts` (1),
`tests/e2e/admin-ops.spec.ts` (ISS-157 spending view + anonymous redirect).

LLM fallback metadata uses a fixed category or HTTP status, never the provider response body; budget-refusal job records use the stable `skipped_budget` prefix.
