# ISS-126 — Captured local evidence

Companion to [verification record](ISS-126-VERIFICATION.md). Captured from the
ignored workspace logs before they expire. ANSI color/control codes and trailing whitespace were removed;
outputs otherwise retain their results, including failures/skips and the sandbox
clock timestamps. These are development fixtures, not production release evidence.
The SHA-256 values identify the original source files at capture time.

## Baseline setup (exit 1; Docker unavailable)

Source: `.cache/iss-126/baseline-setup.log`

SHA-256: `5bc8f36a8ded72b1f017065fd791c82c5c13c0b5d706f143958e9c658ee85ddd`

````text
[setup] docker not found
````

## Baseline doctor (exit 1; missing infrastructure/config)

Source: `.cache/iss-126/baseline-doctor.log`

SHA-256: `c6c4ea33e8ff3805002ed6d4e356ea7de8b078507e4565dd25b0254fc552993b`

````text
> commerce-starter@0.1.0 doctor
> bash scripts/doctor.sh

== doctor: toolchain ==
  PASS node 22.22.3
  PASS npm 10.9.8
  FAIL docker not installed
== doctor: docker ==
  FAIL docker daemon not running
== doctor: environment ==
  FAIL .env.local missing (run scripts/setup.sh)
== doctor: headless api ==
== doctor: legal content ==
  SKIP legal identity is DB-backed (no public env variables); run db:seed:legal after migrations; live readiness checker is ISS-126
== doctor: connectivity ==
  FAIL postgres not accepting connections (container)
  FAIL postgres not reachable on host port 5433
  FAIL mailpit not reachable (http://localhost:8026)
  FAIL minio not reachable (http://localhost:9002)
== doctor: application (informational) ==
  SKIP app not running (start with: npm run dev)

doctor: 7 failure(s)
````

## Baseline verify (exit 1; 340 unit, 121 integration pass / 8 infrastructure failures)

Source: `.cache/iss-126/baseline-verify.log`

SHA-256: `62063587878d9bce879be51b400e3ebfe9af8c87c16310d52ecc59ce2526a321`

````text
==========================================================
  COMMERCE STARTER - UNIVERSAL VERIFICATION GATEKEEPER
==========================================================
Timestamp: 2026-12-05 03:29:18 UTC
--> Running Gate 1: TypeScript Strict Typecheck...

> commerce-starter@0.1.0 typecheck
> tsc --noEmit

    ✓ Typecheck Passed
--> Running Gate 2: ESLint...

> commerce-starter@0.1.0 lint
> next lint

`next lint` is deprecated and will be removed in Next.js 16.
For new projects, use create-next-app to choose your preferred linter.
For existing projects, migrate to the ESLint CLI:
npx @next/codemod@canary next-lint-to-eslint-cli .

Attention: Next.js now collects completely anonymous telemetry regarding usage.
This information is used to shape Next.js' roadmap and prioritize features.
You can learn more, including how to opt-out if you'd not like to participate in this anonymous program, by visiting the following URL:
https://nextjs.org/telemetry

✔ No ESLint warnings or errors
    ✓ Lint Passed
--> Running Gate 3: Vitest Unit Suite...

> commerce-starter@0.1.0 test:unit
> vitest run tests/unit


 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/payments-outbound.test.ts (19 tests) 17ms
 ✓ tests/unit/seo.test.ts (18 tests) 8ms
 ✓ tests/unit/release-audit-checks.test.ts (23 tests) 7ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 12ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 10ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 20ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 14ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/openapi-spec.test.ts (7 tests) 3ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 11ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/i18n.test.ts (4 tests) 23ms
 ✓ tests/unit/sync-issue-plans.test.ts (11 tests) 3ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 19ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/pricing.test.ts (7 tests) 56ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 2ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 7ms
 ✓ tests/unit/theming.test.ts (4 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 3ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 3ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 1ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 1ms
 ✓ tests/unit/email.test.ts (1 test) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 0ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  49 passed (49)
      Tests  340 passed (340)
   Start at  03:29:35
   Duration  2.20s (transform 651ms, setup 0ms, collect 1.43s, tests 256ms, environment 1ms, prepare 153ms)

    ✓ Unit Tests Passed
--> Running Gate 4: Vitest Integration Suite (Live Containers)...

> commerce-starter@0.1.0 test:integration
> vitest run tests/integration


 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/headless-api.test.ts (11 tests) 960ms
 ✓ tests/integration/admin-actions.test.ts (20 tests) 70ms
stderr | tests/integration/legal-documents.test.ts > Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready
[legal] Database content unavailable; rendering draft defaults

 ✓ tests/integration/legal-documents.test.ts (8 tests) 111ms
 ✓ tests/integration/product-customizations.test.ts (5 tests) 63ms
stderr | tests/integration/payments.test.ts > Integration: Payment Webhooks & Replay Protection Ledger > processes successful Stripe payment, records payment, updates order to paid, and commits stock
[PaymentService] Failed to send order confirmation email for 35dcd8cb-a3b0-4db2-aed5-0b421e8dce0b: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ✓ tests/integration/payments.test.ts (2 tests) 78ms
stdout | tests/integration/booking-email.test.ts
[db:migrate] connecting to database...

stdout | tests/integration/booking-email.test.ts
[db:migrate] advisory lock acquired
[db:migrate] applying pending drizzle migrations...

stdout | tests/integration/booking-email.test.ts
[db:migrate] migrations applied successfully

stdout | tests/integration/booking-email.test.ts
[db:seed] connecting to database...
[db:seed] seeding initial users...

stdout | tests/integration/booking-email.test.ts
[db:seed] seeding categories...

stdout | tests/integration/booking-email.test.ts
[db:seed] seeding products & variants...

stdout | tests/integration/booking-email.test.ts
[db:seed] seeding inventory levels...

stdout | tests/integration/booking-email.test.ts
[db:seed] database seeded successfully

stderr | tests/integration/booking-email.test.ts > Integration: Booking lifecycle emails via Mailpit (ISS-103) > delivers confirmed/rescheduled/cancelled emails through the order guest-email fallback
[BookingService] Failed to send booking_confirmed email for BK-EMAIL-1796441380805: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20)
    at sendBookingEmail (/home/user/com/src/modules/booking/email.ts:37:3)
    at dispatchBookingLifecycleEmail (/home/user/com/src/modules/booking/service.ts:250:5)
    at confirmBookingForOrder (/home/user/com/src/modules/booking/service.ts:294:5)
    at /home/user/com/tests/integration/booking-email.test.ts:133:23
    at file:///home/user/com/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

stderr | tests/integration/booking-email.test.ts > Integration: Booking lifecycle emails via Mailpit (ISS-103) > prefers the booking row's customer email over order/user lookups
[BookingService] Failed to send booking_cancelled email for BK-DIRECT-1796441380805: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20)
    at sendBookingEmail (/home/user/com/src/modules/booking/email.ts:37:3)
    at dispatchBookingLifecycleEmail (/home/user/com/src/modules/booking/service.ts:250:5)
    at cancelBooking (/home/user/com/src/modules/booking/service.ts:375:5)
    at /home/user/com/tests/integration/booking-email.test.ts:179:23
    at file:///home/user/com/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ❯ tests/integration/booking-email.test.ts (2 tests | 2 failed) 179ms
   × Integration: Booking lifecycle emails via Mailpit (ISS-103) > delivers confirmed/rescheduled/cancelled emails through the order guest-email fallback 11ms
     → fetch failed
   × Integration: Booking lifecycle emails via Mailpit (ISS-103) > prefers the booking row's customer email over order/user lookups 5ms
     → fetch failed
stderr | tests/integration/payments-checkout.test.ts > Integration: checkout session persistence then webhook update > creates a fresh order after a definitive failure cancels the attempt
[PaymentService] Failed to send order confirmation email for 9f8a1760-a0ce-4f5d-9295-76d4658953ee: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ✓ tests/integration/payments-checkout.test.ts (2 tests) 61ms
 ✓ tests/integration/auth-mfa.test.ts (5 tests) 396ms
 ✓ tests/integration/owner-governance.test.ts (6 tests) 36ms
stderr | tests/integration/webhooks.test.ts > Integration: Live Webhook HTTP Route Handlers > handles Conekta webhook POST request via live Next.js route handler
[PaymentService] Failed to send order confirmation email for 829ea4c4-f5cf-41e2-8f7e-15fdcbd1df0d: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ✓ tests/integration/webhooks.test.ts (2 tests) 50ms
stderr | tests/integration/release-audit.test.ts
[PaymentService] Failed to send order confirmation email for f64a8333-dd74-4a65-955d-fbced89d35b2: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ✓ tests/integration/release-audit.test.ts (4 tests) 1509ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > env-contract exits 0 on a valid production env and 1 on a missing BLOCK var  354ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > security-smoke exits 1 on a seeded secret log and 0 on a clean tree  368ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > migration-safety fixture exits 1 without an allow-destructive comment and 0 with it  447ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > verification-debt exits 1 with an open row and 0 when empty  338ms
stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:migrate] connecting to database...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:migrate] advisory lock acquired
[db:migrate] applying pending drizzle migrations...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:migrate] migrations applied successfully

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] connecting to database...
[db:seed] seeding initial users...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] seeding categories...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] seeding products & variants...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] seeding inventory levels...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] database seeded successfully

 ✓ tests/integration/catalog.test.ts (5 tests) 182ms
 ✓ tests/integration/owner-bootstrap.test.ts (5 tests) 23ms
stderr | tests/integration/conekta-webhook-secret.test.ts > Integration: Conekta webhook secret resolution (ISS-122 production parity) > stays fail-closed (400) for a signature from any other secret
[PaymentService] Failed to send order confirmation email for cb8282fc-b365-4cf2-b504-ddad7af1ba73: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ✓ tests/integration/conekta-webhook-secret.test.ts (2 tests) 41ms
 ❯ tests/integration/ai-deliverables.test.ts (1 test | 1 failed) 278ms
   × AI Deliverables Integration & Async Workflow > executes the complete async AI deliverable workflow from job queue to MinIO storage 271ms
     →
 ✓ tests/integration/collaborators.test.ts (2 tests) 24ms
 ✓ tests/integration/newsletter.test.ts (5 tests) 8ms
 ✓ tests/integration/checkout.test.ts (1 test) 25ms
 ✓ tests/integration/inventory.test.ts (3 tests) 14ms
 ✓ tests/integration/maintenance-mode.test.ts (7 tests) 9ms
 ❯ tests/integration/booking-reminders.test.ts (1 test | 1 failed) 11ms
   × Integration: Booking reminder sweep > stamps and sends 24h and 1h reminders exactly once 6ms
     → expected 0 to be greater than or equal to 3
 ❯ tests/integration/deliverables.test.ts (1 test | 1 failed) 166ms
   × Integration: Digital Deliverables Full Workflow > attaches generated PDF deliverable to order, uploads to MinIO, and provides presigned URL 146ms
     →
 ✓ tests/integration/jobs.test.ts (2 tests) 15ms
 ✓ tests/integration/seeded-users.test.ts (5 tests) 304ms
 ❯ tests/integration/worker-route.test.ts (1 test | 1 failed) 197ms
   × Integration: POST /api/jobs/process Worker Cron Route > drains the deliverables queue via HTTP POST and generates S3 deliverable 194ms
     → expected +0 to be 1 // Object.is equality
 ✓ tests/integration/booking-engine.test.ts (1 test) 22ms
 ✓ tests/integration/auth-session.test.ts (3 tests) 164ms
 ✓ tests/integration/auth.test.ts (5 tests) 213ms
 ✓ tests/integration/post-payment-jobs.test.ts (1 test) 7ms
 ✓ tests/integration/cart.test.ts (2 tests) 67ms
 ✓ tests/integration/db.test.ts (4 tests) 4ms
 ✓ tests/integration/admin-product.test.ts (1 test) 4ms
 ❯ tests/integration/storage.test.ts (1 test | 1 failed) 97ms
   × Integration: S3-Compatible Object Storage (MinIO) > uploads, inspects, downloads, and deletes an object from local MinIO 97ms
     →
 ✓ tests/integration/booking-expiry.test.ts (1 test) 7ms
 ✓ tests/integration/admin-rbac.test.ts (1 test) 45ms
 ❯ tests/integration/email.test.ts (1 test | 1 failed) 2ms
   × Integration: Transactional Email via Mailpit > delivers an email to local Mailpit HTTP endpoint and confirms receipt 2ms
     → fetch failed

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 8 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/integration/ai-deliverables.test.ts > AI Deliverables Integration & Async Workflow > executes the complete async AI deliverable workflow from job queue to MinIO storage
 FAIL  tests/integration/deliverables.test.ts > Integration: Digital Deliverables Full Workflow > attaches generated PDF deliverable to order, uploads to MinIO, and provides presigned URL
 FAIL  tests/integration/storage.test.ts > Integration: S3-Compatible Object Storage (MinIO) > uploads, inspects, downloads, and deletes an object from local MinIO
{
  stack: 'AggregateError: \n' +
    '    at internalConnectMultiple (node:net:1134:18)\n' +
    '    at afterConnectMultiple (node:net:1715:7)',
  errors: [
    {
      stack: 'Error: connect ECONNREFUSED ::1:9002\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED ::1:9002',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '::1',
      port: 9002,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    },
    {
      stack: 'Error: connect ECONNREFUSED 127.0.0.1:9002\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED 127.0.0.1:9002',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '127.0.0.1',
      port: 9002,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    }
  ],
  code: 'ECONNREFUSED',
  '$metadata': { attempts: 3, totalRetryDelay: 119 },
  message: '',
  constructor: 'Function<AggregateError>',
  name: 'AggregateError',
  toString: 'Function<toString>',
  stacks: []
}
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/8]⎯

 FAIL  tests/integration/booking-email.test.ts > Integration: Booking lifecycle emails via Mailpit (ISS-103) > delivers confirmed/rescheduled/cancelled emails through the order guest-email fallback
TypeError: fetch failed
 ❯ getMailpitMessages src/modules/email/mailpit.ts:33:15
     31|   const mailpitUrl = process.env.MAILPIT_URL || "http://localhost:8026…
     32|   const query = limit ? `?limit=${encodeURIComponent(limit)}` : "";
     33|   const res = await fetch(`${mailpitUrl}/api/v1/messages${query}`);
       |               ^
     34|   if (!res.ok) return { total: 0, messages: [] };
     35|   return (await res.json()) as {
 ❯ findDelivered tests/integration/booking-email.test.ts:42:17
 ❯ tests/integration/booking-email.test.ts:140:27

{
  stack: 'AggregateError: \n' +
    '    at internalConnectMultiple (node:net:1134:18)\n' +
    '    at afterConnectMultiple (node:net:1715:7)',
  errors: [
    {
      stack: 'Error: connect ECONNREFUSED ::1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED ::1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '::1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    },
    {
      stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED 127.0.0.1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '127.0.0.1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    }
  ],
  code: 'ECONNREFUSED',
  message: '',
  constructor: 'Function<AggregateError>',
  name: 'Caused by: AggregateError',
  toString: 'Function<toString>',
  stacks: []
}
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯
Serialized Error: { errors: [ { stack: 'Error: connect ECONNREFUSED ::1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED ::1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '::1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' }, { stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED 127.0.0.1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' } ], code: 'ECONNREFUSED' }
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/8]⎯

 FAIL  tests/integration/booking-email.test.ts > Integration: Booking lifecycle emails via Mailpit (ISS-103) > prefers the booking row's customer email over order/user lookups
TypeError: fetch failed
 ❯ getMailpitMessages src/modules/email/mailpit.ts:33:15
     31|   const mailpitUrl = process.env.MAILPIT_URL || "http://localhost:8026…
     32|   const query = limit ? `?limit=${encodeURIComponent(limit)}` : "";
     33|   const res = await fetch(`${mailpitUrl}/api/v1/messages${query}`);
       |               ^
     34|   if (!res.ok) return { total: 0, messages: [] };
     35|   return (await res.json()) as {
 ❯ findDelivered tests/integration/booking-email.test.ts:42:17
 ❯ tests/integration/booking-email.test.ts:186:18

{
  stack: 'AggregateError: \n' +
    '    at internalConnectMultiple (node:net:1134:18)\n' +
    '    at afterConnectMultiple (node:net:1715:7)',
  errors: [
    {
      stack: 'Error: connect ECONNREFUSED ::1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED ::1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '::1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    },
    {
      stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED 127.0.0.1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '127.0.0.1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    }
  ],
  code: 'ECONNREFUSED',
  message: '',
  constructor: 'Function<AggregateError>',
  name: 'Caused by: AggregateError',
  toString: 'Function<toString>',
  stacks: []
}
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯
Serialized Error: { errors: [ { stack: 'Error: connect ECONNREFUSED ::1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED ::1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '::1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' }, { stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED 127.0.0.1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' } ], code: 'ECONNREFUSED' }
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/8]⎯

 FAIL  tests/integration/booking-reminders.test.ts > Integration: Booking reminder sweep > stamps and sends 24h and 1h reminders exactly once
AssertionError: expected 0 to be greater than or equal to 3
 ❯ tests/integration/booking-reminders.test.ts:51:19
     49|   it("stamps and sends 24h and 1h reminders exactly once", async () =>…
     50|     const first = await processUpcomingBookingReminders();
     51|     expect(first).toBeGreaterThanOrEqual(3);
       |                   ^
     52|
     53|     const rows = await db

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/8]⎯

 FAIL  tests/integration/email.test.ts > Integration: Transactional Email via Mailpit > delivers an email to local Mailpit HTTP endpoint and confirms receipt
TypeError: fetch failed
 ❯ sendMailpitEmail src/modules/email/mailpit.ts:15:20
     13|   };
     14|
     15|   const response = await fetch(`${mailpitUrl}/api/v1/send`, {
       |                    ^
     16|     method: "POST",
     17|     headers: { "Content-Type": "application/json" },
 ❯ tests/integration/email.test.ts:10:24

{
  stack: 'AggregateError: \n' +
    '    at internalConnectMultiple (node:net:1134:18)\n' +
    '    at afterConnectMultiple (node:net:1715:7)',
  errors: [
    {
      stack: 'Error: connect ECONNREFUSED ::1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED ::1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '::1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    },
    {
      stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED 127.0.0.1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '127.0.0.1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    }
  ],
  code: 'ECONNREFUSED',
  message: '',
  constructor: 'Function<AggregateError>',
  name: 'Caused by: AggregateError',
  toString: 'Function<toString>',
  stacks: []
}
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯
Serialized Error: { errors: [ { stack: 'Error: connect ECONNREFUSED ::1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED ::1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '::1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' }, { stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED 127.0.0.1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' } ], code: 'ECONNREFUSED' }
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[5/8]⎯

 FAIL  tests/integration/worker-route.test.ts > Integration: POST /api/jobs/process Worker Cron Route > drains the deliverables queue via HTTP POST and generates S3 deliverable
AssertionError: expected +0 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 0

 ❯ tests/integration/worker-route.test.ts:81:38
     79|
     80|     const orderDeliverables = await aiDeliverablesService.getOrderDeli…
     81|     expect(orderDeliverables.length).toBe(1);
       |                                      ^
     82|     expect(orderDeliverables[0]?.downloadUrl).toContain(testOrderNumbe…
     83|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[6/8]⎯


 Test Files  7 failed | 29 passed (36)
      Tests  8 failed | 121 passed (129)
   Start at  03:29:37
   Duration  7.49s (transform 743ms, setup 0ms, collect 1.59s, tests 5.44s, environment 1ms, prepare 134ms)

    ❌ Integration Tests Failed
````

## Expand migration 0008 (exit 0)

Source: `.cache/iss-126/migrate.log`

SHA-256: `5c02bb7bc59e844b77790080d2a8d99a8e499412a7e7df5f5d0c5a77f926b097`

````text
> commerce-starter@0.1.0 db:migrate
> tsx src/infrastructure/db/migrate.ts

[db:migrate] connecting to database...
[db:migrate] advisory lock acquired
[db:migrate] applying pending drizzle migrations...
[db:migrate] migrations applied successfully
````

## Final focused tests (exit 0; 59 passed)

Source: `.cache/iss-126/targeted-final.log`

SHA-256: `98b2b27f53996b1bb1149e316cc2191b020472833db3edce55ffcf869f249dff`

````text
 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/legal-release.test.ts > ISS-126 real PostgreSQL optimistic concurrency > allows exactly one of two simultaneous identity writes and one of two document writes 30ms
 ✓ tests/integration/legal-release.test.ts > ISS-126 real CLI mode fixtures and release propagation > exits zero for demo drafts and one for the same live fixture, with a report 724ms
 ✓ tests/integration/legal-release.test.ts > ISS-126 real CLI mode fixtures and release propagation > blocks missing MX fields, placeholders and unreviewed publications, then passes complete reviewed live data 862ms
 ✓ tests/integration/legal-release.test.ts > ISS-126 real CLI mode fixtures and release propagation > returns BLOCK for unreachable DB or missing settings instead of inventing demo mode 647ms
 ✓ tests/integration/legal-release.test.ts > ISS-126 real CLI mode fixtures and release propagation > release-audit writes the legal BLOCK section and exits nonzero; existing gates still execute 5806ms
 ✓ tests/integration/legal-release.test.ts > preflight legal reads still work on schema 0007 before the additive revision migration 26ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > web action rejects absent/partial consent before cart mutation 16ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > API rejects invalid consent with 422, even without a cart: {} 6ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > API rejects invalid consent with 422, even without a cart: {"acceptTerms":true} 1ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > API rejects invalid consent with 422, even without a cart: {"acceptTerms":true,"acceptPrivacy":false} 1ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > API rejects invalid consent with 422, even without a cart: {"acceptTerms":"true","acceptPrivacy":"true"} 1ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > web acceptance writes current locale versions and server time, ignoring forged versions 44ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > API persists the same consent for product/booking variant 0 41ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > API persists the same consent for product/booking variant 1 38ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > live drafts fail closed in both transports without creating an order 26ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > idempotent order replays never rewrite acceptance; legacy/internal rows remain nullable 28ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 real-session server action/page boundaries > rejects admin on owner pages and actions, including forged actor fields 108ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 real-session server action/page boundaries > rejects customer on owner pages and actions, including forged actor fields 10ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 real-session server action/page boundaries > rejects collaborator on owner pages and actions, including forged actor fields 10ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 real-session server action/page boundaries > rejects anonymous on owner pages and actions, including forged actor fields 18ms
 ✓ tests/integration/checkout-consent.test.ts > ISS-126 real-session server action/page boundaries > owner identity action reads its real session, persists and invalidates legal cache; stale edits are rejected 12ms
 ✓ tests/integration/legal-admin.test.ts > ISS-126 real session owner-only access matrix > denies admin reads and every write before parsing input 2ms
 ✓ tests/integration/legal-admin.test.ts > ISS-126 real session owner-only access matrix > denies customer reads and every write before parsing input 1ms
 ✓ tests/integration/legal-admin.test.ts > ISS-126 real session owner-only access matrix > denies collaborator reads and every write before parsing input 1ms
 ✓ tests/integration/legal-admin.test.ts > ISS-126 real session owner-only access matrix > denies anonymous reads and every write before parsing input 1ms
 ✓ tests/integration/legal-admin.test.ts > ISS-126 real session owner-only access matrix > accepts an active owner session, but immediately observes demotion, inactivity and expiry 11ms
 ✓ tests/integration/legal-admin.test.ts > ISS-126 real PostgreSQL editing / audit / history > persists identity with before/after, rejects invalid MX identity and stale settings without audit 28ms
 ✓ tests/integration/legal-admin.test.ts > ISS-126 real PostgreSQL editing / audit / history > enables Spanish-primary MX drafts and restores base without deleting MX edits 35ms
 ✓ tests/integration/legal-admin.test.ts > ISS-126 real PostgreSQL editing / audit / history > requires review, publishes an immutable snapshot, retains it during edits and archives without erasing history 75ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > adds marked drafts in en and preserves base-only keys 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > adds marked drafts in es-MX and preserves base-only keys 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > contains the requested privacy, consumer, booking and cookie review topics 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > blocks missing MX taxId in the shared evaluator 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > blocks missing MX country in the shared evaluator 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > blocks missing MX postalCode in the shared evaluator 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > blocks missing MX arcoEmail in the shared evaluator 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > blocks missing MX consumerAuthority in the shared evaluator 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > blocks missing MX consumerAuthorityUrl in the shared evaluator 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > validates RFC, Mexican address, contact and safe HTTP URLs rather than just nonempty strings 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 Mexico pack and shared identity validation > rejects overlong copy, duplicate section IDs and missing explicit review 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {} 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {"acceptTerms":true} 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {"acceptTerms":true,"acceptPrivacy":false} 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {"acceptTerms":"true","acceptPrivacy":"on"} 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > strips client versions and resolves current IDs from the active bundle 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > fails closed for live unreviewed 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > fails closed for live draft 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > fails closed for live snapshot 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > fails closed for live placeholder 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > allows known demo but marks its order versions; missing settings never implies demo 2ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > blocks an unknown runtime mode ("production"), even with reviewed copy 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > blocks an unknown runtime mode (""), even with reviewed copy 6ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > blocks an unknown runtime mode (null), even with reviewed copy 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > does not coerce a present settings row with null mode into demo 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > requires a matching immutable snapshot, not merely a published row 1ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 dashboard / CLI parity and integration wiring > projects the exact evaluator results for both locales into the dashboard and audit 2ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 dashboard / CLI parity and integration wiring > does not silently use a local or pooled database 4ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 dashboard / CLI parity and integration wiring > wires real readiness into audit and pre/post-migration release steps 0ms
 ✓ tests/unit/legal-compliance.test.tsx > ISS-126 dashboard / CLI parity and integration wiring > renders unchecked required consent controls and safe Mexico identity links 13ms

 Test Files  4 passed (4)
      Tests  59 passed (59)
   Start at  04:04:21
   Duration  10.39s (transform 515ms, setup 0ms, collect 860ms, tests 9.13s, environment 2ms, prepare 128ms)
````

## Final universal verification (exit 1; same 8 infrastructure failures)

Source: `.cache/iss-126/verify-final.log`

SHA-256: `f8b37bcf375e32f2585c0d24eb53df829d44b6693751e389bde0471294d12ee4`

````text
> commerce-starter@0.1.0 verify
> bash scripts/verify.sh

==========================================================
  COMMERCE STARTER - UNIVERSAL VERIFICATION GATEKEEPER
==========================================================
Timestamp: 2026-12-05 04:08:47 UTC
--> Running Gate 1: TypeScript Strict Typecheck...

> commerce-starter@0.1.0 typecheck
> tsc --noEmit

    ✓ Typecheck Passed
--> Running Gate 2: ESLint...

> commerce-starter@0.1.0 lint
> next lint

`next lint` is deprecated and will be removed in Next.js 16.
For new projects, use create-next-app to choose your preferred linter.
For existing projects, migrate to the ESLint CLI:
npx @next/codemod@canary next-lint-to-eslint-cli .

✔ No ESLint warnings or errors
    ✓ Lint Passed
--> Running Gate 3: Vitest Unit Suite...

> commerce-starter@0.1.0 test:unit
> vitest run tests/unit


 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 55ms
 ✓ tests/unit/i18n.test.ts (4 tests) 25ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 21ms
 ✓ tests/unit/pricing.test.ts (7 tests) 16ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 13ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 12ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 12ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 8ms
 ✓ tests/unit/release-audit-checks.test.ts (23 tests) 8ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 5ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 8ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 7ms
 ✓ tests/unit/seo.test.ts (18 tests) 6ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 2ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/sync-issue-plans.test.ts (11 tests) 3ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 3ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 3ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 2ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/theming.test.ts (4 tests) 1ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 2ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/email.test.ts (1 test) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 0ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  50 passed (50)
      Tests  371 passed (371)
   Start at  04:08:55
   Duration  2.49s (transform 797ms, setup 0ms, collect 1.65s, tests 250ms, environment 1ms, prepare 91ms)

    ✓ Unit Tests Passed
--> Running Gate 4: Vitest Integration Suite (Live Containers)...

> commerce-starter@0.1.0 test:integration
> vitest run tests/integration


 RUN  v3.2.7 /home/user/com

stdout | tests/integration/booking-email.test.ts
[db:migrate] connecting to database...

stdout | tests/integration/booking-email.test.ts
[db:migrate] advisory lock acquired
[db:migrate] applying pending drizzle migrations...

stdout | tests/integration/booking-email.test.ts
[db:migrate] migrations applied successfully

stdout | tests/integration/booking-email.test.ts
[db:seed] connecting to database...
[db:seed] seeding initial users...

stdout | tests/integration/booking-email.test.ts
[db:seed] seeding categories...

stdout | tests/integration/booking-email.test.ts
[db:seed] seeding products & variants...

stdout | tests/integration/booking-email.test.ts
[db:seed] seeding inventory levels...

stdout | tests/integration/booking-email.test.ts
[db:seed] database seeded successfully

stderr | tests/integration/booking-email.test.ts > Integration: Booking lifecycle emails via Mailpit (ISS-103) > delivers confirmed/rescheduled/cancelled emails through the order guest-email fallback
[BookingService] Failed to send booking_confirmed email for BK-EMAIL-1796443739878: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20)
    at sendBookingEmail (/home/user/com/src/modules/booking/email.ts:37:3)
    at dispatchBookingLifecycleEmail (/home/user/com/src/modules/booking/service.ts:250:5)
    at confirmBookingForOrder (/home/user/com/src/modules/booking/service.ts:294:5)
    at /home/user/com/tests/integration/booking-email.test.ts:133:23
    at file:///home/user/com/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

stderr | tests/integration/booking-email.test.ts > Integration: Booking lifecycle emails via Mailpit (ISS-103) > prefers the booking row's customer email over order/user lookups
[BookingService] Failed to send booking_cancelled email for BK-DIRECT-1796443739878: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20)
    at sendBookingEmail (/home/user/com/src/modules/booking/email.ts:37:3)
    at dispatchBookingLifecycleEmail (/home/user/com/src/modules/booking/service.ts:250:5)
    at cancelBooking (/home/user/com/src/modules/booking/service.ts:375:5)
    at /home/user/com/tests/integration/booking-email.test.ts:179:23
    at file:///home/user/com/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ❯ tests/integration/booking-email.test.ts (2 tests | 2 failed) 240ms
   × Integration: Booking lifecycle emails via Mailpit (ISS-103) > delivers confirmed/rescheduled/cancelled emails through the order guest-email fallback 26ms
     → fetch failed
   × Integration: Booking lifecycle emails via Mailpit (ISS-103) > prefers the booking row's customer email over order/user lookups 7ms
     → fetch failed
 ❯ tests/integration/storage.test.ts (1 test | 1 failed) 163ms
   × Integration: S3-Compatible Object Storage (MinIO) > uploads, inspects, downloads, and deletes an object from local MinIO 163ms
     →
 ❯ tests/integration/deliverables.test.ts (1 test | 1 failed) 229ms
   × Integration: Digital Deliverables Full Workflow > attaches generated PDF deliverable to order, uploads to MinIO, and provides presigned URL 172ms
     →
 ❯ tests/integration/ai-deliverables.test.ts (1 test | 1 failed) 205ms
   × AI Deliverables Integration & Async Workflow > executes the complete async AI deliverable workflow from job queue to MinIO storage 194ms
     →
 ❯ tests/integration/worker-route.test.ts (1 test | 1 failed) 143ms
   × Integration: POST /api/jobs/process Worker Cron Route > drains the deliverables queue via HTTP POST and generates S3 deliverable 139ms
     → expected +0 to be 1 // Object.is equality
 ❯ tests/integration/booking-reminders.test.ts (1 test | 1 failed) 15ms
   × Integration: Booking reminder sweep > stamps and sends 24h and 1h reminders exactly once 7ms
     → expected 0 to be greater than or equal to 3
 ❯ tests/integration/email.test.ts (1 test | 1 failed) 2ms
   × Integration: Transactional Email via Mailpit > delivers an email to local Mailpit HTTP endpoint and confirms receipt 2ms
     → fetch failed
 ✓ tests/integration/legal-release.test.ts (6 tests) 7349ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > exits zero for demo drafts and one for the same live fixture, with a report  675ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > blocks missing MX fields, placeholders and unreviewed publications, then passes complete reviewed live data  799ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > returns BLOCK for unreachable DB or missing settings instead of inventing demo mode  619ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > release-audit writes the legal BLOCK section and exits nonzero; existing gates still execute  5152ms
 ✓ tests/integration/release-audit.test.ts (4 tests) 1424ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > env-contract exits 0 on a valid production env and 1 on a missing BLOCK var  361ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > security-smoke exits 1 on a seeded secret log and 0 on a clean tree  408ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > migration-safety fixture exits 1 without an allow-destructive comment and 0 with it  321ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > verification-debt exits 1 with an open row and 0 when empty  332ms
 ✓ tests/integration/headless-api.test.ts (11 tests) 944ms
 ✓ tests/integration/checkout-consent.test.ts (15 tests) 416ms
 ✓ tests/integration/auth-mfa.test.ts (5 tests) 433ms
 ✓ tests/integration/seeded-users.test.ts (5 tests) 329ms
 ✓ tests/integration/auth.test.ts (5 tests) 223ms
stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:migrate] connecting to database...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:migrate] advisory lock acquired
[db:migrate] applying pending drizzle migrations...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:migrate] migrations applied successfully

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] connecting to database...
[db:seed] seeding initial users...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] seeding categories...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] seeding products & variants...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] seeding inventory levels...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] database seeded successfully

 ✓ tests/integration/catalog.test.ts (5 tests) 174ms
 ✓ tests/integration/auth-session.test.ts (3 tests) 179ms
 ✓ tests/integration/legal-admin.test.ts (8 tests) 140ms
 ✓ tests/integration/admin-actions.test.ts (20 tests) 68ms
stderr | tests/integration/legal-documents.test.ts > Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready
[legal] Database content unavailable; rendering draft defaults

 ✓ tests/integration/legal-documents.test.ts (8 tests) 107ms
 ✓ tests/integration/cart.test.ts (2 tests) 78ms
stderr | tests/integration/payments-checkout.test.ts > Integration: checkout session persistence then webhook update > creates a fresh order after a definitive failure cancels the attempt
[PaymentService] Failed to send order confirmation email for 47c78ace-3dbe-4a78-9e75-2a4c50bdae1d: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ✓ tests/integration/payments-checkout.test.ts (2 tests) 75ms
stderr | tests/integration/payments.test.ts > Integration: Payment Webhooks & Replay Protection Ledger > processes successful Stripe payment, records payment, updates order to paid, and commits stock
[PaymentService] Failed to send order confirmation email for 46c6c8b4-4c64-403f-a70c-d26aa0dda9da: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ✓ tests/integration/payments.test.ts (2 tests) 55ms
 ✓ tests/integration/product-customizations.test.ts (5 tests) 60ms
 ✓ tests/integration/admin-rbac.test.ts (1 test) 48ms
stderr | tests/integration/webhooks.test.ts > Integration: Live Webhook HTTP Route Handlers > handles Conekta webhook POST request via live Next.js route handler
[PaymentService] Failed to send order confirmation email for 13f658ae-0e23-4551-8692-1f60cf573923: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ✓ tests/integration/webhooks.test.ts (2 tests) 58ms
stderr | src/modules/payments/service.ts:259:17
[PaymentService] Failed to send order confirmation email for 0b2a85c3-98bc-4bcc-b5c2-85f552d34eea: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

stderr | tests/integration/conekta-webhook-secret.test.ts > Integration: Conekta webhook secret resolution (ISS-122 production parity) > stays fail-closed (400) for a signature from any other secret
[PaymentService] Failed to send order confirmation email for 2e827748-c769-4554-a0b6-1062bb500dd7: TypeError: fetch failed
    at node:internal/deps/undici/undici:14976:13
    at processTicksAndRejections (node:internal/process/task_queues:103:5)
    at sendMailpitEmail (/home/user/com/src/modules/email/mailpit.ts:15:20) {
  [cause]: AggregateError:
      at internalConnectMultiple (node:net:1134:18)
      at afterConnectMultiple (node:net:1715:7) {
    code: 'ECONNREFUSED',
    [errors]: [ [Error], [Error] ]
  }
}

 ✓ tests/integration/conekta-webhook-secret.test.ts (2 tests) 45ms
 ✓ tests/integration/owner-governance.test.ts (6 tests) 37ms
 ✓ tests/integration/checkout.test.ts (1 test) 26ms
 ✓ tests/integration/booking-engine.test.ts (1 test) 23ms
 ✓ tests/integration/collaborators.test.ts (2 tests) 20ms
 ✓ tests/integration/owner-bootstrap.test.ts (5 tests) 22ms
 ✓ tests/integration/inventory.test.ts (3 tests) 14ms
 ✓ tests/integration/jobs.test.ts (2 tests) 13ms
 ✓ tests/integration/maintenance-mode.test.ts (7 tests) 9ms
 ✓ tests/integration/newsletter.test.ts (5 tests) 8ms
 ✓ tests/integration/post-payment-jobs.test.ts (1 test) 7ms
 ✓ tests/integration/booking-expiry.test.ts (1 test) 5ms
 ✓ tests/integration/db.test.ts (4 tests) 5ms
 ✓ tests/integration/admin-product.test.ts (1 test) 3ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 8 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/integration/ai-deliverables.test.ts > AI Deliverables Integration & Async Workflow > executes the complete async AI deliverable workflow from job queue to MinIO storage
 FAIL  tests/integration/deliverables.test.ts > Integration: Digital Deliverables Full Workflow > attaches generated PDF deliverable to order, uploads to MinIO, and provides presigned URL
 FAIL  tests/integration/storage.test.ts > Integration: S3-Compatible Object Storage (MinIO) > uploads, inspects, downloads, and deletes an object from local MinIO
{
  stack: 'AggregateError: \n' +
    '    at internalConnectMultiple (node:net:1134:18)\n' +
    '    at afterConnectMultiple (node:net:1715:7)',
  errors: [
    {
      stack: 'Error: connect ECONNREFUSED ::1:9002\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED ::1:9002',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '::1',
      port: 9002,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    },
    {
      stack: 'Error: connect ECONNREFUSED 127.0.0.1:9002\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED 127.0.0.1:9002',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '127.0.0.1',
      port: 9002,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    }
  ],
  code: 'ECONNREFUSED',
  '$metadata': { attempts: 3, totalRetryDelay: 70 },
  message: '',
  constructor: 'Function<AggregateError>',
  name: 'AggregateError',
  toString: 'Function<toString>',
  stacks: []
}
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/8]⎯

 FAIL  tests/integration/booking-email.test.ts > Integration: Booking lifecycle emails via Mailpit (ISS-103) > delivers confirmed/rescheduled/cancelled emails through the order guest-email fallback
TypeError: fetch failed
 ❯ getMailpitMessages src/modules/email/mailpit.ts:33:15
     31|   const mailpitUrl = process.env.MAILPIT_URL || "http://localhost:8026…
     32|   const query = limit ? `?limit=${encodeURIComponent(limit)}` : "";
     33|   const res = await fetch(`${mailpitUrl}/api/v1/messages${query}`);
       |               ^
     34|   if (!res.ok) return { total: 0, messages: [] };
     35|   return (await res.json()) as {
 ❯ findDelivered tests/integration/booking-email.test.ts:42:17
 ❯ tests/integration/booking-email.test.ts:140:27

{
  stack: 'AggregateError: \n' +
    '    at internalConnectMultiple (node:net:1134:18)\n' +
    '    at afterConnectMultiple (node:net:1715:7)',
  errors: [
    {
      stack: 'Error: connect ECONNREFUSED ::1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED ::1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '::1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    },
    {
      stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED 127.0.0.1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '127.0.0.1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    }
  ],
  code: 'ECONNREFUSED',
  message: '',
  constructor: 'Function<AggregateError>',
  name: 'Caused by: AggregateError',
  toString: 'Function<toString>',
  stacks: []
}
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯
Serialized Error: { errors: [ { stack: 'Error: connect ECONNREFUSED ::1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED ::1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '::1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' }, { stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED 127.0.0.1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' } ], code: 'ECONNREFUSED' }
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/8]⎯

 FAIL  tests/integration/booking-email.test.ts > Integration: Booking lifecycle emails via Mailpit (ISS-103) > prefers the booking row's customer email over order/user lookups
TypeError: fetch failed
 ❯ getMailpitMessages src/modules/email/mailpit.ts:33:15
     31|   const mailpitUrl = process.env.MAILPIT_URL || "http://localhost:8026…
     32|   const query = limit ? `?limit=${encodeURIComponent(limit)}` : "";
     33|   const res = await fetch(`${mailpitUrl}/api/v1/messages${query}`);
       |               ^
     34|   if (!res.ok) return { total: 0, messages: [] };
     35|   return (await res.json()) as {
 ❯ findDelivered tests/integration/booking-email.test.ts:42:17
 ❯ tests/integration/booking-email.test.ts:186:18

{
  stack: 'AggregateError: \n' +
    '    at internalConnectMultiple (node:net:1134:18)\n' +
    '    at afterConnectMultiple (node:net:1715:7)',
  errors: [
    {
      stack: 'Error: connect ECONNREFUSED ::1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED ::1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '::1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    },
    {
      stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED 127.0.0.1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '127.0.0.1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    }
  ],
  code: 'ECONNREFUSED',
  message: '',
  constructor: 'Function<AggregateError>',
  name: 'Caused by: AggregateError',
  toString: 'Function<toString>',
  stacks: []
}
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯
Serialized Error: { errors: [ { stack: 'Error: connect ECONNREFUSED ::1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED ::1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '::1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' }, { stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED 127.0.0.1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' } ], code: 'ECONNREFUSED' }
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/8]⎯

 FAIL  tests/integration/booking-reminders.test.ts > Integration: Booking reminder sweep > stamps and sends 24h and 1h reminders exactly once
AssertionError: expected 0 to be greater than or equal to 3
 ❯ tests/integration/booking-reminders.test.ts:51:19
     49|   it("stamps and sends 24h and 1h reminders exactly once", async () =>…
     50|     const first = await processUpcomingBookingReminders();
     51|     expect(first).toBeGreaterThanOrEqual(3);
       |                   ^
     52|
     53|     const rows = await db

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/8]⎯

 FAIL  tests/integration/email.test.ts > Integration: Transactional Email via Mailpit > delivers an email to local Mailpit HTTP endpoint and confirms receipt
TypeError: fetch failed
 ❯ sendMailpitEmail src/modules/email/mailpit.ts:15:20
     13|   };
     14|
     15|   const response = await fetch(`${mailpitUrl}/api/v1/send`, {
       |                    ^
     16|     method: "POST",
     17|     headers: { "Content-Type": "application/json" },
 ❯ tests/integration/email.test.ts:10:24

{
  stack: 'AggregateError: \n' +
    '    at internalConnectMultiple (node:net:1134:18)\n' +
    '    at afterConnectMultiple (node:net:1715:7)',
  errors: [
    {
      stack: 'Error: connect ECONNREFUSED ::1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED ::1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '::1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    },
    {
      stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n' +
        '    at createConnectionError (node:net:1678:14)\n' +
        '    at afterConnectMultiple (node:net:1708:16)',
      message: 'connect ECONNREFUSED 127.0.0.1:8026',
      errno: -111,
      code: 'ECONNREFUSED',
      syscall: 'connect',
      address: '127.0.0.1',
      port: 8026,
      constructor: 'Function<Error>',
      name: 'Error',
      toString: 'Function<toString>'
    }
  ],
  code: 'ECONNREFUSED',
  message: '',
  constructor: 'Function<AggregateError>',
  name: 'Caused by: AggregateError',
  toString: 'Function<toString>',
  stacks: []
}
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯
Serialized Error: { errors: [ { stack: 'Error: connect ECONNREFUSED ::1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED ::1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '::1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' }, { stack: 'Error: connect ECONNREFUSED 127.0.0.1:8026\n    at createConnectionError (node:net:1678:14)\n    at afterConnectMultiple (node:net:1708:16)', message: 'connect ECONNREFUSED 127.0.0.1:8026', errno: -111, code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1', port: 8026, constructor: 'Function<Error>', name: 'Error', toString: 'Function<toString>' } ], code: 'ECONNREFUSED' }
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[5/8]⎯

 FAIL  tests/integration/worker-route.test.ts > Integration: POST /api/jobs/process Worker Cron Route > drains the deliverables queue via HTTP POST and generates S3 deliverable
AssertionError: expected +0 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 0

 ❯ tests/integration/worker-route.test.ts:81:38
     79|
     80|     const orderDeliverables = await aiDeliverablesService.getOrderDeli…
     81|     expect(orderDeliverables.length).toBe(1);
       |                                      ^
     82|     expect(orderDeliverables[0]?.downloadUrl).toContain(testOrderNumbe…
     83|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[6/8]⎯


 Test Files  7 failed | 32 passed (39)
      Tests  8 failed | 150 passed (158)
   Start at  04:08:58
   Duration  15.79s (transform 924ms, setup 0ms, collect 1.84s, tests 13.39s, environment 1ms, prepare 84ms)

    ❌ Integration Tests Failed
````

## Final production build (exit 0)

Source: `.cache/iss-126/build-final.log`

SHA-256: `e81d6e726f7b25a146b723eb6a5ff237c3b9d08e7761c0afedbc13eb92dec843`

````text
> commerce-starter@0.1.0 build
> next build

   ▲ Next.js 15.5.29

   Creating an optimized production build ...
 ✓ Compiled successfully in 8.9s
   Linting and checking validity of types ...
   Collecting page data ...
   Generating static pages (0/22) ...
   Generating static pages (5/22)
   Generating static pages (10/22)
   Generating static pages (16/22)
 ✓ Generating static pages (22/22)
   Finalizing page optimization ...
   Collecting build traces ...

Route (app)                                                 Size  First Load JS
┌ ○ /_not-found                                            996 B         104 kB
├ ƒ /[locale]                                            3.83 kB         126 kB
├ ƒ /[locale]/about                                        268 B         103 kB
├ ƒ /[locale]/accessibility                              1.01 kB         120 kB
├ ƒ /[locale]/account                                      811 B         107 kB
├ ƒ /[locale]/admin                                        182 B         106 kB
├ ƒ /[locale]/admin/bookings                               268 B         103 kB
├ ƒ /[locale]/admin/compliance                             182 B         106 kB
├ ƒ /[locale]/admin/customers                              268 B         103 kB
├ ƒ /[locale]/admin/customers/[id]                         268 B         103 kB
├ ƒ /[locale]/admin/deliverables                           953 B         104 kB
├ ƒ /[locale]/admin/inventory                            1.85 kB         108 kB
├ ƒ /[locale]/admin/jobs                                   268 B         103 kB
├ ƒ /[locale]/admin/my-calendar                            268 B         103 kB
├ ƒ /[locale]/admin/my-orders                              268 B         103 kB
├ ƒ /[locale]/admin/my-profile                             268 B         103 kB
├ ƒ /[locale]/admin/my-sessions                            268 B         103 kB
├ ƒ /[locale]/admin/newsletter                             268 B         103 kB
├ ƒ /[locale]/admin/newsletter/export                      268 B         103 kB
├ ƒ /[locale]/admin/orders                                 268 B         103 kB
├ ƒ /[locale]/admin/orders/[orderNumber]                   268 B         103 kB
├ ƒ /[locale]/admin/products                               268 B         103 kB
├ ƒ /[locale]/admin/products/[id]/edit                   3.72 kB         106 kB
├ ƒ /[locale]/admin/products/new                           268 B         103 kB
├ ƒ /[locale]/admin/sessions                               708 B         103 kB
├ ƒ /[locale]/admin/settings/legal                       2.26 kB         138 kB
├ ƒ /[locale]/admin/users                                  268 B         103 kB
├ ƒ /[locale]/cart                                       1.85 kB         108 kB
├ ƒ /[locale]/catalog                                    1.21 kB         124 kB
├ ƒ /[locale]/checkout                                     182 B         106 kB
├ ƒ /[locale]/contact                                    1.96 kB         121 kB
├ ƒ /[locale]/cookies                                    1.01 kB         120 kB
├ ƒ /[locale]/faq                                          268 B         103 kB
├ ƒ /[locale]/login                                        182 B         106 kB
├ ƒ /[locale]/orders/[orderNumber]                         783 B         119 kB
├ ƒ /[locale]/owner-setup                                  268 B         103 kB
├ ƒ /[locale]/privacy                                    1.01 kB         120 kB
├ ƒ /[locale]/products/[slug]                            4.31 kB         142 kB
├ ƒ /[locale]/refunds                                    1.01 kB         120 kB
├ ƒ /[locale]/register                                     182 B         106 kB
├ ƒ /[locale]/shipping                                   1.01 kB         120 kB
├ ƒ /[locale]/terms                                      1.01 kB         120 kB
├ ƒ /api/health                                            268 B         103 kB
├ ƒ /api/jobs/process                                      268 B         103 kB
├ ƒ /api/ready                                             268 B         103 kB
├ ƒ /api/v1/account/bookings                               268 B         103 kB
├ ƒ /api/v1/account/bookings/[bookingNumber]/cancel        268 B         103 kB
├ ƒ /api/v1/account/bookings/[bookingNumber]/reschedule    268 B         103 kB
├ ƒ /api/v1/account/deliverables/[id]/download             268 B         103 kB
├ ƒ /api/v1/account/orders                                 268 B         103 kB
├ ƒ /api/v1/account/orders/[orderNumber]                   268 B         103 kB
├ ƒ /api/v1/admin/inventory/[variantId]/adjust             268 B         103 kB
├ ƒ /api/v1/admin/orders                                   268 B         103 kB
├ ƒ /api/v1/admin/orders/[orderNumber]                     268 B         103 kB
├ ƒ /api/v1/admin/orders/[orderNumber]/cancel              268 B         103 kB
├ ƒ /api/v1/admin/orders/[orderNumber]/fulfill             268 B         103 kB
├ ƒ /api/v1/admin/products                                 268 B         103 kB
├ ƒ /api/v1/admin/products/[id]                            268 B         103 kB
├ ƒ /api/v1/admin/products/[id]/prompts                    268 B         103 kB
├ ƒ /api/v1/admin/sessions                                 268 B         103 kB
├ ƒ /api/v1/admin/sessions/[bookingNumber]                 268 B         103 kB
├ ƒ /api/v1/admin/sessions/[bookingNumber]/reassign        268 B         103 kB
├ ƒ /api/v1/auth/login                                     268 B         103 kB
├ ƒ /api/v1/auth/logout                                    268 B         103 kB
├ ƒ /api/v1/auth/me                                        268 B         103 kB
├ ƒ /api/v1/auth/register                                  268 B         103 kB
├ ƒ /api/v1/booking/reserve                                268 B         103 kB
├ ƒ /api/v1/booking/slots                                  268 B         103 kB
├ ƒ /api/v1/cart                                           268 B         103 kB
├ ƒ /api/v1/catalog/products                               268 B         103 kB
├ ƒ /api/v1/catalog/products/[slug]                        268 B         103 kB
├ ƒ /api/v1/checkout                                       268 B         103 kB
├ ƒ /api/v1/contact                                        268 B         103 kB
├ ƒ /api/v1/newsletter                                     268 B         103 kB
├ ƒ /api/webhooks/conekta                                  268 B         103 kB
├ ƒ /api/webhooks/stripe                                   268 B         103 kB
├ ○ /robots.txt                                            268 B         103 kB
├ ƒ /sitemap.xml                                           268 B         103 kB
├ ƒ /spec                                                  268 B         103 kB
└ ƒ /spec/agent                                            268 B         103 kB
+ First Load JS shared by all                             103 kB
  ├ chunks/1255-b84741b894bb9354.js                      46.6 kB
  ├ chunks/4bd1b696-f785427dddbba9fb.js                  54.2 kB
  └ other shared chunks (total)                          1.93 kB


ƒ Middleware                                             53.9 kB

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
````

## Final full browser run (exit 0; 33 pass / 1 theme skip)

Source: `.cache/iss-126/browser-full-final.log`

SHA-256: `9b829f0b3df397ddaca62a042b7d164626e0203ce2687f6b47a01f293a0f9c06`

````text
Running 34 tests using 1 worker

  ✓   1 [chromium] › tests/e2e/admin-inventory.spec.ts:4:3 › Admin Backoffice Inventory Adjustment E2E › authenticates as admin, navigates to inventory, and updates stock level (1.2s)
  ✓   2 [chromium] › tests/e2e/admin-ops.spec.ts:18:3 › Admin ops screens E2E (ISS-117 P2/P3) › admin sees sessions, customers, jobs, deliverables, newsletter (2.1s)
  ✓   3 [chromium] › tests/e2e/admin-ops.spec.ts:58:3 › Admin ops screens E2E (ISS-117 P2/P3) › collaborators are denied every ops screen (1.4s)
  ✓   4 [chromium] › tests/e2e/admin-order-detail.spec.ts:63:3 › Admin order detail E2E › finds, views, fulfills, and cancels an order (1.3s)
  ✓   5 [chromium] › tests/e2e/admin-product-prompts.spec.ts:17:3 › Admin product edit — Prompts tab E2E › renders 5 drafts and supports copy + download (1.3s)
  ✓   6 [chromium] › tests/e2e/admin-product-prompts.spec.ts:66:3 › Admin product edit — Prompts tab E2E › denies collaborators the product edit screens (696ms)
  ✓   7 [chromium] › tests/e2e/admin.spec.ts:4:3 › Admin Backoffice E2E › allows admin to log in and view inventory dashboard (616ms)
  ✓   8 [chromium] › tests/e2e/auth.spec.ts:4:3 › Authentication E2E › allows customer to log in and redirects appropriately (526ms)
  ✓   9 [chromium] › tests/e2e/auth.spec.ts:16:3 › Authentication E2E › rejects unauthorized access to admin dashboard (325ms)
  ✓  10 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:16:3 › Catalog sale pricing & attribute facets (ISS-113) › shows a sale badge on the discounted seeded product card (454ms)
  ✓  11 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:27:3 › Catalog sale pricing & attribute facets (ISS-113) › shows no sale badge on a product without a compare-at price (444ms)
  ✓  12 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:35:3 › Catalog sale pricing & attribute facets (ISS-113) › filters the catalog by public attribute facets (903ms)
  ✓  13 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:51:3 › Catalog sale pricing & attribute facets (ISS-113) › PDP renders the sale block and the attributes spec list (323ms)
  ✓  14 [chromium] › tests/e2e/checkout-consent.spec.ts:3:1 › checkout rejects missing consent even after browser validation is bypassed (824ms)
  ✓  15 [chromium] › tests/e2e/checkout-journey.spec.ts:4:3 › Full Checkout & Order Confirmation E2E › completes end-to-end checkout and lands on order confirmation (973ms)
  ✓  16 [chromium] › tests/e2e/checkout-payment-states.spec.ts:27:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_failed banner and keeps the form retryable (629ms)
  ✓  17 [chromium] › tests/e2e/checkout-payment-states.spec.ts:41:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_pending banner (604ms)
  ✓  18 [chromium] › tests/e2e/checkout-payment-states.spec.ts:51:3 › Checkout payment states (ISS-105 client half) › ignores payment params outside the allowlist (676ms)
  ✓  19 [chromium] › tests/e2e/checkout-payment-states.spec.ts:57:3 › Checkout payment states (ISS-105 client half) › unconfigured checkout lands on confirmation with the not-configured notice (850ms)
  ✓  20 [chromium] › tests/e2e/legal-owner.spec.ts:99:1 › owner edits identity, previews and publishes, and a later draft cannot replace the live publication (4.0s)
  ✓  21 [chromium] › tests/e2e/legal-owner.spec.ts:194:3 › admin session cannot read either owner page or see owner navigation (524ms)
  ✓  22 [chromium] › tests/e2e/legal-owner.spec.ts:194:3 › customer session cannot read either owner page or see owner navigation (622ms)
  ✓  23 [chromium] › tests/e2e/legal-owner.spec.ts:194:3 › collaborator session cannot read either owner page or see owner navigation (535ms)
  ✓  24 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six en documents with explicit draft status and footer links (1.0s)
  ✓  25 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six es-MX documents with explicit draft status and footer links (1.0s)
  ✓  26 [chromium] › tests/e2e/legal-pages.spec.ts:42:3 › Public legal documents (LEG-AC-02–05/11) › preserves cookie preferences after moving the document to server rendering (379ms)
  ✓  27 [chromium] › tests/e2e/seo-metadata.spec.ts:9:3 › SEO metadata, sitemap & robots (ISS-114) › serves /sitemap.xml with locale-prefixed product URLs and lastmod (101ms)
  ✓  28 [chromium] › tests/e2e/seo-metadata.spec.ts:26:3 › SEO metadata, sitemap & robots (ISS-114) › serves /robots.txt with the sensitive-route policy and sitemap reference (108ms)
  ✓  29 [chromium] › tests/e2e/seo-metadata.spec.ts:44:3 › SEO metadata, sitemap & robots (ISS-114) › PDP renders Product+Breadcrumb JSON-LD and OG/Twitter/canonical metadata (349ms)
  ✓  30 [chromium] › tests/e2e/seo-metadata.spec.ts:96:3 › SEO metadata, sitemap & robots (ISS-114) › newsletter submit shows the success state (536ms)
  ✓  31 [chromium] › tests/e2e/storefront.spec.ts:4:3 › Storefront Purchasing Journey & Cart Drawer E2E › navigates landing page, views rich PDP, adds to cart (opening drawer), and visits cart (719ms)
  ✓  32 [chromium] › tests/e2e/storefront.spec.ts:34:3 › Storefront Purchasing Journey & Cart Drawer E2E › renders public institutional & legal pages and submits contact form (1.4s)
  ✓  33 [chromium] › tests/e2e/theme-fallback.spec.ts:4:3 › Theming fallback (no pack active) › renders the default hero, not a slot override (356ms)
  -  34 [chromium] › tests/e2e/theme-override.spec.ts:6:3 › Theming override (THEME_PACKS active) › renders the registered hero slot override

  1 skipped
  33 passed (30.0s)
````

## Final separate theme run (exit 0; 1 pass)

Source: `.cache/iss-126/browser-themed-final.log`

SHA-256: `b6283e695e38977a2b7ef41d8cb62345fec5c19d0bd925d992898cae2e9bb6ef`

````text
Running 1 test using 1 worker

  ✓  1 [chromium] › tests/e2e/theme-override.spec.ts:6:3 › Theming override (THEME_PACKS active) › renders the registered hero slot override (528ms)

  1 passed (1.1s)
````

## Migration safety (exit 0; 9 applied)

Source: `.cache/iss-126/migration-safety.log`

SHA-256: `231f24f85e618b81a92e5aa1c39d1eca460430ec50ecdd8083dc3e6920fb4872`

````text
[PASS] migration-journal (block): 9 journal entries match their SQL + snapshot files
[PASS] migration-phase (block): Every non-legacy migration declares expand or contract
[PASS] migration-destructive-ops (block): No unphased destructive/blocking statements
[PASS] migration-url (warn): Migration URL uses a direct endpoint (localhost/commerce)
[PASS] migration-applied (block): All 9 journaled migrations are applied
Migration safety: passed
````

## Schema drift generation (exit 0; no change)

Source: `.cache/iss-126/drift.log`

SHA-256: `800329a362d14bc1c834b476e8d1818a9c7c1d81585c218087f7f1ba8c6b785a`

````text
> commerce-starter@0.1.0 db:generate
> drizzle-kit generate --name ci-drift-check

No config path provided, using default 'drizzle.config.ts'
Reading config file '/home/user/com/drizzle.config.ts'
29 tables
admin_audit_log 8 columns 0 indexes 1 fks
app_settings 3 columns 0 indexes 0 fks
availability_exceptions 7 columns 0 indexes 1 fks
booking_configs 11 columns 0 indexes 2 fks
bookings 26 columns 0 indexes 5 fks
cart_items 7 columns 2 indexes 2 fks
carts 6 columns 2 indexes 1 fks
categories 9 columns 0 indexes 1 fks
collaborator_availability 7 columns 0 indexes 1 fks
collaborator_profiles 8 columns 0 indexes 1 fks
deliverables 9 columns 0 indexes 2 fks
inventory_levels 5 columns 1 indexes 1 fks
jobs 13 columns 1 indexes 0 fks
legal_document_versions 11 columns 0 indexes 1 fks
legal_documents 15 columns 0 indexes 2 fks
legal_settings 22 columns 0 indexes 1 fks
newsletter_subscribers 5 columns 1 indexes 0 fks
order_addresses 11 columns 1 indexes 1 fks
order_items 10 columns 1 indexes 2 fks
orders 18 columns 2 indexes 2 fks
payments 9 columns 1 indexes 1 fks
processed_webhook_events 6 columns 1 indexes 0 fks
product_images 6 columns 0 indexes 1 fks
product_option_values 7 columns 1 indexes 1 fks
product_options 8 columns 1 indexes 1 fks
product_variants 13 columns 2 indexes 1 fks
products 11 columns 2 indexes 1 fks
sessions 5 columns 1 indexes 1 fks
users 9 columns 0 indexes 0 fks

No schema changes, nothing to migrate 😴
````

## Deliberate snapshot-guard removal (expected exit 1)

Source: `.cache/iss-126/regression-missing-snapshot.log`

SHA-256: `dc667794270e1ae7ab35ef2130e01632948fce3808053f484a131c97d2d2870c`

````text
 RUN  v3.2.7 /home/user/com

 ❯ tests/unit/legal-compliance.test.tsx (26 tests | 1 failed | 25 skipped) 15ms
   ↓ ISS-126 Mexico pack and shared identity validation > adds marked drafts in en and preserves base-only keys
   ↓ ISS-126 Mexico pack and shared identity validation > adds marked drafts in es-MX and preserves base-only keys
   ↓ ISS-126 Mexico pack and shared identity validation > contains the requested privacy, consumer, booking and cookie review topics
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX taxId in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX country in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX postalCode in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX arcoEmail in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX consumerAuthority in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX consumerAuthorityUrl in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > validates RFC, Mexican address, contact and safe HTTP URLs rather than just nonempty strings
   ↓ ISS-126 Mexico pack and shared identity validation > rejects overlong copy, duplicate section IDs and missing explicit review
   ↓ ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {}
   ↓ ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {"acceptTerms":true}
   ↓ ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {"acceptTerms":true,"acceptPrivacy":false}
   ↓ ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {"acceptTerms":"true","acceptPrivacy":"on"}
   ↓ ISS-126 consent, mode and publication rules > strips client versions and resolves current IDs from the active bundle
   ↓ ISS-126 consent, mode and publication rules > fails closed for live unreviewed
   ↓ ISS-126 consent, mode and publication rules > fails closed for live draft
   × ISS-126 consent, mode and publication rules > fails closed for live snapshot 14ms
     → expected [Function] to throw an error
   ↓ ISS-126 consent, mode and publication rules > fails closed for live placeholder
   ↓ ISS-126 consent, mode and publication rules > allows known demo but marks its order versions; missing settings never implies demo
   ↓ ISS-126 consent, mode and publication rules > requires a matching immutable snapshot, not merely a published row
   ↓ ISS-126 dashboard / CLI parity and integration wiring > projects the exact evaluator results for both locales into the dashboard and audit
   ↓ ISS-126 dashboard / CLI parity and integration wiring > does not silently use a local or pooled database
   ↓ ISS-126 dashboard / CLI parity and integration wiring > wires real readiness into audit and pre/post-migration release steps
   ↓ ISS-126 dashboard / CLI parity and integration wiring > renders unchecked required consent controls and safe Mexico identity links

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > fails closed for live snapshot
AssertionError: expected [Function] to throw an error

- Expected:
null

+ Received:
undefined

 ❯ tests/unit/legal-compliance.test.tsx:181:52
    179|       if (scenario === "snapshot") bundle.documents.privacy.publishedS…
    180|       if (scenario === "placeholder") bundle.identity.legalName = "TOD…
    181|       expect(() => resolveCheckoutConsent(bundle)).toThrow("unavailabl…
       |                                                    ^
    182|     },
    183|   );

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 25 skipped (26)
   Start at  03:56:18
   Duration  1.06s (transform 232ms, setup 0ms, collect 701ms, tests 15ms, environment 0ms, prepare 65ms)
````

## Restored snapshot guard (exit 0; 26 then-existing tests)

Source: `.cache/iss-126/regression-restored.log`

SHA-256: `608ada01906c51c9e946131c159c879f76d76ee4f6d0af5792d63c1ed3ae3a1d`

````text
 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/legal-compliance.test.tsx (26 tests) 44ms

 Test Files  1 passed (1)
      Tests  26 passed (26)
   Start at  03:56:20
   Duration  1.07s (transform 213ms, setup 0ms, collect 688ms, tests 44ms, environment 0ms, prepare 142ms)
````

## Unknown-mode tests before fix (expected exit 1; 4 fail)

Source: `.cache/iss-126/regression-unknown-mode-before.log`

SHA-256: `867a8828fad536aaec27a01395be50578803e99ece28d282186ad4e63ea47014`

````text
 RUN  v3.2.7 /home/user/com

 ❯ tests/unit/legal-compliance.test.tsx (30 tests | 4 failed | 26 skipped) 25ms
   ↓ ISS-126 Mexico pack and shared identity validation > adds marked drafts in en and preserves base-only keys
   ↓ ISS-126 Mexico pack and shared identity validation > adds marked drafts in es-MX and preserves base-only keys
   ↓ ISS-126 Mexico pack and shared identity validation > contains the requested privacy, consumer, booking and cookie review topics
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX taxId in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX country in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX postalCode in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX arcoEmail in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX consumerAuthority in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > blocks missing MX consumerAuthorityUrl in the shared evaluator
   ↓ ISS-126 Mexico pack and shared identity validation > validates RFC, Mexican address, contact and safe HTTP URLs rather than just nonempty strings
   ↓ ISS-126 Mexico pack and shared identity validation > rejects overlong copy, duplicate section IDs and missing explicit review
   ↓ ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {}
   ↓ ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {"acceptTerms":true}
   ↓ ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {"acceptTerms":true,"acceptPrivacy":false}
   ↓ ISS-126 consent, mode and publication rules > requires both literal server-validated acceptances: {"acceptTerms":"true","acceptPrivacy":"on"}
   ↓ ISS-126 consent, mode and publication rules > strips client versions and resolves current IDs from the active bundle
   ↓ ISS-126 consent, mode and publication rules > fails closed for live unreviewed
   ↓ ISS-126 consent, mode and publication rules > fails closed for live draft
   ↓ ISS-126 consent, mode and publication rules > fails closed for live snapshot
   ↓ ISS-126 consent, mode and publication rules > fails closed for live placeholder
   ↓ ISS-126 consent, mode and publication rules > allows known demo but marks its order versions; missing settings never implies demo
   × ISS-126 consent, mode and publication rules > blocks an unknown runtime mode ("production"), even with reviewed copy 17ms
     → expected { checks: [ { …(4) }, …(31) ], …(2) } to match object { ready: false, canRelease: false }
(1 matching property omitted from actual)
   × ISS-126 consent, mode and publication rules > blocks an unknown runtime mode (""), even with reviewed copy 3ms
     → expected { checks: [ { …(4) }, …(31) ], …(2) } to match object { ready: false, canRelease: false }
(1 matching property omitted from actual)
   × ISS-126 consent, mode and publication rules > blocks an unknown runtime mode (null), even with reviewed copy 2ms
     → expected { checks: [ { …(4) }, …(31) ], …(2) } to match object { ready: false, canRelease: false }
(1 matching property omitted from actual)
   × ISS-126 consent, mode and publication rules > does not coerce a present settings row with null mode into demo 2ms
     → expected true to be false // Object.is equality
   ↓ ISS-126 consent, mode and publication rules > requires a matching immutable snapshot, not merely a published row
   ↓ ISS-126 dashboard / CLI parity and integration wiring > projects the exact evaluator results for both locales into the dashboard and audit
   ↓ ISS-126 dashboard / CLI parity and integration wiring > does not silently use a local or pooled database
   ↓ ISS-126 dashboard / CLI parity and integration wiring > wires real readiness into audit and pre/post-migration release steps
   ↓ ISS-126 dashboard / CLI parity and integration wiring > renders unchecked required consent controls and safe Mexico identity links

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > blocks an unknown runtime mode ("production"), even with reviewed copy
 FAIL  tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > blocks an unknown runtime mode (""), even with reviewed copy
 FAIL  tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > blocks an unknown runtime mode (null), even with reviewed copy
AssertionError: expected { checks: [ { …(4) }, …(31) ], …(2) } to match object { ready: false, canRelease: false }
(1 matching property omitted from actual)

- Expected
+ Received

  {
-   "canRelease": false,
-   "ready": false,
+   "canRelease": true,
+   "ready": true,
  }

 ❯ tests/unit/legal-compliance.test.tsx:202:40
    200|     const bundle = readyBundle();
    201|     Object.assign(bundle, { mode });
    202|     expect(evaluateCompliance(bundle)).toMatchObject({ ready: false, c…
       |                                        ^
    203|     expect(evaluateCompliance(bundle).checks.find((check) => check.che…
    204|       .toMatchObject({ severity: "block", status: "fail" });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/4]⎯

 FAIL  tests/unit/legal-compliance.test.tsx > ISS-126 consent, mode and publication rules > does not coerce a present settings row with null mode into demo
AssertionError: expected true to be false // Object.is equality

- Expected
+ Received

- false
+ true

 ❯ tests/unit/legal-compliance.test.tsx:211:51
    209|     Object.assign(settings, { complianceMode: null });
    210|     const bundle = buildLegalBundle({ locale: "en", settings, database…
    211|     expect(evaluateCompliance(bundle).canRelease).toBe(false);
       |                                                   ^
    212|   });
    213|   it("requires a matching immutable snapshot, not merely a published r…

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/4]⎯


 Test Files  1 failed (1)
      Tests  4 failed | 26 skipped (30)
   Start at  04:01:11
   Duration  1.09s (transform 227ms, setup 0ms, collect 691ms, tests 25ms, environment 0ms, prepare 73ms)
````

## Unknown-mode tests after fix (exit 0; 30 pass)

Source: `.cache/iss-126/regression-unknown-mode-after.log`

SHA-256: `579f9bc522dc3ecb645768697d0abdd33ec426b9d25f5503bd0cfb295528b04d`

````text
 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 47ms

 Test Files  1 passed (1)
      Tests  30 passed (30)
   Start at  04:01:46
   Duration  1.05s (transform 213ms, setup 0ms, collect 637ms, tests 47ms, environment 0ms, prepare 154ms)
````

## Read-only local database projection (synthetic fixtures only)

Source: `.cache/iss-126/database-evidence.json`

SHA-256: `34cb793532d5667cd467b89229ec789d0f7d99842bff05ccc4e2e64f3e25b1d7`

````json
{
  "columns": [
    {
      "table_name": "legal_settings",
      "column_name": "revision",
      "is_nullable": "NO",
      "column_default": "1"
    },
    {
      "table_name": "orders",
      "column_name": "consent_accepted_at",
      "is_nullable": "YES",
      "column_default": null
    },
    {
      "table_name": "orders",
      "column_name": "privacy_version",
      "is_nullable": "YES",
      "column_default": null
    },
    {
      "table_name": "orders",
      "column_name": "terms_version",
      "is_nullable": "YES",
      "column_default": null
    }
  ],
  "consent": [
    {
      "privacy_version": "demo:base/privacy/en@1",
      "terms_version": "demo:base/terms/en@1",
      "consent_accepted_at": "2026-12-05T04:03:24.997Z"
    },
    {
      "privacy_version": "demo:base/privacy/en@1",
      "terms_version": "demo:base/terms/en@1",
      "consent_accepted_at": "2026-12-05T04:03:22.221Z"
    }
  ],
  "lifecycle": [
    {
      "pack": "mx",
      "document_key": "privacy",
      "locale": "en",
      "status": "draft",
      "current_version": 15,
      "immutable_publications": 3,
      "latest_published_version": 13
    }
  ],
  "audits": [
    {
      "action": "legal.draft",
      "entries": 6,
      "after_has_hash": true,
      "after_has_content": false
    },
    {
      "action": "legal.publish",
      "entries": 3,
      "after_has_hash": true,
      "after_has_content": false
    }
  ]
}
````

## Temporary local browser configuration (not the canonical CI config)

Source: `.cache/iss-126/playwright.config.mjs`

SHA-256: `c3f50b8734a5426dcc0ccb74ac5de4a6166c47409ee8a15fe4049b7cf6eeb3f6`

````js
import { defineConfig, devices } from '@playwright/test';
import chromium from './browser/node_modules/@sparticuz/chromium/build/index.js';
export default defineConfig({
  testDir: '../../tests/e2e',
  outputDir: './browser-results',
  timeout: 60000,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  use: { baseURL: 'http://localhost:3000', screenshot: 'only-on-failure', video: 'off', launchOptions: { executablePath: await chromium.executablePath(), args: ["--no-sandbox", "--no-zygote", "--disable-dev-shm-usage"] } },
});
````

## Negative release-audit fixture (expected FAILED; not a production operation)

Source: `reports/release-audit.md`

SHA-256: `b546c558b0a7cb2433a7b9bb9b23519e0090cc836eaba1867c2d52613541ca25`

````text
# Production Release Audit

- **Timestamp**: 2026-12-05 04:09:06 UTC
- **Commit**: 88715db
- **Mode**: audit-only (verify.sh run separately)

## Verification gates

| Check | Severity | Status | Detail |
|---|---|---|---|
| verify.sh | block | skip | not re-run by the audit; caller asserts the six gates (the release workflow runs them earlier in the same job) |

## Environment contract

| Check | Severity | Status | Detail |
|---|---|---|---|
| database-url | block | pass | production database URL is set |
| public-app-url | block | pass | public URL is https |
| stripe-webhook-secret | block | skip | Stripe is not enabled (STRIPE_SECRET_KEY unset) |
| conekta-webhook-secret | block | skip | Conekta is not enabled (CONEKTA_PRIVATE_KEY unset) |
| cron-secret | block | pass | CRON_SECRET is set |
| maintenance-mode | warn | pass | MAINTENANCE_MODE is off (default) |
| s3-credentials | block | pass | S3 credentials are set |
| smtp-host | block | pass | SMTP_HOST is a production host |
| llm-config | warn | warn | LLM_API_KEY is unset; AI deliverables fall back to deterministic output |
| analytics | warn | warn | No analytics/monitoring key is configured (optional) |

## Security smoke

| Check | Severity | Status | Detail |
|---|---|---|---|
| log-hygiene | block | pass | No console output references secrets |
| openai-boundary | block | pass | OPENAI_* env access stays in llm-config.ts |
| committed-credentials | block | pass | No credential files are tracked |
| localhost-config | block | pass | No localhost service URLs in src/config |

## Migration safety

| Check | Severity | Status | Detail |
|---|---|---|---|
| migration-journal | block | pass | 9 journal entries match their SQL + snapshot files |
| migration-phase | block | pass | Every non-legacy migration declares expand or contract |
| migration-destructive-ops | block | pass | No unphased destructive/blocking statements |
| migration-url | warn | pass | Migration URL uses a direct endpoint (localhost/commerce) |
| migration-applied | block | skip | Database check skipped (--no-db fixture mode) |

## Verification debt

| Check | Severity | Status | Detail |
|---|---|---|---|
| verification-debt | block | pass | No open verification-debt rows |

## Legal compliance

| Check | Severity | Status | Detail |
|---|---|---|---|
| en/legal-database | block | pass | Database available |
| en/legal-settings | block | pass | Mode read from settings |
| en/legal-mode | block | pass | Known compliance mode |
| en/legal-packs | block | pass | All enabled packs registered |
| en/legal-identity | block | fail | Missing/invalid/placeholder fields: legalName, addressLine1, contactEmail |
| en/legal-privacy-publication | block | pass | Requires a published, reviewed immutable database version |
| en/legal-privacy-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail |
| en/legal-privacy-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| en/legal-privacy-copy | block | pass | No draft/placeholder text |
| en/legal-privacy-simplified-publication | block | fail | Requires a published, reviewed immutable database version |
| en/legal-privacy-simplified-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail |
| en/legal-privacy-simplified-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| en/legal-privacy-simplified-copy | block | pass | No draft/placeholder text |
| en/legal-terms-publication | block | pass | Requires a published, reviewed immutable database version |
| en/legal-terms-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, phone |
| en/legal-terms-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| en/legal-terms-copy | block | pass | No draft/placeholder text |
| en/legal-cookies-publication | block | pass | Requires a published, reviewed immutable database version |
| en/legal-cookies-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail |
| en/legal-cookies-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| en/legal-cookies-copy | block | pass | No draft/placeholder text |
| en/legal-shipping-publication | block | pass | Requires a published, reviewed immutable database version |
| en/legal-shipping-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail |
| en/legal-shipping-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| en/legal-shipping-copy | block | pass | No draft/placeholder text |
| en/legal-refunds-publication | block | pass | Requires a published, reviewed immutable database version |
| en/legal-refunds-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail |
| en/legal-refunds-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| en/legal-refunds-copy | block | pass | No draft/placeholder text |
| en/legal-accessibility-publication | block | pass | Requires a published, reviewed immutable database version |
| en/legal-accessibility-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, phone |
| en/legal-accessibility-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| en/legal-accessibility-copy | block | pass | No draft/placeholder text |
| es-MX/legal-database | block | pass | Database available |
| es-MX/legal-settings | block | pass | Mode read from settings |
| es-MX/legal-mode | block | pass | Known compliance mode |
| es-MX/legal-packs | block | pass | All enabled packs registered |
| es-MX/legal-identity | block | fail | Missing/invalid/placeholder fields: legalName, addressLine1, contactEmail |
| es-MX/legal-privacy-publication | block | pass | Requires a published, reviewed immutable database version |
| es-MX/legal-privacy-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail |
| es-MX/legal-privacy-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| es-MX/legal-privacy-copy | block | pass | No draft/placeholder text |
| es-MX/legal-privacy-simplified-publication | block | pass | Requires a published, reviewed immutable database version |
| es-MX/legal-privacy-simplified-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail |
| es-MX/legal-privacy-simplified-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| es-MX/legal-privacy-simplified-copy | block | pass | No draft/placeholder text |
| es-MX/legal-terms-publication | block | pass | Requires a published, reviewed immutable database version |
| es-MX/legal-terms-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, phone |
| es-MX/legal-terms-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| es-MX/legal-terms-copy | block | pass | No draft/placeholder text |
| es-MX/legal-cookies-publication | block | pass | Requires a published, reviewed immutable database version |
| es-MX/legal-cookies-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail |
| es-MX/legal-cookies-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| es-MX/legal-cookies-copy | block | pass | No draft/placeholder text |
| es-MX/legal-shipping-publication | block | pass | Requires a published, reviewed immutable database version |
| es-MX/legal-shipping-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail |
| es-MX/legal-shipping-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| es-MX/legal-shipping-copy | block | pass | No draft/placeholder text |
| es-MX/legal-refunds-publication | block | pass | Requires a published, reviewed immutable database version |
| es-MX/legal-refunds-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail |
| es-MX/legal-refunds-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| es-MX/legal-refunds-copy | block | pass | No draft/placeholder text |
| es-MX/legal-accessibility-publication | block | pass | Requires a published, reviewed immutable database version |
| es-MX/legal-accessibility-identity | block | fail | Missing/placeholder fields: legalName, addressLine1, contactEmail, phone |
| es-MX/legal-accessibility-tokens | block | fail | Unresolved tokens: legalName, address, contactEmail |
| es-MX/legal-accessibility-copy | block | pass | No draft/placeholder text |

## Result

**FAILED** — one or more BLOCK-severity checks failed.
````
