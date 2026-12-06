# command: npx vitest run tests/integration/contact-inbox.test.ts && LD_LIBRARY_PATH=/tmp/libs/lib npx playwright test --config=playwright.local.config.ts tests/e2e/contact-admin.spec.ts
# revision: 5dc98c6 (+4 dirty)
# runner: sandbox
# date: 2026-12-06T20:47:53.980Z
# exit: 0

# ISS-167 — CI-EVIDENCE

Capture the least flattering result: failures, skips and infrastructure
errors stay in.

### Command 1

- **command**: `npx vitest run tests/integration/contact-inbox.test.ts`
- **date**: 2026-12-06T20:47:53.980Z
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/contact-inbox.test.ts (7 tests) 142ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  20:47:52
   Duration  1.08s (transform 197ms, setup 26ms, collect 614ms, tests 142ms, environment 0ms, prepare 65ms)
```

### Command 2

- **command**: `LD_LIBRARY_PATH=/tmp/libs/lib npx playwright test --config=playwright.local.config.ts tests/e2e/contact-admin.spec.ts`
- **date**: 2026-12-06T20:47:57.326Z
- **exit**: 0

```text

Running 2 tests using 1 worker

  ✓  1 [chromium] › tests/e2e/contact-admin.spec.ts:24:3 › Contact inbox (ISS-167) › submitting the contact form persists the enquiry and it reaches the admin inbox (1.1s)
  ✓  2 [chromium] › tests/e2e/contact-admin.spec.ts:68:3 › Contact inbox (ISS-167) › honeypot submissions are dropped silently and never stored (981ms)

  2 passed (2.6s)
```
