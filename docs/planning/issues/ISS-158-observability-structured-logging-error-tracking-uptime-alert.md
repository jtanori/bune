# ISS-158: Observability: structured logging, error tracking, uptime alerts

- **Issue**: ISS-158
- **Status**: Partially implemented (2026-12-09) — Phase A structured logger/redaction and Phase B request-id propagation are implemented; `/api/ready` reports component detail. Phase C Sentry capture and Phase D external uptime/paging remain provider-dependent; the issue stays open for those.
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P1 — `operations`, `observability`
- **Subsystem**: new `src/infrastructure/logging/`, `middleware.ts`, `src/app/global-error.tsx`, `src/app/api/{health,ready}/route.ts`, `src/modules/{jobs,payments}`, `.env.example`, `docs/adr/ADR-022-observability.md`
- **GitHub**: #79 — https://github.com/jtanori/com/issues/79
- **Depends on**: none (prerequisite for ISS-157 alerting and ISS-164 incident response)
- **Blocks**: ISS-157 alerting, ISS-163 data-subject request SLAs, ISS-164
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-O01…O03**: ADR-022 decided JSON structured logging with `x-request-id` correlation; it was never built.

- `grep x-request-id|requestId|correlation src/` → 0 hits; no logger module; 19 raw `console.*` calls.
- `SENTRY_DSN` is documented in `.env.example` but no SDK is installed and nothing consumes it.
- `/api/health` and `/api/ready` are well designed (liveness vs DB connectivity, 200/503) but nothing polls them, and there is no status page.

A customer report today cannot be tied to a request, a deployment, or a log line.

## Scope

### Phase A — structured logger
- `src/infrastructure/logging/logger.ts`: `createLogger(scope)` emitting one JSON line (`level`, `time`, `scope`, `msg`, `requestId`, `userId` when permitted, `durationMs`, `err.name/message/stack`).
- Redaction reused from `scripts/check-security-smoke.ts` patterns (secret-ish keys, `email` hashed or omitted in prod).
- Replace all 19 `console.*` call sites; keep `console` only in `global-error.tsx` fallback.

### Phase B — correlation
- `middleware.ts`: read `x-request-id` or generate `crypto.randomUUID()`, set it on the response and into `AsyncLocalStorage`.
- Propagate through server actions, route handlers, and the job worker (`jobs/service.ts` logs the job id + request id that enqueued it).

### Phase C — error tracking
- Add `@sentry/nextjs` (or the chosen vendor), `SENTRY_DSN`/`SENTRY_ENV` wired into `instrumentation.ts`.
- Capture: `global-error.tsx` digest, unhandled server action errors, job failures after `maxAttempts`, payment webhook verification failures.
- PII scrubbing (`beforeSend`) mirrors the logger's redaction list.

### Phase D — uptime + alerts
- External pinger on `/api/ready` every minute, alert after 2 consecutive failures to email (Vercel + provider alerts stay as-is).
- `/api/ready` gains component detail: `{db, storage, mail, llm}` with per-component `ok|fail|not_configured` (storage/mail/llm non-blocking).
- Public status page (static page + external provider) once alerts are stable.

### Phase E — documentation
- ADR-022 status → accepted/implemented; update `docs/operations/OPERATIONS.md` with "where to look when X breaks".

## Acceptance criteria

- [ ] Every server-side log line is JSON with `requestId`; zero `console.*` outside the global error fallback.
- [ ] A request id from a browser response header can be found in the logs and in the error tracker.
- [ ] Error tracker receives job failures, webhook verification failures, and render errors.
- [ ] `/api/ready` reports component detail and is polled externally with alerting.
- [ ] Redaction test proves secrets/PII never reach logs (extend `check-security-smoke.ts`).
- [ ] ADR-022 + OPERATIONS.md updated.

## Verification level

Unit (logger/redaction) + Integration + manual drill

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-158 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-158 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
