# Verification Standard

## 1. The Six Verification Levels

Passing one level does not imply passing the others.

| Level       | What it proves                                  | Allowed tools                          |
| ----------- | ----------------------------------------------- | -------------------------------------- |
| Static      | Code structure, types, lint, formatting, config | tsc, next lint, prettier               |
| Unit        | Isolated business logic in memory               | vitest (unit)                          |
| Integration | Components interact with real infrastructure    | vitest against real DB, Mailpit, MinIO |
| E2E         | User journeys through full application stack    | Playwright against running app         |
| Operational | Health, readiness, logs, startup, recovery      | curl, doctor.sh, container probes      |
| Security    | Auth boundaries, RBAC, attack resistance        | Session tests, injection checks, audit |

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

## 4. Local Iteration vs Completion

Verification is required at completion; iteration uses the cheapest gate that can
catch the mistake. This keeps feedback fast without weakening evidence.

- **Local iteration (during the batch).** Run the smallest sufficient check for
  the change. Use the canonical gate-selection table in `WORKFLOW.md` §7 rule 4
  (cheapest-gate selection). In short: docs/comments-only changes use the
  relevant audit/check for the touched surface (no full E2E); code changes use
  `npm run typecheck`, `npm run lint`, and affected unit tests; runtime/
  integration behavior adds `npm run test:integration` and affected E2E; audited
  env/config/design-system surfaces add their required checks. When in doubt,
  default to the stricter/larger gate; for mixed changes, use the union.
- **Completion (before reporting complete).** Run the full verification suite
  once per review-clean batch (`npm run verify` or `bash scripts/verify.sh`, all
  gates). In a **resource-capable environment** (cloud/agent runner, CI,
  devcontainer, or a machine with sufficient CPU/RAM/disk/network), run it
  locally — do not skip because dependencies/tools are not preinstalled; install
  or set them up (see `docs/guides/SANDBOX-TOOLCHAINS.md`). In a
  **local/resource-depleted environment** (limited CPU/RAM/disk/time, or missing
  Docker/browser/services that cannot be provided after using the documented
  fallback), run the cheapest sufficient gates, record the exact constraint, and
  rely on hosted CI for the same full gate suite — state that explicitly with the
  run link/evidence. Do not report completion on iteration-only evidence.
- **Never weaken or skip a gate** to shorten the loop. A cheaper iteration gate
  is not a waiver; it is a way to catch mistakes before the full suite.
- **CI is not the first reviewer.** Self-review the full diff and verify claims
  against code before pushing. If CI finds an issue, fix the whole batch locally
  and push once more (one follow-up batch). After pushing, check CI/review status
  once when it completes; do not watch/poll in a push-fix-push loop per finding.
  See `WORKFLOW.md` §7 (Batching and Pre-Push Review) for the full
  batching/one-push/one-final-check discipline.
