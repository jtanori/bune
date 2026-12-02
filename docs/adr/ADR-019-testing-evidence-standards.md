# ADR-019: Testing and Evidence Standards
- **Status:** Accepted
- **Context:** Distinguish unit tests from real integration checks. Mocks are forbidden for infrastructure claims.
- **Decision:** Unit tests for pure business logic; Integration tests against real PostgreSQL/Mailpit/MinIO; Playwright for E2E.
- **Consequences:** Evidence reports written to `reports/` with command logs and timestamps.
