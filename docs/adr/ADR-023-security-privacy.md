# ADR-023: Security and Privacy Controls
- **Status:** Accepted
- **Context:** Secure by default. Protection against XSS, CSRF, clickjacking, and data leakage.
- **Decision:** Strict HTTP security headers, HTTP-only secure cookies, rate-limiting on sensitive auth routes, and input sanitization.
- **Consequences:** High security posture verified by static scanners and automated tests.
