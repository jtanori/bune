# GH-229 + GH-228 — implementation plan (local-provider truth, then env docs)

- **Issues:** [#229](https://github.com/jtanori/com/issues/229) (fix) and [#228](https://github.com/jtanori/com/issues/228) (docs)
- **Base:** `main` @ `65fdb2f`
- **Branch:** `arena/ea624dea-com`
- **Status:** #229 implemented (Part A) with release-audit warning **option B**;
  #228 (Part B) planned, not started
- **Record:** GitHub is the system of record (ADR-037). This file is drafting scratch
  before the work lands; it is not a second copy to keep in sync.

## 0. Why these two are one track, in this order

#228 cannot be written honestly until #229 fixes the behaviour it has to describe.
Today `.env.production.example` would have to say _"`host.docker.internal` is refused
even though the adapter would accept it, and `[::1]` is accepted by the policy but
rejected by the adapter"_ — documenting a bug as if it were a contract.

So: **#229 first (behaviour, one source of truth), then #228 (document the settled
truth).** If #228 has to ship first for some reason, it documents the _current_
divergent behaviour plus a link to #229 — never the intended behaviour (see §3.9).

Neither issue needs a migration, a new dependency, or an ADR: #229 consolidates an
existing decision, #228 changes comments only.

---

# Part A — GH-229: one local-provider answer

## A1. What is actually true today (verified against the working tree)

| #   | Path                | File:line                                                            | Test used                                                                                              |
| --- | ------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | Module policy       | `src/modules/settings/policy.ts:38-41`                               | `/localhost\|127\.0\.0\.1\|::1/` against the **raw string**                                            |
| 2   | Adapter config      | `src/modules/ai-deliverables/llm-config.ts:31-37` (`isLocalBaseUrl`) | `new URL(baseUrl).hostname` ∈ `{localhost, 127.0.0.1, ::1, host.docker.internal}`                      |
| 3   | Adapter constructor | `src/modules/ai-deliverables/adapters/openai.ts:54`                  | re-derives `isConfigured` from the **override** base URL (`Boolean(apiKey) \|\| !base.requiresApiKey`) |
| 4   | Readiness probe     | `src/app/api/ready/route.ts:44`                                      | `getLlmConfig()` — the **raw env**, not the admin-resolved config                                      |
| 5   | Service gate        | `src/modules/ai-deliverables/service.ts:125`                         | `(await getEffectiveLlmConfig()).isConfigured` — admin-resolved                                        |

Five decisions, four different answers. The issue names two of them; 3 and 4 fail the
same way and belong in the same fix, because a "one source of truth" that leaves two
callers on the old rules is not one source of truth.

Measured behaviour of the current code (`node`, this checkout):

| `LLM_BASE_URL`                                                    | policy                              | adapter `isConfigured`                         | Today's result                                      |
| ----------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------- | --------------------------------------------------- |
| `http://localhost:11434/v1`                                       | local                               | `true`                                         | works                                               |
| `http://127.0.0.1:11434/v1`                                       | local                               | `true`                                         | works                                               |
| `http://host.docker.internal:11434/v1`                            | **remote** → `missing_provider_key` | `true`                                         | refused although the adapter would run              |
| `http://[::1]:11434/v1`                                           | local                               | **`false`** (`hostname` is `"[::1]"`)          | enabled, then a silent deterministic fallback       |
| `http://127.0.0.2:11434/v1`                                       | remote                              | remote                                         | refused (both agree; loopback but not allowlisted)  |
| `http://2130706433/v1`, `http://127.1/v1`, `http://0x7f000001/v1` | remote                              | **local** (`URL` canonicalises to `127.0.0.1`) | enabled with **no key**                             |
| `https://localhost.evil.example.com/v1`                           | **local**                           | remote                                         | enabled with no key → keyless call at a public host |
| `http://localhost@evil.example.com/v1`                            | **local** (matches inside userinfo) | remote                                         | same, worse: looks like localhost, is not           |
| `http://LOCALHOST.:11434/v1`, `http://localhost./v1`              | remote                              | **local** (`localhost.` ≠ `localhost`)         | enabled with no key                                 |

The last three rows are the security argument for the fix: **the regex enables the
module without a credential on hosts the adapter treats as remote**, and the adapter
then calls a public endpoint with no `Authorization` header. The adapter's parse-based
check fails _closed_; the policy's regex fails _open_. That asymmetry — not just the
docker-host annoyance — is why this is a `fix`, not a `chore`.

Also divergent, and not mentioned in the issue:

- **`OPENAI_API_KEY`.** `llm-config.ts:76` accepts `LLM_API_KEY` **or** `OPENAI_API_KEY`;
  `policy.ts:38` only checks `LLM_API_KEY`. An operator on the documented one-cycle
  legacy alias sees `missing_provider_key` while the adapter is fully configured.
- **`0.0.0.0`.** Rejected by both. Keep rejecting it (it is a bind address, not a
  client target) but say so, because `check-env-contract.ts` _does_ treat `0.0.0.0` as
  local for database URLs and operators will assume symmetry.

## A2. Decision

**One exported, pure helper is the only definition of "a local provider", and every
caller asks the same resolved config object, not the raw environment.**

Three concrete pieces:

### A2.1 New pure module `src/modules/ai-deliverables/local-endpoint.ts`

Pure, no `server-only`, no `process.env`, unit-testable in isolation:

```ts
export const LOCAL_PROVIDER_HOSTS = [
  "localhost",
  "127.0.0.1",
  "::1",
  "host.docker.internal",
] as const;

/** Parsed hostname, lowercased, brackets and a single trailing dot removed. */
export function normalizeProviderHost(hostname: string): string;

/** True only for http/https, a parseable URL, and an allowlisted hostname. */
export function isLocalProviderUrl(baseUrl: string): boolean;

/** The single credential decision: { isLocal, requiresApiKey, isConfigured }. */
export function resolveProviderCredentialState(input: { baseUrl: string; apiKey: string | null }): {
  isLocal: boolean;
  requiresApiKey: boolean;
  isConfigured: boolean;
};
```

Rationale for a separate file rather than exporting from `llm-config.ts`:
`settings/policy.ts` currently has no dependency on the AI module, and the unit test
surface for "what counts as local" should not need to drag in the whole config
resolver. `llm-config.ts`, `policy.ts`, `adapters/openai.ts` and `ready/route.ts`
import the helper.

### A2.2 `llm-config.ts` keeps its shape, loses its duplicate

- `isLocalBaseUrl` is deleted; `local = isLocalProviderUrl(baseUrl)`.
- `requiresApiKey: !local` and `isConfigured: Boolean(apiKey) || local` are replaced by
  one call to `resolveProviderCredentialState`.
- `inferProvider` calls the helper (unchanged behaviour for the four URLs; `localhost.`
  and `[::1]` now infer `ollama` correctly).
- `getLlmConfig` stays pure and side-effect free. **No default changes**: still
  `https://api.openai.com/v1` and `gpt-4o-mini`.

### A2.3 `policy.ts` stops re-deriving anything

```ts
const config = await getEffectiveLlmConfig(); // settings → env → fallback
if (!config.isConfigured) return { enabled: false, reason: "missing_provider_key" };
return { enabled: true, reason: "enabled" };
```

This is the smallest change that closes all five divergences at once: the base URL,
the legacy `OPENAI_API_KEY` alias, the default base URL, and the local rule come from
the same object the adapter will use.

Import graph: `settings/policy → settings/runtime → ai-deliverables/{llm-config,cost-controls}`,
`ai-deliverables/service → settings/policy`. No cycle (`llm-config` imports no settings
code). `buildLlmEnv` reads through the already-cached settings layer, so the extra
call is a cache hit, not a second query.

_Fallback option if the reviewer objects to the new import edge:_ keep the direct
`settings["llm.baseUrl"]` read and call `resolveProviderCredentialState` with
`firstNonEmpty` over `LLM_API_KEY`/`OPENAI_API_KEY`. Same behaviour, one more place
that has to remember the alias. Prefer A2.3.

### A2.4 `adapters/openai.ts` stops re-deriving `isConfigured`

The constructor overrides `baseUrl` and `apiKey`, then reuses the _original_
`requiresApiKey`. So `overrides.baseUrl = "https://api.openai.com/v1"` on a local
default makes the adapter `isConfigured: true` with no key and it calls OpenAI
anonymously. Fix: recompute via `resolveProviderCredentialState({ baseUrl, apiKey })`
after applying overrides. Overrides exist for tests and for the composition root, so
this also makes the test surface honest.

### A2.5 `ready/route.ts` uses the admin-resolved config

`describeLlmConfigForDiagnostics(getLlmConfig())` → `describeLlmConfigForDiagnostics(await getEffectiveLlmConfig())`.
Otherwise readiness reports `llm: not_configured` for a deployment whose admin stored a
local endpoint (and the release smoke then argues with `/spec`). Keep the `try/catch →
fail` shape; a DB outage must not turn readiness into a 500.

## A3. The local-host list — every host, and why

| Host                                                     | Local?                        | Reason                                                                                                                                                                                                        |
| -------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `localhost`                                              | yes                           | loopback                                                                                                                                                                                                      |
| `127.0.0.1`                                              | yes                           | loopback                                                                                                                                                                                                      |
| `127.0.0.0/8` (e.g. `127.0.0.2`)                         | **no**                        | not in today's list on either side; expanding the allowlist under a `fix` widens a keyless path. Add later only with a reason.                                                                                |
| `::1` / `[::1]`                                          | **yes** (fixed)               | loopback; bracket stripping is the bug                                                                                                                                                                        |
| `host.docker.internal`                                   | **yes** (now matched by both) | the documented Docker-Desktop route to the host; the adapter already allowed it and the issue calls this out as the mismatch operators hit                                                                    |
| `gateway.docker.internal`, `host.containers.internal`    | **no** (documented)           | same class, but not requested; a one-line addition once argued                                                                                                                                                |
| `0.0.0.0`                                                | **no**                        | bind address, not a target; also not on either current list                                                                                                                                                   |
| `localhost.` (trailing dot)                              | yes (normalised)              | same host to DNS; rejecting it would be a coin-flip                                                                                                                                                           |
| `LOCALHOST`, `HTTP://LOCALHOST`                          | yes                           | `URL` lowercases host and scheme                                                                                                                                                                              |
| `localhost.evil.example.com`, `notlocalhost.example.com` | **no**                        | suffix match is the bug, not the intent                                                                                                                                                                       |
| `localhost@evil.example.com`                             | **no**                        | userinfo must never be inspected                                                                                                                                                                              |
| `api.example.com/localhost/v1`                           | **no**                        | path must never be inspected                                                                                                                                                                                  |
| `http://[::ffff:127.0.0.1]/v1`                           | **no — decide explicitly**    | `URL` renders `[::ffff:7f00:1]`. It _is_ loopback, so failing closed means "ask for a key" locally. Recommended: **reject** and document, because accepting requires an IPv4-mapped decoder nobody needs yet. |
| `http://[::]/v1`                                         | no                            | unspecified address                                                                                                                                                                                           |
| `ftp://localhost/v1`, `file://`                          | **no**                        | `fetch` only speaks http(s); requiring a key is the safe answer for a scheme the adapter cannot call                                                                                                          |
| `""` (blank)                                             | n/a                           | `getLlmConfig` substitutes `https://api.openai.com/v1` → remote → key required                                                                                                                                |
| `localhost:11434/v1` (no scheme)                         | no                            | unparseable; also impossible to _store_ (`llm.baseUrl` schema is `z.string().trim().url()`), so only an env default can produce it, and that default fails coercion and falls back to the OpenAI URL          |

**Explicit non-rule:** `LLM_PROVIDER=ollama` (or any provider label) must never
authorise a keyless call. Only the parsed host does. A typo'd label on a remote URL
must still require the key. Pin this with a test.

## A4. Defaults (unchanged, but now written down)

| Input                                           | Default                                                               | Consequence                                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `LLM_BASE_URL` unset/blank                      | `https://api.openai.com/v1`                                           | remote → `requiresApiKey: true` → `isConfigured: false` without a key → policy `missing_provider_key` |
| `LLM_API_KEY` unset/blank                       | `null`                                                                | remote URL ⇒ module refuses; local URL ⇒ module runs                                                  |
| `llm.baseUrl` blank in admin                    | falls back to env, then registry fallback `https://api.openai.com/v1` | never "local by accident"                                                                             |
| `MODULE_GENERATED_DELIVERABLES` unset           | `false` (`safeDefaultOff`)                                            | policy `disabled`, which is checked **before** the key                                                |
| `MODULE_GENERATED_DELIVERABLES` stored by admin | stored wins over env (ADR-035)                                        | turning it on needs no redeploy                                                                       |
| `LLM_AUTH_SCHEME` unset                         | `bearer`                                                              | local endpoints usually set `none`; with no key nothing is sent either way                            |
| Local endpoint detection failure                | never throws                                                          | `URL` throw ⇒ `false` ⇒ key required (fail closed)                                                    |

Ordering matters and is preserved: **disabled** beats **missing_provider_key**. A
module that is off is not reported as misconfigured.

## A5. Edge cases to encode as tests

Unit — `tests/unit/local-provider.test.ts` (new, pure, no DB):

1. `isLocalProviderUrl` truth table over every row in §A3, including the two
   false-positive regressions (`localhost.evil.example.com`, `localhost@evil.example.com`)
   and the two bracket/canonicalisation cases (`[::1]`, `2130706433`).
2. `resolveProviderCredentialState` for the 4 canonical URLs × {key, no key} = 8 rows:
   local+no key ⇒ `isConfigured: true, requiresApiKey: false`; remote+no key ⇒
   `false, true`; either+key ⇒ `true`.
3. Trailing slash / whitespace / uppercase / trailing dot normalisation is idempotent.
4. Unparseable input, empty string, `ftp://`, `[::ffff:127.0.0.1]` ⇒ not local, no throw.
5. `LLM_PROVIDER=ollama` with a remote URL and no key ⇒ `isConfigured: false`.

Unit — `tests/unit/llm-config.test.ts` (extend the existing Ollama case into `it.each`
over localhost / 127.0.0.1 / host.docker.internal / `[::1]`), plus: 6. legacy `OPENAI_API_KEY` alone configures the adapter (already true) **and** the
policy agrees (integration, below). 7. `provider` inference is `ollama` for all four local hosts and `custom`/vendor for a
remote one. 8. `describeLlmConfigForDiagnostics` still never contains the key value.

Unit — `tests/unit/ready-llm-config.test.ts` (new, mocked settings + module): 9. admin-stored local base URL with no key ⇒ `checks.llm === "ok"`. 10. DB read throws ⇒ `checks.llm === "fail"`, response still 503-by-readiness, no 500.

Integration — `tests/integration/settings-configuration.test.ts` (existing
`module policy gate (ISS-182)` describe, real DB): 11. `it.each` the four URLs: policy `enabled` matches `getEffectiveLlmConfig().isConfigured`
for every one — this is the actual invariant "one source of truth", asserted as
equality between the two resolvers rather than as four hard-coded expectations. 12. `host.docker.internal` with no key ⇒ enabled; with a key ⇒ enabled. 13. remote URL with no key ⇒ `missing_provider_key`; with a key ⇒ `enabled` (no
behaviour change for a configured remote provider — issue acceptance). 14. stored `module.generatedDeliverables: false` + a key ⇒ `disabled`, never
`missing_provider_key`. 15. legacy `OPENAI_API_KEY` only, remote URL ⇒ `enabled`.

Adapter — `tests/unit/ai-deliverables-adapter-costs.test.ts`: 16. `new OpenAiStructuredGeneratorAdapter({ baseUrl: "https://api.openai.com/v1" })`
with no key ⇒ `isConfigured: false` ⇒ `generateStructured` returns the
deterministic fallback with a `fallbackReason`, **no `fetch`**.

Guard — `tests/unit/settings-registry.test.ts` (or a new static test): 17. `src/modules/settings/policy.ts` contains no `/localhost|127\.0\.0\.1|::1/` literal
and no `process.env.LLM_` read; `llm-config.ts` does not define its own host list.
A one-line static assertion is what stops the fifth copy appearing in six months.

## A6. Verification for #229

```bash
npx vitest run tests/unit/local-provider.test.ts tests/unit/llm-config.test.ts \
               tests/unit/ai-deliverables-adapter-costs.test.ts \
               tests/unit/settings-registry.test.ts
npx vitest run tests/integration/settings-configuration.test.ts   # needs Postgres (compose)
npm run typecheck
npm run lint
npm run audit:settings        # policy must not resurrect an unclassified env read
npm run verify
```

Evidence to capture in the closing comment: the unit run, the integration run, and a
before/after table for the four URLs (the issue's own acceptance table, filled in).

## A7. Risks

| Risk                                                                                            | Mitigation                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New import edge `settings/policy → settings/runtime → ai-deliverables`                          | No cycle today; assert with the static test in A5.17 and typecheck. Fallback: A2.3 alternate.                                                                 |
| Behaviour change for `host.docker.internal` deployers who _relied_ on the refusal               | It is the documented intent of the issue; call it out in the closing comment and in `LLM-PROVIDERS.md`.                                                       |
| Keyless calls now possible where they previously were not (`localhost.`, `[::1]`, `2130706433`) | Those hosts are loopback/near-loopback; the previous _inverse_ case (keyless at a public host) is also closed. Net: strictly fewer public-host keyless paths. |
| Expanding the loopback allowlist by accident (`127.0.0.0/8`, `0.0.0.0`)                         | §A3 is the contract; the truth table test fails if someone widens it.                                                                                         |
| `ready` now hits the settings layer (DB)                                                        | Already cached + the existing `try/catch`; add test A5.10 for the throw path.                                                                                 |
| A release audit that _wants_ to block local providers in production                             | Not added here; proposed as follow-up (§C4) so this stays a `fix`, not a policy change.                                                                       |

---

# Part B — GH-228: make `.env.production.example` tell the truth

## B1. Hard constraints on the template (these fail CI if broken)

- Exactly the manifest's 59 pushed keys, no more, no fewer, **no duplicates** —
  `tests/unit/push-env.test.ts` `contains exactly the manifest's pushed keys`.
- **Only** `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=false` may be non-blank —
  same test file, `keeps only the explicit safe override nonblank`.
- No new key may be invented for the sake of prose. Documented-but-not-pushed
  variables must stay as `# NAME …` comment declarations (that is exactly how
  `BETTER_AUTH_SECRET`, `ORDER_PROOF_SECRET`, `MAILPIT_URL` are handled today).
- `npm run audit:settings` treats a comment line matching
  `^#\s+([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)(=|:|\s+\S|,|$)` as a _declaration_. So:
  **never start a comment line with a single uppercase token containing an
  underscore** unless that name is a real registry/manifest variable — otherwise it
  enters `declaredInTemplates` and can trip `settings-no-dead-vars`.
- No secret, no real hostname, no placeholder that `push-env` would reject
  (`story isPlaceholderValue`: `example.com`, `your…`, `<…>`).
- `S3_REGION` / `S3_FORCE_PATH_STYLE` **may move** inside the file — the manifest
  keys do not change, so `contains exactly the manifest's pushed keys` still passes.

## B2. Item-by-item plan (the 8 findings + the S3 move)

Each entry: what the template must say, **why it is true**, and the default/edge case
that the current wording hides.

### B2.1 Blank LLM block (finding 1)

Replace _"Optional LLM deliverables. Empty keeps the deterministic fallback."_ with
four facts:

1. A remote provider needs `LLM_API_KEY`; without one, generation is **refused**
   (`missing_provider_key`), not degraded.
2. The keyless exception is a base URL whose **parsed host** is one of
   `localhost`, `127.0.0.1`, `::1`, `host.docker.internal` (final list after #229).
3. The deterministic fallback covers provider **failures** (429/5xx/timeout/invalid
   JSON/schema), never missing configuration.
4. `MODULE_GENERATED_DELIVERABLES` is only the env **default**; a stored admin value
   wins (ADR-035).

Edge cases the wording must survive: `[::1]` (post-#229 local), `localhost.evil.example.com`
(**not** local — do not imply substring matching), a provider label alone does not
remove the key requirement, and `LLM_BASE_URL` blank means the OpenAI default (remote).

**Do not tell operators to promote a local base URL with `env:push`.** Verified: the
promotion script's own guard (`scripts/deploy/push-env.ts:116` `LOCAL_PATTERN`, applied
to every value at line 145) rejects `http://localhost:11434/v1`, `http://127.0.0.1:…`,
`http://[::1]:…` and `http://0.0.0.0:…` with _"points at localhost"_, and `planPush`
then drops the key instead of writing it. Meanwhile `http://host.docker.internal:…`
**passes** that guard and is then refused by the policy — the exact inverse of what an
operator needs. So the honest sentence is: _a keyless local provider is a
development/local-compose arrangement (or a dashboard-set value); the promotion path
deliberately refuses localhost values._ Whether that guard should exempt
`LLM_BASE_URL` is a behaviour decision — see §C8, do not change it inside #228.

### B2.2 Maintenance (finding 2)

Current: bare `MAINTENANCE_MODE=`. Must state:

- Only the literal lowercase `true` enables it (`isMaintenanceMode()` is `=== "true"`);
  `True`, `1`, `TRUE` do **not**. `check-env-contract` warns on a non-`true/false` value.
- Paused: storefront pages (503 HTML, `Retry-After: 3600`, `noindex`) and `/api/v1/*`
  (503 JSON `maintenance_mode`).
- **Also paused, and currently undocumented:** `/api/webhooks/stripe` and
  `/api/webhooks/conekta` — payment webhooks receive `503` during the window and rely
  on the provider's retries. Say it plainly; it is the highest-consequence omission.
- Paused separately: `/api/jobs/process` → 503 `jobs_paused`.
- Reachable: admin, login, owner-setup, `/status`, `/api/health`, `/api/ready`,
  `/api/csp-report`, `/spec*`, `/_next/*`, `_vercel/*`, and **any path whose last
  segment looks like a file extension** (`isMaintenanceBypassedPath` tests
  `/\.[a-z0-9]+$/i`), which includes `/api/v1/anything.json`.
- Admin actions that go through `/api/v1` (product image upload) fail while it is on.
- `MAINTENANCE_MODE` is an Edge read with no DB — deliberately, so it works when the
  database is the thing that is down.
- On Vercel it needs a redeploy; and a blank value is skipped by `push-env`, so it
  cannot clear an existing `true` (see B2.7).

### B2.3 Blank CORS (finding 3)

Replace _"Blank = same-origin only"_ with the real rule:

- `CORS_ALLOWED_ORIGINS` blank ⇒ **no `Origin` check at all**. Same-site sibling
  origins can still send state-changing requests; only the browser's own origin
  policy stands in the way.
- Non-blank ⇒ exact, comma-separated origin match (scheme + host + port, no trailing
  slash, case-sensitive) against `Origin`; a mismatch on `/api/v1/*` or `/spec*`
  returns **403 `cors_origin_denied`**, including `OPTIONS`.
- Same-origin `POST`s send `Origin`, so the deployment's own origin must be in the
  list; `Vary: Origin` and `Access-Control-Allow-Credentials: true` are always set
  with an allowlisted origin, never `*`.
- Edge cases to name: `null` origin (sandboxed iframe, `file://`) is denied when the
  list is set; a trailing slash never matches; every Vercel preview origin must be
  listed separately if previews are used.
- Production default to recommend: **set it** to the deployment origin.

### B2.4 Spec auth (finding 4)

Replace _"Requires an admin Bearer token"_ with:

- `SPEC_PUBLIC_ENABLED` blank or any value other than the literal lowercase `false` ⇒
  public. Only `false` (exactly) turns auth on.
- When `false`, `/spec` and `/spec/agent` accept a session cookie **or** a Bearer
  token, and require **staff** (`admin` or `owner`). `collaborator` and `customer`
  get 403; unauthenticated get 401.
- `/spec*` stays reachable during maintenance mode (so an authenticated client can
  still discover the outage contract).

### B2.5 LLM cost controls / defaults (finding 5)

Replace _"Blank = uncapped daily budget, 8000 tokens/order, 2000 completion tokens,
80% alert"_ with a precedence statement plus the actual defaults:

| Variable                                  | Env default (blank) | Notes                                                                                                                       |
| ----------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `LLM_DAILY_TOKEN_BUDGET`                  | uncapped (`0`)      | a stored admin `0` stays uncapped even if env sets a cap; the release audit warns when the module is on and this is blank   |
| `LLM_MAX_TOKENS_PER_ORDER`                | `8000`              | `0` or junk ⇒ the `8000` default, **stored or env**                                                                         |
| `LLM_MAX_COMPLETION_TOKENS`               | `2000`              | same `0`-falls-back rule; sent as `max_tokens` on every call                                                                |
| `LLM_COST_ALERT_PCT`                      | `80`                | `0`, negative or `> 100` ⇒ back to `80`                                                                                     |
| `LLM_TIMEOUT_MS` / `LLM_TEMPERATURE`      | `30000` / `0.3`     | temperature clamped to 0–2                                                                                                  |
| `LLM_RESPONSE_FORMAT` / `LLM_AUTH_SCHEME` | `auto` / `bearer`   | unknown value ⇒ that default                                                                                                |
| `LLM_ALERT_EMAIL`                         | empty               | **not read by any runtime code today** (see §C2) — the alert is an `admin_audit_log` row + `console.warn`, no email is sent |

Precedence must be stated once, loudly: **stored admin value ▸ env var ▸ built-in
default**. The env is a _seed_, not an override.

### B2.6 Monitoring / analytics (finding 6)

`sentry_DSN`/`ANALYTICS_ID`: "promoted and audited, **not read by the app**. Setting
one only satisfies the release audit. Blank is fine; the audit merely warns."
Contrast with `LOG_LEVEL`, which _is_ read by the logger. Keep the two adjacent so the
difference is visible.

### B2.7 Ending maintenance / clearing a value (finding 7)

State the `push-env` contract in the template itself:

- Empty values are **skipped**, so pushing a blank `MAINTENANCE_MODE` does not clear a
  remote `true`.
- To end maintenance: set `MAINTENANCE_MODE=false` **in `.env.production` itself**, then
  `npm run env:push:vercel -- --file .env.production --apply --force --only
MAINTENANCE_MODE`, or `vercel env rm MAINTENANCE_MODE production --yes`; then
  **redeploy**. A shell prefix (`MAINTENANCE_MODE=false npm run …`) does not work: the
  script pushes the value parsed from the file and never reads `process.env` for it.
- `--only` is not optional here. `--force` without it rewrites **every** nonempty value
  in the file, so one stale key re-pushed over a good one is enough to break a
  deployment. The parser also accepts `export MAINTENANCE_MODE=…`, which a naive
  `sed 's/^MAINTENANCE_MODE=/'` silently misses.
- The script never deletes remote keys; `--force` is required to overwrite.
- Also mention `promotionSafetyProblems`: `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION` must be
  an explicit `false`/`true`, blank aborts the run before any remote read.

### B2.8 Owner setup (finding 8)

Two paths, both with the trap named:

- **Web:** `OWNER_SETUP_TOKEN` (32+ random bytes), optional `OWNER_SETUP_EMAIL`,
  push with `--include-temp` (add `--force` if a token already exists), **redeploy so
  the running deployment reads the values**, sign up/login, visit `/<locale>/owner-setup`,
  claim. Afterwards remove **both** variables (the push script will not clear them by
  pushing blanks) and redeploy; once an owner exists the page 404s and the action
  refuses.
- **CLI:** `scripts/promote-owner.ts` resolves `DATABASE_URL_UNPOOLED` →
  `DIRECT_DATABASE_URL` → `POSTGRES_URL_NON_POOLING` → `DATABASE_URL` → local compose
  URL, **from the process environment only** — it does not load `.env.production`.
  Export it explicitly; never `source` the dotenv file (an unquoted URL containing `&`
  is mangled by the shell). Pass `--confirm`; `--demote` to reverse.

### B2.9 `S3_REGION` / `S3_FORCE_PATH_STYLE` move

Move both out of "Vercel-only runtime extras" into the object-storage block and say:

- `S3_REGION` must match the bucket's real region; blank ⇒ `us-east-1`, which is
  usually wrong for non-AWS providers.
- `S3_FORCE_PATH_STYLE` blank behaves as **`true`** (`!== "false"`); only the literal
  lowercase `false` selects virtual-hosted style (AWS S3). Path style is the MinIO /
  single-endpoint default.
- Neither is Vercel-specific.

### B2.10 Template housekeeping found while reviewing (cheap, same PR)

- `EMAIL_PROVIDER` is declared **twice**: assigned at line 38 (and pushed, `both`,
  required) and commented again at line 132 under "Never pushed by this script".
  `parseEnvFile` ignores comments so nothing breaks, but the second mention says the
  opposite of the first. Delete the comment at the bottom, or reword it to
  `# EMAIL_PROVIDER is assigned above; …`.
- The LLM block is split across three places (`LLM_API_KEY/MODEL/BASE_URL` at 68–70,
  the tuning keys at 82–87, the cost controls at 88–92) and `MODULE_GENERATED_DELIVERABLES`
  sits at 81 among the runtime extras. One block, in the order the resolvers read them,
  is what makes the precedence comment land. Key order inside a section does not
  affect the manifest test, so merging them is free. Move
  `MODULE_GENERATED_DELIVERABLES` next to `LLM_*` so "the switch" and "the credential"
  are read together — the `missing_provider_key` rule is about their combination.
- `SPEC_PUBLIC_ENABLED` / `CORS_ALLOWED_ORIGINS` / `HEADLESS_STOREFRONT_ONLY` stay
  where they are (they are deploy-shape, not LLM), but their comments should point at
  `docs/guides/HEADLESS-API.md` rather than restating a table.

## B3. Other places that must change in the same commit (ADR-030)

| File                                                                   | Change                                                                                                                                                                    | Why it is mandatory                                        |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `.env.production.example`                                              | the §B2 rewrites                                                                                                                                                          | the issue                                                  |
| `docs/guides/LLM-PROVIDERS.md`                                         | local-host list after #229, "no key" exception, precedence of admin over env, the `0`-falls-back table                                                                    | LLM subsystem row of the Doc-Touch Matrix                  |
| `docs/domains/ai-deliverables.md`                                      | one line: local detection is `local-endpoint.ts`, and the module gate reads `isConfigured`                                                                                | same row                                                   |
| `docs/operations/SETTINGS-MATRIX.md`                                   | `llm.baseUrl` row + a new §6 entry for `LLM_ALERT_EMAIL` (unread) and the corrected `LLM_API_KEY` note ("unset keeps the deterministic fallback" is wrong — it _refuses_) | settings doc of record                                     |
| `docs/guides/HEADLESS-API.md`                                          | §"`SPEC_PUBLIC_ENABLED`" row: staff, not admin; cookie accepted; CORS blank = no check; exact-origin rules                                                                | ADR-031 surface                                            |
| `docs/operations/DEPLOYMENT.md`                                        | `env:push` blank-skip + `--force` + redeploy for maintenance and owner setup                                                                                              | operator path                                              |
| `README.md`                                                            | only if the env section restates the LLM fallback line (check; likely one sentence)                                                                                       | Env/config row of the matrix                               |
| `docs/operations/OPERATIONS.md` / `docs/guides/DATABASE-MIGRATIONS.md` | maintenance table: add webhooks and the extension-path bypass                                                                                                             | already carries the maintenance table; must not contradict |

Explicitly **not** touched: `scripts/doctor.sh` (local stack, unaffected by production
comment wording), `scripts/deploy/env-manifest.ts` (no keys move), `.env.example`
(unless a sentence there is _also_ false — see §C3).

## B4a. Format scope: `.env.production.example` has no Prettier parser

`npx prettier --check .env.production.example` fails with _"No parser could be
inferred"_ — no dotenv parser is configured. So the template cannot be format-checked,
and the two contracts that do cover it are the ones that matter:
`tests/unit/push-env.test.ts` (exactly the manifest's keys, no duplicates, one
non-blank) and `tests/unit/env-template-docs.test.ts` (the factual claims). Run both
rather than implying Prettier checked it.

## B4. Better than comments: two cheap guards

Comments rot. Two small tests keep the highest-consequence claims honest without
turning the template into a spec:

1. **`tests/unit/env-template-docs.test.ts`** — read `.env.production.example` and
   assert stable tokens exist:
   - `host.docker.internal` (post-#229 local list) and the phrase _not_ implying
     substring matching;
   - `MAINTENANCE_MODE=false` **and** `--force` within N lines of `MAINTENANCE_MODE=`;
   - `SENTRY_DSN` documented as not read;
   - `S3_REGION` appears **after** `S3_ENDPOINT` and before the next `# ===` section
     header (proves the move happened);
   - every `LLM_*` key in the manifest appears in the file (already covered by
     `push-env.test.ts`; do not duplicate).
     Keep it to ~6 assertions and phrase them as "the fact is present", never as an
     exact sentence.
2. **Extend `tests/unit/push-env.test.ts`** with one case: a blank `MAINTENANCE_MODE`
   plans an `empty` action and therefore clears nothing — i.e. the behaviour the
   comment promises is the behaviour the planner has. That is the only claim in the
   new comments that is testable without a deployment.

## B5. Verification for #228

```bash
npx vitest run tests/unit/push-env.test.ts tests/unit/settings-audit.test.ts \
               tests/unit/env-template-docs.test.ts
npm run audit:settings               # declarations + no dead vars + no ambient admin reads
npm run env:check -- --file .env.production --target vercel      # dry-run, real file
npm run env:push:vercel -- --file .env.production               # dry-run, prints the plan
git diff --stat .env.production.example                        # additions only, 0 deletions of keys
```

Manual evidence for the closing comment:

- `grep -c '^[A-Z][A-Z0-9_]*=' .env.production.example` ⇒ **59**, unique **59**,
  duplicates **0**.
- Non-blank assignments ⇒ only `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=false`.
- A one-screen diff read showing every changed line is a comment or the _move_ of
  `S3_REGION` / `S3_FORCE_PATH_STYLE`.
- Each documented claim linked to its code path (the issue's own "Evidence" column) —
  do not restate code that may change; cite the file and symbol.

## B6. Risks

| Risk                                                                    | Mitigation                                                                                                                                            |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| A comment accidentally adds a key ⇒ `push-env.test.ts` fails            | Keep prose lines starting with lowercase or a `#` + sentence; run the test first.                                                                     |
| A comment line looks like `# SOME_NAME` ⇒ `settings-no-dead-vars` fails | Full sentence after `#`, or backticks/quotes; run `npm run audit:settings`.                                                                           |
| Documentation drifts back to the old "deterministic fallback" story     | §B4 guard test.                                                                                                                                       |
| #228 lands before #229 and documents the buggy behaviour permanently    | §B2.1 wording is chosen to be true **either way** only where possible; the local-host list is the one place it must match #229 — sequence it.         |
| Too much prose makes the template unreadable                            | One block per section, ≤ 8 comment lines each; long-form lives in `LLM-PROVIDERS.md` / `HEADLESS-API.md`, the template links the fact, not the essay. |

---

# Part C — Findings that belong in neither PR (file, don't smuggle)

These surfaced while verifying #228's evidence column. Each is a real defect the
documentation would otherwise have to lie about, and none is in either issue's scope.

| #      | Finding                                                                                                                                                                                                                                                                                                                                   | Evidence                                                             | Proposal                                                                                                                                                                                                                                                                      |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1     | **Adapter override bug** — `isConfigured` is computed from the _pre-override_ `requiresApiKey`                                                                                                                                                                                                                                            | `adapters/openai.ts:44,54`                                           | **In scope for #229** (A2.4): it is the same duplicated decision. Do not split.                                                                                                                                                                                               |
| C2     | **`LLM_ALERT_EMAIL` is dead** — registry + copy + manifest only; `recordDailyCostAlertOnce` writes an audit row and a `console.warn`, no email                                                                                                                                                                                            | `service.ts:412-455`; bridge in `settings/runtime.ts:27-38` omits it | new `docs(settings)` bug: either wire the alert to the email transport or mark it `KNOWN_UNREAD` and change the label/help copy to "recorded only". Cheapest honest fix: change the copy now, file the wiring issue.                                                          |
| C3     | **`.env.example` repeats the same wrong story** — "Optional monitoring" and a localhost-Ollama line without the parsed-host rule                                                                                                                                                                                                          | `.env.example:147-173, 208-220`                                      | fold the corrected sentences into #228 (one extra file, same review) rather than a third ticket.                                                                                                                                                                              |
| ~~C4~~ | **Resolved in #229 as option B** — a release-audit warning (`llm-local-provider`, severity `warn`) now fires when `LLM_BASE_URL` is local, and `llm-config` distinguishes "local provider, no key needed" (pass) from "no key" (warn, _refused_, not "falls back")                                                                        | `scripts/check-env-contract.ts`                                      | Done. Blocking was rejected: it breaks the self-hosted Docker deployment #229 exists to support, and the runner cannot read the admin module switch (it lives in the database), so a _block_ could only test "is a local URL promoted", not "is a keyless module on sale".    |
| C5     | **Ready vs. policy disagreement** for an admin-stored base URL                                                                                                                                                                                                                                                                            | `ready/route.ts:44`                                                  | **In scope for #229** (A2.5).                                                                                                                                                                                                                                                 |
| C6     | **Four independent local-host regexes** beyond the LLM path: `scripts/deploy/push-env.ts:116`, `scripts/check-env-contract.ts:33`, `scripts/check-security-smoke.ts:20`, `scripts/reconcile-contact-delivery-args.ts:63`                                                                                                                  | grep                                                                 | **Out of scope, deliberately.** Those are _production safety_ checks (they must fail closed and cover database/URL values), not provider policy. Record the reasoning so a future cleanup does not unify them by accident.                                                    |
| C7     | **Maintenance blocks payment webhooks**                                                                                                                                                                                                                                                                                                   | `middleware.ts:153-166` + `isMaintenanceBypassedPath`                | doc it in #228 (§B2.2), then decide separately whether webhooks should join the bypass list (that is a behaviour change needing its own argument: an unauthenticated route that writes).                                                                                      |
| C8     | **The promotion guard refuses localhost LLM URLs, and the LLM path is the one place that _wants_ them** — `LOCAL_PATTERN` blocks `localhost`/`127.0.0.1`/`[::1]`/`0.0.0.0` for _every_ value, so a staging deployment with a keyless Ollama box cannot be promoted, while `host.docker.internal` (which the policy refuses) sails through | `push-env.ts:116,145`; `policy.ts:38`                                | follow-up `chore`: exempt `LLM_BASE_URL` (and only it) from the dev-value check, or decide local providers are never promotable and say so in both templates. #229 makes the _runtime_ rule consistent; this makes the _promotion_ rule consistent with it. Filed, not fixed. |

---

# Part D — Sequencing and acceptance

## D1. Order of work

1. **GH-229, PR 1** — helper + 5 call sites + unit tests (A5.1–8, 16, 17).
2. **GH-229, PR 1 (same PR)** — integration parity test (A5.11–15); needs the compose
   Postgres. If the integration suite cannot run in the working environment, mark the
   issue **Implemented (unverified)** and say which gate is missing — never "Verified".
3. **GH-228, PR 2** — template rewrite + the four doc files + `.env.example` + guard
   tests, all citing the _post-#229_ code.
4. **GH-228, PR 2 (same PR)** — file the C2/C4 follow-up issues with the evidence
   above and link them from the #228 closing comment.

## D2. Acceptance mapping

**#229** — _one source of truth_ → A2.1–A2.5 + A5.17; _four URLs consistent_ → A5.11
(`policy.enabled === config.isConfigured` for each); _remote providers still require a
key_ → A5.9/A5.13; _no behaviour change for a configured remote provider_ → A5.13 +
A5.16 (adapter unchanged when a key exists).

**#228** — _`npm run audit:settings`_ and _no secrets/real values_ → §B5; _comments
match the cited code paths_ → each §B2 entry names the file and symbol it cites, and
the closing comment links them; _S3 keys moved and documented_ → §B2.9 + the
`S3_REGION`-after-`S3_ENDPOINT` assertion.

### D2.1 Implementation record — #229 (2026-12-11)

**Decision taken:** option **B** for the release-audit warning (see §C4 row).

Shipped on `arena/ea624dea-com`:

| Change                                                                                                                    | File                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| New pure helper: `LOCAL_PROVIDER_HOSTS`, `normalizeProviderHost`, `isLocalProviderUrl`, `resolveProviderCredentialState`  | `src/modules/ai-deliverables/local-endpoint.ts`                                                                                        |
| Deleted the duplicate hostname list; credential state from the helper                                                     | `src/modules/ai-deliverables/llm-config.ts`                                                                                            |
| Policy asks `getEffectiveLlmConfig().isConfigured` instead of a regex over the raw URL                                    | `src/modules/settings/policy.ts`                                                                                                       |
| Adapter recomputes `isConfigured`/`requiresApiKey` **after** applying overrides                                           | `src/modules/ai-deliverables/adapters/openai.ts`                                                                                       |
| Readiness reports the ambient env (deliberately **not** the admin config — see §R6)                                       | `src/app/api/ready/route.ts` (unchanged from `main`)                                                                                   |
| `llm-config` message corrected; new `llm-local-provider` warning                                                          | `scripts/check-env-contract.ts`                                                                                                        |
| Truth table (47 assertions), adapter override guard, readiness guard, "one module only" static guard, audit message tests | `tests/unit/{local-provider,llm-config,ai-deliverables-adapter-costs,ready-llm-config,settings-registry,release-audit-checks}.test.ts` |
| `policy.enabled === config.isConfigured` parity, legacy alias, disabled-before-key ordering                               | `tests/integration/settings-configuration.test.ts`                                                                                     |
| Local-host rule, precedence, and the no-key exception                                                                     | `docs/guides/LLM-PROVIDERS.md`, `docs/domains/ai-deliverables.md`, `docs/operations/SETTINGS-MATRIX.md`                                |

Two guards were confirmed to **fail against the pre-fix code** and pass after it
(the adapter override test and the readiness test), so they are real assertions
rather than descriptions.

### R6 — Review outcomes that _removed_ code (2026-12-11)

The CodeRabbit passes kept proposing refinements to the credential rule. Two of them
were adopted, then reverted after a line-by-line review of the plan against the
implementation, because each one changed behaviour the issue explicitly protects
("No behavior change for a configured remote provider"):

| Attempted                                                                                                                                                            | Why it went                                                                                                                                                                                                                                               | What the code says now                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isConfigured` accounts for `LLM_AUTH_SCHEME=none` (a key that is never sent is not a credential) and for an `Authorization` passed through `LLM_EXTRA_HEADERS_JSON` | Five review cycles produced five edge cases (local + inherited key, alternate auth, blank header, malformed JSON, audit cannot read admin settings). `main`'s rule is `Boolean(apiKey) \|\| isLocal`; it works for the configurations operators run today | `resolveProviderCredentialState({ baseUrl, apiKey })` and nothing else. `authScheme` is carried on `LlmConfig` but does not affect `isConfigured` |
| Provider label follows the alias that supplied the URL (`OPENAI_BASE_URL` ⇒ "openai")                                                                                | It relabelled configured remote providers (a self-hosted host behind `OPENAI_BASE_URL` became "openai"), which the issue forbids, and the local check already ran first so the hint was nearly dead code                                                  | `inferProvider(baseUrl)` — URL only                                                                                                               |
| `/api/ready` resolves the admin config, bounded by a 2s deadline                                                                                                     | ADR-044: the probe's ~3s budget assumes no application dependencies; a `Promise.race` bounds the response, not the query, which keeps the single per-instance connection busy                                                                             | Synchronous env read, as on `main`. The divergence is documented in `docs/domains/ai-deliverables.md`                                             |

Kept from review, after checking they close a change this PR actually creates:

- `redirect: "error"` on the provider `fetch` (one line + one test): the exemption is
  decided from the configured URL, and a followed redirect re-sends the prompt elsewhere.
  It matters more now that `[::1]` and `host.docker.internal` are admitted.
- `envValueSource` (name + value), so the release audit reports `missing_provider_key`
  only when the legacy `OPENAI_API_KEY` alias is unset too.
- The legacy-alias guard in `buildLlmEnv`: a built-in fallback must not overwrite an
  `OPENAI_*` value. Latent on `main` because only the policy read the effective config;
  threading `resolvedConfig` into the adapter (see R7) made it reach generation.

### R7 — One divergence the PR does fix

`service.ts` asked `getEffectiveLlmConfig()` whether generation may run and then built
the adapter with `new OpenAiStructuredGeneratorAdapter({ maxCompletionTokens })`, which
reads `process.env`. A provider configured **only** in admin was therefore "enabled" and
then refused. `main` has the same bug; the service now passes `resolvedConfig` through.
This is the one place where the PR deliberately goes beyond the issue's literal text, and
it is pinned by a test that asserts an admin-resolved local provider reaches the endpoint
instead of templating.

**Self-review findings and corrections (same day, before hand-off):**

| #   | Finding                                                                                                                                                                                                                                          | Fix                                                                                                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | `prettier --write` on seven files reflowed code I had not touched (argument lists in `llm-config.ts`, `getLlmConfig` lines, a whole markdown table), producing ~50 lines of diff noise in a `fix` PR                                             | Files reverted with `git checkout HEAD -- …` and the semantic edits re-applied by hand. Diff went from 393+/54- to 362+/36-, and the three remaining prettier deviations in `llm-config.ts` are **pre-existing at HEAD** (45 at HEAD, 7 now, none added). |
| R2  | `llm-config` reported `pass` for a keyless local provider while the new `llm-local-provider` check warned on the same input — an operator would have read "clean" and "suspicious" about one deployment                                          | Both are now `warn`, with the reason stated: this audit runs on production values, and a credential-free provider in production is a fact to read, not a clean pass.                                                                                      |
| R3  | The new integration tests wrote `OPENAI_API_KEY` without adding it to `TOUCHED_ENV`, so the alias leaked into every later suite in a one-process, `isolate: false` run                                                                           | Added to `TOUCHED_ENV` and restored by the existing `afterEach`.                                                                                                                                                                                          |
| R4  | Two new unit tests mutated `process.env` and restored only part of it — `ready-llm-config.test.ts` **deleted** `DATABASE_URL` instead of restoring it                                                                                            | Both now snapshot and restore every variable they touch, in a `finally` / `afterEach`.                                                                                                                                                                    |
| R5  | `npm run format:check` is **not** a gate — it appears only in `package.json`, not in `verify.sh`, `lint.sh`, or any workflow — so the repo's formatting is advisory, and my earlier "prettier clean" claim was about my own files, not a CI gate | Noted. The claim is scoped correctly below; the 7 pre-existing deviations in `llm-config.ts` are left alone rather than opportunistically "fixed".                                                                                                        |

**Evidence collected (2026-12-11, this checkout):**

- `npx vitest run tests/unit` → **142 files, 1715 tests passed**.
- `npx tsc --noEmit` → clean. `npm run lint` → clean.
- `npm run audit:settings` → all blocks pass; the `settings-classified` warn list is
  the pre-existing one (10 names), unchanged by this work.
- `npx prettier --check` on every touched file → clean.

**Correction — the first version of this record was wrong.** It claimed the
integration suite could not run here ("no Docker, nothing on 5433"). That was an
AGENTS.md violation: `docs/guides/SANDBOX-TOOLCHAINS.md` documents npm fallbacks for
exactly this sandbox, and I had not read it before declaring the gate blocked.

Executed with the documented recipes:

```bash
# §2 real PostgreSQL 16.16 (CI major) from npm
npm i @embedded-postgres/linux-x64@16.16.0-beta.19   # in /tmp/pgtest
initdb -D /tmp/pgdata -U commerce --auth=trust ; pg_ctl … -o "-p 5433 -k /tmp" start
# §3 migrations + seeds (order matters; seed-legal.ts is required)
npx tsx -e 'import { runMigrations } from "./src/infrastructure/db/migrate"; runMigrations();'
npx tsx --conditions=react-server -e 'import { runSeeds } …'; npx tsx scripts/seed.ts
npx tsx src/infrastructure/db/seed-legal.ts
# §5 stubs for Mailpit HTTP and S3-compatible storage
node scripts/sandbox/mailpit-stub.cjs
bash scripts/sandbox/start-s3rver-stub.sh
```

**Result: `npx vitest run tests/integration` -> 70 files, 477 tests, all passing**,
including the six-URL parity test, the legacy-alias test and the disabled-before-key
ordering test that this document previously listed as unverified.

Classified honestly: the first attempt (database only) produced **33 failures in 12
files**, every one of them a missing service — `ECONNREFUSED ::1:9002` (no S3),
Mailpit HTTP unreachable, and unseeded users (`admin@example.com is missing`). None was
a defect in this change, and none is a stub-vs-real parity claim: s3rver is not MinIO
and the Mailpit stub does not speak SMTP, so CI remains the authority for those two
integrations. The database, however, is a real PostgreSQL 16.16 — Gate 4's Postgres
coverage is established, not simulated.

## D3. What this plan deliberately does not do

- No new local-host class (`127.0.0.0/8`, `host.containers.internal`,
  IPv4-mapped IPv6) — each is a widening of a keyless path and needs its own argument.
- No change to what "configured" means for the _customer_ (fallback labelling is
  ISS-157 behaviour and stays).
- No unifications of the four script-side localhost regexes (C6).
- No webhook bypass for maintenance (C7) — documentation only.
- No new environment variable, no migration, no dependency, no ADR.
