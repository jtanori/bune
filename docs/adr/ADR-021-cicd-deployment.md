# ADR-021: CI/CD and Deployment Strategy
- **Status:** Accepted
- **Context:** Automated release gates are needed to prevent broken code from deploying.
- **Decision:** GitHub Actions running static checks, unit tests, integration tests against ephemeral PostgreSQL, and build validation.
- **Consequences:** Pull requests are blocked until all automated gates and security scans pass.
