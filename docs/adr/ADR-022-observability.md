# ADR-022: Observability and Structured Logging
- **Status:** Accepted — Phase A/B implemented 2026-12-09 (structured logger, redaction, request IDs, readiness detail); Sentry error tracking and external uptime alerting remain provider-dependent.
- **Context:** Production errors, payment events, and background jobs require structured tracking without logging secrets.
- **Decision:** JSON structured logging with request correlation IDs (`x-request-id`), health (`/api/health`) and readiness (`/api/ready`) routes.
- **Implementation:** `src/infrastructure/logging/logger.ts` writes one JSON line per event with `level`, `time`, `scope`, `msg`, request/user context, and redacted fields. Middleware and API handlers propagate `x-request-id`; `/api/ready` reports DB plus optional storage/mail/LLM component state. Sentry (`SENTRY_DSN`) and external uptime paging are still pending.
- **Consequences:** Secrets (passwords, tokens, card info) and email values are scrubbed; log output is machine-parsable.
