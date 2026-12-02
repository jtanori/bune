# ADR-004: Authentication Deployment Model
- **Status:** Accepted
- **Context:** Spec gate requires evaluating self-managed vs managed auth. Must support customer login, admin MFA, and full role control.
- **Decision:** Self-managed Better Auth with PostgreSQL adapter. Application owns tables (`user`, `session`, `account`, `verification`).
- **Consequences:** Zero external vendor lock-in. Full control over session cookies, administrative MFA, and rate-limiting.
