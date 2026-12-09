# ADR-041: Nonce-based Content Security Policy

- **Status:** Proposed — implemented and CI-verified 2026-12-09 (unit, integration, build, Playwright E2E, zero CSP reports); owner acceptance pending
- **Date:** 2026-12-09
- **Issue:** [ISS-161 / #82](https://github.com/jtanori/com/issues/82)
- **Supersedes (scope):** the static CSP block in `next.config.ts`

## Context

The shipped CSP was largely decorative:

```text
script-src 'self' 'unsafe-inline' 'unsafe-eval'
img-src 'self' data: blob: https:
connect-src 'self' https:
```

`unsafe-inline` nullifies most XSS protection, `unsafe-eval` is unnecessary in
the App Router production build, and the wildcard `https:` sources allow
exfiltration to any HTTPS origin after an XSS lands. A static header cannot
carry a per-request nonce or the configured Jitsi/S3 origins.

## Decision

Build the CSP per request in `src/middleware.ts` using the pure builder in
`src/infrastructure/security/csp.ts`:

- `script-src 'self' 'nonce-<per-request>'`; no `unsafe-inline`; `unsafe-eval`
  only when `NODE_ENV=development` (together with HMR WebSockets).
- `img-src`/`connect-src` enumerate `'self'`, the demo `images.unsplash.com`
  origin, and the configured `S3_ENDPOINT` origin. `frame-src` enumerates
  `'self'` plus the configured `JITSI_BASE_URL` (default `https://meet.jit.si`).
- Add `object-src 'none'`, `worker-src 'self' blob:`, `manifest-src 'self'`,
  `base-uri 'self'`, `frame-ancestors 'self'`, `form-action 'self'`, and
  `upgrade-insecure-requests` in production only.
- Inline JSON-LD scripts read `x-nonce` from `headers()` and carry the nonce.
- Violations report to `/api/csp-report`, which logs the directive and URL
  origins only. `CSP_REPORT_ONLY=true` emits
  `Content-Security-Policy-Report-Only` for a staged rollout; `CSP_REPORT_URI`
  forwards reports to an external collector.

Nonces require dynamic rendering. The localized root layout already reads
`cookies()`/the current user, and the localized 404 reads request headers, so
no prerendered shell ships nonce-less scripts. The trade-off is documented here
for the future ISR/CDN work (ISS-162).

## Consequences and verification

Static header delivery (`next.config.ts`) no longer includes CSP; middleware is
the single source of truth and also stamps `x-request-id`. The CSP applies to
API responses as well, which is harmless. `style-src` keeps `'unsafe-inline'`
because the theme system emits inline style attributes; removing that needs a
token/CSS refactor first.

Verification: unit tests cover the builder, middleware nonce uniqueness,
origin enumeration, and report normalization; Playwright E2E must pass with no
CSP violations under the enforced policy before acceptance.
