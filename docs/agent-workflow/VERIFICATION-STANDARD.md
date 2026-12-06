# Verification Standard

## 1. The Six Verification Levels

Passing one level does not imply passing the others.

| Level | What it proves | Allowed tools |
|---|---|---|
| Static | Code structure, types, lint, formatting, config | tsc, next lint, prettier |
| Unit | Isolated business logic in memory | vitest (unit) |
| Integration | Components interact with real infrastructure | vitest against real DB, Mailpit, MinIO |
| E2E | User journeys through full application stack | Playwright against running app |
| Operational | Health, readiness, logs, startup, recovery | curl, doctor.sh, container probes |
| Security | Auth boundaries, RBAC, attack resistance | Session tests, injection checks, audit |

## 2. Real Integration Requirement

Mocks are allowed for isolated unit tests.
Mocks are NEVER sufficient evidence for claims about:

- Database connectivity, constraints, transactions, or migrations
- Authentication flows (registration, login, sessions, recovery, MFA)
- Authorization and role enforcement
- Payment processing and webhook handling
- Object storage read, write, and permission enforcement
- Email delivery
- Background job durability and retry behavior
- LLM provider integration
- Deployment behavior

These must be tested against real instances (local Docker containers or
provider sandboxes). A test adapter proves application behavior against
the adapter contract. It does NOT prove the external provider works.

## 3. Anti-Mock Mandate

An agent must never substitute a mock to make a failing test pass. If a
service is unavailable, the state is BLOCKED, not passed via mock.

A missing browser or database binary is not an unavailable service — it is an
unfinished environment setup. Both are installable from npm without CDN or
Docker access; see `docs/guides/SANDBOX-TOOLCHAINS.md` before concluding that a
gate "only fails here".
