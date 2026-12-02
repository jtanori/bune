# ADR-022: Observability and Structured Logging
- **Status:** Accepted
- **Context:** Production errors, payment events, and background jobs require structured tracking without logging secrets.
- **Decision:** JSON structured logging with request correlation IDs (`x-request-id`), health (`/api/health`) and readiness (`/api/ready`) routes.
- **Consequences:** Secrets (passwords, tokens, card info) are scrubbed; log output is machine-parsable.
