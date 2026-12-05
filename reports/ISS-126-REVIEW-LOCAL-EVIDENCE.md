# ISS-126 / PR #72 — durable review revision command evidence

Companion to [review verification](ISS-126-REVIEW-VERIFICATION.md).
Raw source logs remain in ignored `.cache/iss-126/review/`; SHA256 below is of
the original bytes. The transcript removes ANSI control codes and trailing
line whitespace only. Failures, intentional mutation-test skips, warnings and
expected theme skips are retained. Sandbox clock timestamps are not production
release timestamps. Test counts here are local, never inferred CI counts.

No production DB/secret/release operations are represented by these fixtures.
The four deliberate source mutations were restored before final verification.

## 1. Baseline setup

- Original: `.cache/iss-126/review/baseline-setup.log`
- Exit code: **1**
- Original SHA256: `5bc8f36a8ded72b1f017065fd791c82c5c13c0b5d706f143958e9c658ee85ddd`

````text
Command/context: bash scripts/setup.sh
````

````text
[setup] docker not found
````

## 2. Baseline doctor

- Original: `.cache/iss-126/review/baseline-doctor.log`
- Exit code: **1**
- Original SHA256: `d2de4f553d17b8d5c6b6239b3998526b688ef8df4084bd37ae9054c1e3873709`

````text
Command/context: npm run doctor
````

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
  PASS postgres reachable on host port 5433
  FAIL mailpit not reachable (http://localhost:8026)
  FAIL minio not reachable (http://localhost:9002)
== doctor: application (informational) ==
  SKIP app not running (start with: npm run dev)

doctor: 6 failure(s)
````

## 3. Baseline verification

- Original: `.cache/iss-126/review/baseline-verify.log`
- Exit code: **1**
- Original SHA256: `eef80289e4c7bc2b56d4feda97aa4c01ca15cb44927baa6e125b9421ba18c2ae`

````text
Command/context: npm run verify
````

````text

> commerce-starter@0.1.0 verify
> bash scripts/verify.sh

==========================================================
  COMMERCE STARTER - UNIVERSAL VERIFICATION GATEKEEPER
==========================================================
Timestamp: 2026-12-05 05:00:13 UTC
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

 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 52ms
 ✓ tests/unit/i18n.test.ts (4 tests) 29ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 23ms
 ✓ tests/unit/pricing.test.ts (7 tests) 59ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 13ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 13ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 12ms
 ✓ tests/unit/release-audit-checks.test.ts (23 tests) 7ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 11ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 8ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 6ms
 ✓ tests/unit/seo.test.ts (18 tests) 5ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 7ms
 ✓ tests/unit/sync-issue-plans.test.ts (11 tests) 3ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 4ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 2ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 3ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 4ms
 ✓ tests/unit/totp.test.ts (4 tests) 3ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 4ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 2ms
 ✓ tests/unit/payments.test.ts (7 tests) 3ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 2ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 2ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/theming.test.ts (4 tests) 2ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/email.test.ts (1 test) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  50 passed (50)
      Tests  371 passed (371)
   Start at  05:00:20
   Duration  2.66s (transform 850ms, setup 0ms, collect 1.75s, tests 307ms, environment 1ms, prepare 88ms)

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
[BookingService] Failed to send booking_confirmed email for BK-EMAIL-1796446824601: TypeError: fetch failed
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
[BookingService] Failed to send booking_cancelled email for BK-DIRECT-1796446824601: TypeError: fetch failed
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

 ❯ tests/integration/booking-email.test.ts (2 tests | 2 failed) 268ms
   × Integration: Booking lifecycle emails via Mailpit (ISS-103) > delivers confirmed/rescheduled/cancelled emails through the order guest-email fallback 25ms
     → fetch failed
   × Integration: Booking lifecycle emails via Mailpit (ISS-103) > prefers the booking row's customer email over order/user lookups 7ms
     → fetch failed
 ❯ tests/integration/deliverables.test.ts (1 test | 1 failed) 291ms
   × Integration: Digital Deliverables Full Workflow > attaches generated PDF deliverable to order, uploads to MinIO, and provides presigned URL 229ms
     →
 ❯ tests/integration/ai-deliverables.test.ts (1 test | 1 failed) 214ms
   × AI Deliverables Integration & Async Workflow > executes the complete async AI deliverable workflow from job queue to MinIO storage 201ms
     →
 ❯ tests/integration/storage.test.ts (1 test | 1 failed) 119ms
   × Integration: S3-Compatible Object Storage (MinIO) > uploads, inspects, downloads, and deletes an object from local MinIO 119ms
     →
 ❯ tests/integration/worker-route.test.ts (1 test | 1 failed) 161ms
   × Integration: POST /api/jobs/process Worker Cron Route > drains the deliverables queue via HTTP POST and generates S3 deliverable 156ms
     → expected +0 to be 1 // Object.is equality
 ❯ tests/integration/booking-reminders.test.ts (1 test | 1 failed) 15ms
   × Integration: Booking reminder sweep > stamps and sends 24h and 1h reminders exactly once 6ms
     → expected 0 to be greater than or equal to 3
 ❯ tests/integration/email.test.ts (1 test | 1 failed) 2ms
   × Integration: Transactional Email via Mailpit > delivers an email to local Mailpit HTTP endpoint and confirms receipt 2ms
     → fetch failed
 ✓ tests/integration/legal-release.test.ts (6 tests) 7588ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > exits zero for demo drafts and one for the same live fixture, with a report  706ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > blocks missing MX fields, placeholders and unreviewed publications, then passes complete reviewed live data  841ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > returns BLOCK for unreachable DB or missing settings instead of inventing demo mode  638ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > release-audit writes the legal BLOCK section and exits nonzero; existing gates still execute  5300ms
 ✓ tests/integration/release-audit.test.ts (4 tests) 1484ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > env-contract exits 0 on a valid production env and 1 on a missing BLOCK var  371ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > security-smoke exits 1 on a seeded secret log and 0 on a clean tree  396ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > migration-safety fixture exits 1 without an allow-destructive comment and 0 with it  344ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > verification-debt exits 1 with an open row and 0 when empty  371ms
 ✓ tests/integration/headless-api.test.ts (11 tests) 1034ms
 ✓ tests/integration/auth-mfa.test.ts (5 tests) 493ms
 ✓ tests/integration/checkout-consent.test.ts (15 tests) 435ms
 ✓ tests/integration/seeded-users.test.ts (5 tests) 355ms
 ✓ tests/integration/auth.test.ts (5 tests) 243ms
 ✓ tests/integration/auth-session.test.ts (3 tests) 190ms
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

 ✓ tests/integration/catalog.test.ts (5 tests) 196ms
 ✓ tests/integration/legal-admin.test.ts (8 tests) 140ms
stderr | tests/integration/legal-documents.test.ts > Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready
[legal] Database content unavailable; rendering draft defaults

 ✓ tests/integration/legal-documents.test.ts (8 tests) 131ms
 ✓ tests/integration/cart.test.ts (2 tests) 73ms
stderr | tests/integration/payments-checkout.test.ts > Integration: checkout session persistence then webhook update > creates a fresh order after a definitive failure cancels the attempt
[PaymentService] Failed to send order confirmation email for 33b56d6d-90f9-4377-88cf-f7196353aa75: TypeError: fetch failed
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

 ✓ tests/integration/payments-checkout.test.ts (2 tests) 74ms
 ✓ tests/integration/admin-actions.test.ts (20 tests) 73ms
 ✓ tests/integration/product-customizations.test.ts (5 tests) 58ms
stderr | tests/integration/webhooks.test.ts > Integration: Live Webhook HTTP Route Handlers > handles Conekta webhook POST request via live Next.js route handler
[PaymentService] Failed to send order confirmation email for da7ff2d2-2a86-476f-8ca7-e1f453d606f3: TypeError: fetch failed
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

 ✓ tests/integration/webhooks.test.ts (2 tests) 54ms
stderr | tests/integration/payments.test.ts
[PaymentService] Failed to send order confirmation email for 2ce0543a-e327-486f-b166-b4902306a5f2: TypeError: fetch failed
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

stderr | tests/integration/payments.test.ts > Integration: Payment Webhooks & Replay Protection Ledger > processes successful Stripe payment, records payment, updates order to paid, and commits stock
[PaymentService] Failed to send order confirmation email for c859775b-4485-42cf-a62a-df8252bdab81: TypeError: fetch failed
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

 ✓ tests/integration/payments.test.ts (2 tests) 64ms
 ✓ tests/integration/admin-rbac.test.ts (1 test) 49ms
stderr | tests/integration/conekta-webhook-secret.test.ts > Integration: Conekta webhook secret resolution (ISS-122 production parity) > stays fail-closed (400) for a signature from any other secret
[PaymentService] Failed to send order confirmation email for a1cb72a7-ad69-4039-80ce-ea3c3be6c47a: TypeError: fetch failed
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
 ✓ tests/integration/checkout.test.ts (1 test) 28ms
 ✓ tests/integration/booking-engine.test.ts (1 test) 27ms
 ✓ tests/integration/owner-bootstrap.test.ts (5 tests) 25ms
 ✓ tests/integration/collaborators.test.ts (2 tests) 24ms
 ✓ tests/integration/inventory.test.ts (3 tests) 14ms
 ✓ tests/integration/jobs.test.ts (2 tests) 13ms
 ✓ tests/integration/maintenance-mode.test.ts (7 tests) 9ms
 ✓ tests/integration/newsletter.test.ts (5 tests) 8ms
 ✓ tests/integration/post-payment-jobs.test.ts (1 test) 8ms
 ✓ tests/integration/booking-expiry.test.ts (1 test) 6ms
 ✓ tests/integration/db.test.ts (4 tests) 5ms
 ✓ tests/integration/admin-product.test.ts (1 test) 4ms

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
  '$metadata': { attempts: 3, totalRetryDelay: 64 },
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
   Start at  05:00:23
   Duration  16.56s (transform 991ms, setup 0ms, collect 1.93s, tests 14.06s, environment 1ms, prepare 91ms)

    ❌ Integration Tests Failed
````

## 4. First focused run — snapshot comparison fixture failure, subsequently corrected

- Original: `.cache/iss-126/review/focused-first.log`
- Exit code: **1**
- Original SHA256: `f693d671c5a4b432292d39d60f19d2bc2068c597d27fbdb50b431c2d49040b51`

````text
Command/context: Focused review suite (eight files; command in review verification, excluding compliance-rendering.test.tsx)
````

````text

 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/legal-release.test.ts (6 tests) 7955ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > exits zero for demo drafts and one for the same live fixture, with a report  860ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > blocks missing MX fields, placeholders and unreviewed publications, then passes complete reviewed live data  891ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > returns BLOCK for unreachable DB or missing settings instead of inventing demo mode  647ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > release-audit writes the legal BLOCK section and exits nonzero; existing gates still execute  5423ms
 ✓ tests/integration/checkout-consent.test.ts (17 tests) 774ms
 ✓ tests/integration/legal-admin.test.ts (8 tests) 176ms
stderr | tests/integration/legal-documents.test.ts > Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready
[legal] Database content unavailable; rendering draft defaults

stderr | tests/integration/legal-documents.test.ts > Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready
[legal] Database content unavailable; rendering draft defaults

 ✓ tests/integration/legal-documents.test.ts (8 tests) 419ms
   ✓ Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready  322ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 32ms
 ❯ tests/unit/compliance-registry.test.ts (14 tests | 1 failed) 12ms
   ✓ legal registry (LEG-AC-02/07) > contains seven draft templates in en 1ms
   ✓ legal registry (LEG-AC-02/07) > contains seven draft templates in es-MX 1ms
   ✓ legal registry (LEG-AC-02/07) > uses localized, not English fallback, copy for es-MX 0ms
   ✓ legal registry (LEG-AC-02/07) > applies a keyed copy override only to the specified document/pack/locale 0ms
   ✓ legal registry (LEG-AC-02/07) > layers an enabled pack per key while base remains available 0ms
   ✓ legal registry (LEG-AC-02/07) > does not let consumers mutate shared templates 0ms
   ✓ legal registry (LEG-AC-02/07) > rejects unsupported locales and malformed copy overrides 0ms
   ✓ active legal document selection > uses DB content in demo mode, with a banner even when published 0ms
   ✓ active legal document selection > does not expose a live draft without published history 0ms
   × active legal document selection > serves the latest published snapshot while a newer draft is being edited 6ms
     → expected true to be false // Object.is equality
   ✓ active legal document selection > uses visible draft fallback for archived stored content 0ms
   ✓ active legal document selection > uses visible draft fallback for malformed stored content 0ms
   ✓ active legal document selection > never selects a row from another locale or an inactive pack 0ms
   ✓ active legal document selection > derives consent IDs from active versions, including the default fallback 1ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 10ms
 ✓ tests/integration/legal-bootstrap.test.ts (3 tests) 2193ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008  737ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS  1187ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/unit/compliance-registry.test.ts > active legal document selection > serves the latest published snapshot while a newer draft is being edited
AssertionError: expected true to be false // Object.is equality

- Expected
+ Received

- false
+ true

 ❯ tests/unit/compliance-registry.test.ts:128:64
    126|     expect(bundle.documents.privacy.title).toBe("Published v2");
    127|     expect(bundle.documents.privacy.updatedAt).toBe("2026-11-20T11:00:…
    128|     expect(needsDraftBanner(bundle, bundle.documents.privacy)).toBe(fa…
       |                                                                ^
    129|     expect(getCurrentLegalVersions(bundle).privacy).toBe("base/privacy…
    130|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 7 passed (8)
      Tests  1 failed | 94 passed (95)
   Start at  05:06:34
   Duration  12.95s (transform 580ms, setup 0ms, collect 970ms, tests 11.57s, environment 0ms, prepare 151ms)
````

## 5. First universal verification — obsolete bare-published rendering fixture, subsequently corrected

- Original: `.cache/iss-126/review/verify-fixture-failure.log`
- Exit code: **1**
- Original SHA256: `1483a5f8e2303eded6ff6d92f8730e181998d174f94dd9994da0e59806a010ad`

````text
Command/context: npm run verify
````

````text

> commerce-starter@0.1.0 verify
> bash scripts/verify.sh

==========================================================
  COMMERCE STARTER - UNIVERSAL VERIFICATION GATEKEEPER
==========================================================
Timestamp: 2026-12-05 05:19:42 UTC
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

 ✓ tests/unit/legal-review.test.tsx (9 tests) 33ms
 ✓ tests/unit/pricing.test.ts (7 tests) 16ms
 ✓ tests/unit/i18n.test.ts (4 tests) 30ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 8ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 36ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 22ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 13ms
 ❯ tests/unit/compliance-rendering.test.tsx (5 tests | 1 failed) 25ms
   ✓ safe public legal rendering (LEG-AC-04/05/07/11) > shows the banner for code fallback in demo mode 2ms
   ✓ safe public legal rendering (LEG-AC-04/05/07/11) > shows the banner for code fallback in live mode 2ms
   × safe public legal rendering (LEG-AC-04/05/07/11) > hides the banner only for a live published database version 18ms
     → expected '<div data-testid="legal-document" dat…' not to contain 'data-testid="legal-draft-banner"'
   ✓ safe public legal rendering (LEG-AC-04/05/07/11) > escapes stored markup and identity instead of evaluating HTML 2ms
   ✓ safe public legal rendering (LEG-AC-04/05/07/11) > keeps the warning even when a screen pack replaces the document layout 1ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 12ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 11ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 7ms
 ✓ tests/unit/release-audit-checks.test.ts (23 tests) 8ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 6ms
 ✓ tests/unit/seo.test.ts (18 tests) 6ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 3ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 3ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/sync-issue-plans.test.ts (11 tests) 3ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 3ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 3ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 2ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 2ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 3ms
 ✓ tests/unit/theming.test.ts (4 tests) 2ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 2ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 2ms
 ✓ tests/unit/email.test.ts (1 test) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 2ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 2ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/unit/compliance-rendering.test.tsx > safe public legal rendering (LEG-AC-04/05/07/11) > hides the banner only for a live published database version
AssertionError: expected '<div data-testid="legal-document" dat…' not to contain 'data-testid="legal-draft-banner"'

Expected: "data-testid="legal-draft-banner""
Received: "<div data-testid="legal-document" data-legal-key="privacy" data-legal-pack="base" data-legal-source="database"><aside role="note" data-testid="legal-draft-banner" class="mx-auto mt-8 max-w-5xl rounded-lg border-2 border-amber-600 bg-amber-50 p-5 text-amber-950"><p class="font-bold">DRAFT — REQUIRES LEGAL REVIEW</p><p class="mt-1 text-sm">Review before publishing.</p></aside><div class="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8"><div class="border-b border-zinc-200 pb-8"><p class="text-xs font-semibold uppercase tracking-wider text-zinc-500">Last updated: <time dateTime="2026-11-21T15:25:00.000Z">2026-11-21</time> · Version: <span data-testid="legal-version">base/privacy/en@8</span></p><h1 class="mt-2 text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">Privacy Policy</h1><p class="mt-3 text-base text-zinc-600">How the merchant handles personal information.</p></div><div class="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-12"><aside class="lg:col-span-4"><div class="sticky top-24 rounded-xl border border-zinc-200 bg-zinc-50 p-5"><h2 class="text-xs font-bold uppercase tracking-wider text-zinc-900">On this page</h2><ul class="mt-3 space-y-2 text-sm"><li><a href="#notice" class="text-zinc-600 hover:text-zinc-900 hover:underline">Reviewed</a></li></ul></div></aside><div class="lg:col-span-8 space-y-8"><section id="notice" class="scroll-mt-24"><h2 class="text-xl font-bold text-zinc-900">Reviewed</h2><p class="mt-3 whitespace-pre-line text-sm leading-relaxed text-zinc-600">Reviewed policy.</p></section></div></div></div></div>"

 ❯ tests/unit/compliance-rendering.test.tsx:52:26
     50|         <LegalDocumentView bundle={bundle} documentKey="privacy" label…
     51|       );
     52|     expect(render()).not.toContain('data-testid="legal-draft-banner"');
       |                          ^
     53|     expect(render()).toContain('dateTime="2026-11-21T15:25:00.000Z"');
     54|     expect(render()).toContain("base/privacy/en@8");

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 50 passed (51)
      Tests  1 failed | 379 passed (380)
   Start at  05:19:53
   Duration  2.68s (transform 854ms, setup 0ms, collect 1.75s, tests 294ms, environment 1ms, prepare 94ms)

    ❌ Unit Tests Failed
````

## 6. Bootstrap regression deliberately reintroduced

- Original: `.cache/iss-126/review/regression-bootstrap.log`
- Exit code: **1**
- Original SHA256: `c3ba2fb1e03ccc8361132eb7da0b995fa683651235643a95f89a51280963f00f`

````text
Command/context: npx vitest run tests/integration/legal-bootstrap.test.ts -t 'passes complete preflight'
````

````text

 RUN  v3.2.7 /home/user/com

stderr | tests/integration/legal-bootstrap.test.ts > ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008
[legal] Database content unavailable; rendering draft defaults

 ❯ tests/integration/legal-bootstrap.test.ts (3 tests | 1 failed | 2 skipped) 970ms
   × ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008 765ms
     → [{"name":"env-contract","severity":"block","status":"pass","detail":"production env contract passed"},{"name":"migration-url","severity":"block","status":"pass","detail":"direct migration URL configured"},{"name":"schema-drift","severity":"block","status":"pass","detail":"db:generate produced no drift"},{"name":"migration-phase","severity":"block","status":"pass","detail":"every non-legacy migration declares a phase"},{"name":"pending-contract","severity":"block","status":"pass","detail":"no pending contract migrations"},{"name":"verification-debt","severity":"block","status":"pass","detail":"No open verification-debt rows"},{"severity":"block","status":"fail","detail":"Draft fallback: database unavailable","name":"en/legal-database"},{"severity":"block","status":"fail","detail":"Mode unknown: initialize legal settings","name":"en/legal-settings"},{"severity":"warn","status":"pass","detail":"Known compliance mode","name":"en/legal-mode"},{"severity":"warn","status":"pass","detail":"All enabled packs registered","name":"en/legal-packs"},{"severity":"warn","status":"fail","detail":"Missing/invalid/placeholder fields: legalName, addressLine1, contactEmail, tradeName, phone, privacyEmail","name":"en/legal-identity"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-privacy-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"en/legal-privacy-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, privacyEmail, contactEmail","name":"en/legal-privacy-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-privacy-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-privacy-simplified-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"en/legal-privacy-simplified-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, privacyEmail","name":"en/legal-privacy-simplified-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-privacy-simplified-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-terms-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, phone","name":"en/legal-terms-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, contactEmail, phone","name":"en/legal-terms-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-terms-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-cookies-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"en/legal-cookies-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, privacyEmail","name":"en/legal-cookies-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-cookies-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-shipping-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail","name":"en/legal-shipping-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, contactEmail","name":"en/legal-shipping-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-shipping-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-refunds-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail","name":"en/legal-refunds-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: contactEmail, legalName, address","name":"en/legal-refunds-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-refunds-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-accessibility-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, phone","name":"en/legal-accessibility-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, contactEmail, phone, address","name":"en/legal-accessibility-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-accessibility-copy"},{"severity":"block","status":"fail","detail":"Draft fallback: database unavailable","name":"es-MX/legal-database"},{"severity":"block","status":"fail","detail":"Mode unknown: initialize legal settings","name":"es-MX/legal-settings"},{"severity":"warn","status":"pass","detail":"Known compliance mode","name":"es-MX/legal-mode"},{"severity":"warn","status":"pass","detail":"All enabled packs registered","name":"es-MX/legal-packs"},{"severity":"warn","status":"fail","detail":"Missing/invalid/placeholder fields: legalName, addressLine1, contactEmail, tradeName, phone, privacyEmail","name":"es-MX/legal-identity"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-privacy-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"es-MX/legal-privacy-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, privacyEmail, contactEmail","name":"es-MX/legal-privacy-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-privacy-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-privacy-simplified-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"es-MX/legal-privacy-simplified-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, privacyEmail","name":"es-MX/legal-privacy-simplified-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-privacy-simplified-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-terms-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, phone","name":"es-MX/legal-terms-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, contactEmail, phone","name":"es-MX/legal-terms-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-terms-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-cookies-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"es-MX/legal-cookies-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, privacyEmail","name":"es-MX/legal-cookies-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-cookies-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-shipping-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail","name":"es-MX/legal-shipping-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, contactEmail","name":"es-MX/legal-shipping-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-shipping-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-refunds-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail","name":"es-MX/legal-refunds-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: contactEmail, legalName, address","name":"es-MX/legal-refunds-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-refunds-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-accessibility-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, phone","name":"es-MX/legal-accessibility-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, contactEmail, phone, address","name":"es-MX/legal-accessibility-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-accessibility-copy"}]: expected [ { severity: 'block', …(3) }, …(61) ] to deeply equal []
   ↓ ISS-126 review: real 0006 bootstrap before backup/migration > never defers an outage, partial legal schema, or mismatched applied journal
   ↓ ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/integration/legal-bootstrap.test.ts > ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008
AssertionError: [{"name":"env-contract","severity":"block","status":"pass","detail":"production env contract passed"},{"name":"migration-url","severity":"block","status":"pass","detail":"direct migration URL configured"},{"name":"schema-drift","severity":"block","status":"pass","detail":"db:generate produced no drift"},{"name":"migration-phase","severity":"block","status":"pass","detail":"every non-legacy migration declares a phase"},{"name":"pending-contract","severity":"block","status":"pass","detail":"no pending contract migrations"},{"name":"verification-debt","severity":"block","status":"pass","detail":"No open verification-debt rows"},{"severity":"block","status":"fail","detail":"Draft fallback: database unavailable","name":"en/legal-database"},{"severity":"block","status":"fail","detail":"Mode unknown: initialize legal settings","name":"en/legal-settings"},{"severity":"warn","status":"pass","detail":"Known compliance mode","name":"en/legal-mode"},{"severity":"warn","status":"pass","detail":"All enabled packs registered","name":"en/legal-packs"},{"severity":"warn","status":"fail","detail":"Missing/invalid/placeholder fields: legalName, addressLine1, contactEmail, tradeName, phone, privacyEmail","name":"en/legal-identity"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-privacy-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"en/legal-privacy-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, privacyEmail, contactEmail","name":"en/legal-privacy-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-privacy-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-privacy-simplified-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"en/legal-privacy-simplified-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, privacyEmail","name":"en/legal-privacy-simplified-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-privacy-simplified-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-terms-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, phone","name":"en/legal-terms-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, contactEmail, phone","name":"en/legal-terms-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-terms-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-cookies-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"en/legal-cookies-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, privacyEmail","name":"en/legal-cookies-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-cookies-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-shipping-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail","name":"en/legal-shipping-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, contactEmail","name":"en/legal-shipping-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-shipping-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-refunds-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail","name":"en/legal-refunds-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: contactEmail, legalName, address","name":"en/legal-refunds-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-refunds-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"en/legal-accessibility-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, phone","name":"en/legal-accessibility-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, contactEmail, phone, address","name":"en/legal-accessibility-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"en/legal-accessibility-copy"},{"severity":"block","status":"fail","detail":"Draft fallback: database unavailable","name":"es-MX/legal-database"},{"severity":"block","status":"fail","detail":"Mode unknown: initialize legal settings","name":"es-MX/legal-settings"},{"severity":"warn","status":"pass","detail":"Known compliance mode","name":"es-MX/legal-mode"},{"severity":"warn","status":"pass","detail":"All enabled packs registered","name":"es-MX/legal-packs"},{"severity":"warn","status":"fail","detail":"Missing/invalid/placeholder fields: legalName, addressLine1, contactEmail, tradeName, phone, privacyEmail","name":"es-MX/legal-identity"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-privacy-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"es-MX/legal-privacy-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, privacyEmail, contactEmail","name":"es-MX/legal-privacy-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-privacy-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-privacy-simplified-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"es-MX/legal-privacy-simplified-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, privacyEmail","name":"es-MX/legal-privacy-simplified-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-privacy-simplified-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-terms-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, phone","name":"es-MX/legal-terms-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, contactEmail, phone","name":"es-MX/legal-terms-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-terms-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-cookies-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail","name":"es-MX/legal-cookies-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, privacyEmail","name":"es-MX/legal-cookies-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-cookies-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-shipping-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail","name":"es-MX/legal-shipping-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, address, contactEmail","name":"es-MX/legal-shipping-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-shipping-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-refunds-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail","name":"es-MX/legal-refunds-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: contactEmail, legalName, address","name":"es-MX/legal-refunds-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-refunds-copy"},{"severity":"warn","status":"fail","detail":"Requires a published, reviewed immutable database version","name":"es-MX/legal-accessibility-publication"},{"severity":"warn","status":"fail","detail":"Missing/placeholder fields: legalName, addressLine1, contactEmail, phone","name":"es-MX/legal-accessibility-identity"},{"severity":"warn","status":"fail","detail":"Unresolved tokens: legalName, contactEmail, phone, address","name":"es-MX/legal-accessibility-tokens"},{"severity":"warn","status":"fail","detail":"Draft/placeholder text remains","name":"es-MX/legal-accessibility-copy"}]: expected [ { severity: 'block', …(3) }, …(61) ] to deeply equal []

- Expected
+ Received

- []
+ [
+   {
+     "detail": "Draft fallback: database unavailable",
+     "name": "en/legal-database",
+     "severity": "block",
+     "status": "fail",
+   },
+   {
+     "detail": "Mode unknown: initialize legal settings",
+     "name": "en/legal-settings",
+     "severity": "block",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/invalid/placeholder fields: legalName, addressLine1, contactEmail, tradeName, phone, privacyEmail",
+     "name": "en/legal-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "en/legal-privacy-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail",
+     "name": "en/legal-privacy-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, address, privacyEmail, contactEmail",
+     "name": "en/legal-privacy-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "en/legal-privacy-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "en/legal-privacy-simplified-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail",
+     "name": "en/legal-privacy-simplified-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, address, privacyEmail",
+     "name": "en/legal-privacy-simplified-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "en/legal-privacy-simplified-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "en/legal-terms-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, phone",
+     "name": "en/legal-terms-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, address, contactEmail, phone",
+     "name": "en/legal-terms-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "en/legal-terms-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "en/legal-cookies-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail",
+     "name": "en/legal-cookies-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, privacyEmail",
+     "name": "en/legal-cookies-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "en/legal-cookies-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "en/legal-shipping-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail",
+     "name": "en/legal-shipping-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, address, contactEmail",
+     "name": "en/legal-shipping-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "en/legal-shipping-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "en/legal-refunds-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail",
+     "name": "en/legal-refunds-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: contactEmail, legalName, address",
+     "name": "en/legal-refunds-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "en/legal-refunds-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "en/legal-accessibility-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, phone",
+     "name": "en/legal-accessibility-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, contactEmail, phone, address",
+     "name": "en/legal-accessibility-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "en/legal-accessibility-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft fallback: database unavailable",
+     "name": "es-MX/legal-database",
+     "severity": "block",
+     "status": "fail",
+   },
+   {
+     "detail": "Mode unknown: initialize legal settings",
+     "name": "es-MX/legal-settings",
+     "severity": "block",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/invalid/placeholder fields: legalName, addressLine1, contactEmail, tradeName, phone, privacyEmail",
+     "name": "es-MX/legal-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "es-MX/legal-privacy-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail",
+     "name": "es-MX/legal-privacy-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, address, privacyEmail, contactEmail",
+     "name": "es-MX/legal-privacy-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "es-MX/legal-privacy-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "es-MX/legal-privacy-simplified-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail",
+     "name": "es-MX/legal-privacy-simplified-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, address, privacyEmail",
+     "name": "es-MX/legal-privacy-simplified-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "es-MX/legal-privacy-simplified-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "es-MX/legal-terms-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, phone",
+     "name": "es-MX/legal-terms-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, address, contactEmail, phone",
+     "name": "es-MX/legal-terms-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "es-MX/legal-terms-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "es-MX/legal-cookies-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, privacyEmail",
+     "name": "es-MX/legal-cookies-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, privacyEmail",
+     "name": "es-MX/legal-cookies-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "es-MX/legal-cookies-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "es-MX/legal-shipping-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail",
+     "name": "es-MX/legal-shipping-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, address, contactEmail",
+     "name": "es-MX/legal-shipping-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "es-MX/legal-shipping-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "es-MX/legal-refunds-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail",
+     "name": "es-MX/legal-refunds-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: contactEmail, legalName, address",
+     "name": "es-MX/legal-refunds-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "es-MX/legal-refunds-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Requires a published, reviewed immutable database version",
+     "name": "es-MX/legal-accessibility-publication",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Missing/placeholder fields: legalName, addressLine1, contactEmail, phone",
+     "name": "es-MX/legal-accessibility-identity",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Unresolved tokens: legalName, contactEmail, phone, address",
+     "name": "es-MX/legal-accessibility-tokens",
+     "severity": "warn",
+     "status": "fail",
+   },
+   {
+     "detail": "Draft/placeholder text remains",
+     "name": "es-MX/legal-accessibility-copy",
+     "severity": "warn",
+     "status": "fail",
+   },
+ ]

 ❯ tests/integration/legal-bootstrap.test.ts:56:7
     54|       result.checks.filter((check) => check.status === "fail"),
     55|       JSON.stringify(result.checks),
     56|     ).toEqual([]);
       |       ^
     57|     expect(result.ok).toBe(true);
     58|     expect(result.plan).toMatchObject({

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 2 skipped (3)
   Start at  05:18:19
   Duration  2.07s (transform 283ms, setup 0ms, collect 738ms, tests 970ms, environment 0ms, prepare 138ms)
````

## 7. Public proof regression deliberately reintroduced

- Original: `.cache/iss-126/review/regression-public-proof.log`
- Exit code: **1**
- Original SHA256: `3292f623a42233019021151d76e30fbc5206f848da713b02e324a578e9b862e7`

````text
Command/context: npx vitest run tests/unit/legal-review.test.tsx -t 'PR72 live publication integrity'
````

````text

 RUN  v3.2.7 /home/user/com

 ❯ tests/unit/legal-review.test.tsx (9 tests | 4 failed | 3 skipped) 23ms
   × PR72 live publication integrity > shows a marked draft instead of an unproven published row 14ms
     → expected { title: 'Reviewed policy', …(14) } to match object { source: 'fallback', …(2) }
(12 matching properties omitted from actual)
   × PR72 live publication integrity > uses immutable history, warns and blocks when published row copy is changed 2ms
     → expected { …(15) } to match object { title: 'Reviewed policy', …(2) }
(12 matching properties omitted from actual)
   × PR72 live publication integrity > uses immutable history, warns and blocks when published row reviewer is changed 2ms
     → expected { title: 'Reviewed policy', …(14) } to match object { title: 'Reviewed policy', …(2) }
(12 matching properties omitted from actual)
   × PR72 live publication integrity > uses immutable history, warns and blocks when published row date is changed 1ms
     → expected { title: 'Reviewed policy', …(14) } to match object { title: 'Reviewed policy', …(2) }
(12 matching properties omitted from actual)
   ✓ PR72 live publication integrity > never treats unreviewed history as the safe live fallback 1ms
   ✓ PR72 live publication integrity > keeps archive boundaries effective through restore/draft edits until a newer reviewed publication 1ms
   ↓ PR72 operability and consent presentation > keeps statutory disclosure visible with pending values on a cold-start outage or missing settings
   ↓ PR72 operability and consent presentation > renders policy links outside labels with associated checkbox descriptions
   ↓ PR72 operability and consent presentation > always smoke-tests all six public legal routes in both locales and preserves backup ordering

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/unit/legal-review.test.tsx > PR72 live publication integrity > shows a marked draft instead of an unproven published row
AssertionError: expected { title: 'Reviewed policy', …(14) } to match object { source: 'fallback', …(2) }
(12 matching properties omitted from actual)

- Expected
+ Received

  {
-   "publicationMismatch": true,
-   "source": "fallback",
-   "status": "draft",
+   "publicationMismatch": false,
+   "source": "database",
+   "status": "published",
  }

 ❯ tests/unit/legal-review.test.tsx:45:38
     43|   it("shows a marked draft instead of an unproven published row", () =…
     44|     const bundle = buildLegalBundle({ ...input, documents: [row] });
     45|     expect(bundle.documents.privacy).toMatchObject({
       |                                      ^
     46|       source: "fallback",
     47|       status: "draft",

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/4]⎯

 FAIL  tests/unit/legal-review.test.tsx > PR72 live publication integrity > uses immutable history, warns and blocks when published row copy is changed
AssertionError: expected { …(15) } to match object { title: 'Reviewed policy', …(2) }
(12 matching properties omitted from actual)

- Expected
+ Received

  {
-   "publicationMismatch": true,
-   "publishedSnapshot": true,
-   "title": "Reviewed policy",
+   "publicationMismatch": false,
+   "publishedSnapshot": false,
+   "title": "UNREVIEWED DATABASE EDIT",
  }

 ❯ tests/unit/legal-review.test.tsx:65:40
     63|         publishedVersions: [publication],
     64|       });
     65|       expect(bundle.documents.privacy).toMatchObject({
       |                                        ^
     66|         title: "Reviewed policy",
     67|         publishedSnapshot: true,

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/4]⎯

 FAIL  tests/unit/legal-review.test.tsx > PR72 live publication integrity > uses immutable history, warns and blocks when published row reviewer is changed
 FAIL  tests/unit/legal-review.test.tsx > PR72 live publication integrity > uses immutable history, warns and blocks when published row date is changed
AssertionError: expected { title: 'Reviewed policy', …(14) } to match object { title: 'Reviewed policy', …(2) }
(12 matching properties omitted from actual)

- Expected
+ Received

  {
-   "publicationMismatch": true,
-   "publishedSnapshot": true,
+   "publicationMismatch": false,
+   "publishedSnapshot": false,
    "title": "Reviewed policy",
  }

 ❯ tests/unit/legal-review.test.tsx:65:40
     63|         publishedVersions: [publication],
     64|       });
     65|       expect(bundle.documents.privacy).toMatchObject({
       |                                        ^
     66|         title: "Reviewed policy",
     67|         publishedSnapshot: true,

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/4]⎯


 Test Files  1 failed (1)
      Tests  4 failed | 2 passed | 3 skipped (9)
   Start at  05:18:22
   Duration  735ms (transform 228ms, setup 0ms, collect 347ms, tests 23ms, environment 0ms, prepare 72ms)
````

## 8. Archive-boundary regression deliberately reintroduced

- Original: `.cache/iss-126/review/regression-withdrawal-boundary.log`
- Exit code: **1**
- Original SHA256: `ace489bf62fe5f0ad126f0639334a4189ce40dc31eefb10851c3f50fc003f5f4`

````text
Command/context: npx vitest run tests/unit/legal-review.test.tsx -t 'keeps archive boundaries'
````

````text

 RUN  v3.2.7 /home/user/com

 ❯ tests/unit/legal-review.test.tsx (9 tests | 1 failed | 8 skipped) 12ms
   ↓ PR72 live publication integrity > shows a marked draft instead of an unproven published row
   ↓ PR72 live publication integrity > uses immutable history, warns and blocks when published row copy is changed
   ↓ PR72 live publication integrity > uses immutable history, warns and blocks when published row reviewer is changed
   ↓ PR72 live publication integrity > uses immutable history, warns and blocks when published row date is changed
   ↓ PR72 live publication integrity > never treats unreviewed history as the safe live fallback
   × PR72 live publication integrity > keeps archive boundaries effective through restore/draft edits until a newer reviewed publication 10ms
     → expected 'database' to be 'fallback' // Object.is equality
   ↓ PR72 operability and consent presentation > keeps statutory disclosure visible with pending values on a cold-start outage or missing settings
   ↓ PR72 operability and consent presentation > renders policy links outside labels with associated checkbox descriptions
   ↓ PR72 operability and consent presentation > always smoke-tests all six public legal routes in both locales and preserves backup ordering

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/unit/legal-review.test.tsx > PR72 live publication integrity > keeps archive boundaries effective through restore/draft edits until a newer reviewed publication
AssertionError: expected 'database' to be 'fallback' // Object.is equality

Expected: "fallback"
Received: "database"

 ❯ tests/unit/legal-review.test.tsx:116:44
    114|       publishedVersions: [publication, archived],
    115|     });
    116|     expect(draft.documents.privacy.source).toBe("fallback");
       |                                            ^
    117|     const restored = buildLegalBundle({
    118|       ...input,

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 8 skipped (9)
   Start at  05:18:24
   Duration  776ms (transform 263ms, setup 0ms, collect 403ms, tests 12ms, environment 0ms, prepare 158ms)
````

## 9. Settled replay regression deliberately reintroduced

- Original: `.cache/iss-126/review/regression-settled-replay.log`
- Exit code: **1**
- Original SHA256: `60005ff14795f80219a773ada57a2ccceafbad243c02b1d8f3d418be002d1494`

````text
Command/context: npx vitest run tests/integration/checkout-consent.test.ts -t 'handles paid replay'
````

````text

 RUN  v3.2.7 /home/user/com

 ❯ tests/integration/checkout-consent.test.ts (17 tests | 1 failed | 16 skipped) 443ms
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > web action rejects absent/partial consent before cart mutation
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > API rejects invalid consent with 422, even without a cart: {}
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > API rejects invalid consent with 422, even without a cart: {"acceptTerms":true}
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > API rejects invalid consent with 422, even without a cart: {"acceptTerms":true,"acceptPrivacy":false}
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > API rejects invalid consent with 422, even without a cart: {"acceptTerms":"true","acceptPrivacy":"true"}
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > web acceptance writes current locale versions and server time, ignoring forged versions
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > API persists the same consent for product/booking variant 0
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > API persists the same consent for product/booking variant 1
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > live drafts fail closed in both transports without creating an order
   × ISS-126 web/API consent persistence on real PostgreSQL > handles paid replay after legal becomes live-unready without rewriting consent 49ms
     → Reviewed legal documents are unavailable
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > handles cancelled replay after legal becomes live-unready without rewriting consent
   ↓ ISS-126 web/API consent persistence on real PostgreSQL > idempotent order replays never rewrite acceptance; legacy/internal rows remain nullable
   ↓ ISS-126 real-session server action/page boundaries > rejects admin on owner pages and actions, including forged actor fields
   ↓ ISS-126 real-session server action/page boundaries > rejects customer on owner pages and actions, including forged actor fields
   ↓ ISS-126 real-session server action/page boundaries > rejects collaborator on owner pages and actions, including forged actor fields
   ↓ ISS-126 real-session server action/page boundaries > rejects anonymous on owner pages and actions, including forged actor fields
   ↓ ISS-126 real-session server action/page boundaries > owner identity action reads its real session, persists and invalidates legal cache; stale edits are rejected

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/integration/checkout-consent.test.ts > ISS-126 web/API consent persistence on real PostgreSQL > handles paid replay after legal becomes live-unready without rewriting consent
LegalConsentError: Reviewed legal documents are unavailable
 ❯ resolveCheckoutConsent src/modules/compliance/consent.ts:36:11
     34|     !evaluateCompliance(bundle).canRelease
     35|   ) {
     36|     throw new LegalConsentError("legal_unavailable");
       |           ^
     37|   }
     38|   const versions = getCurrentLegalVersions(bundle);
 ❯ createCheckoutSession src/modules/checkout/service.ts:90:3
 ❯ checkoutAction src/app/actions/commerce.ts:131:18
 ❯ tests/integration/checkout-consent.test.ts:273:18

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 16 skipped (17)
   Start at  05:18:25
   Duration  1.43s (transform 407ms, setup 0ms, collect 640ms, tests 443ms, environment 0ms, prepare 158ms)
````

## 10. Mutation command and exit metadata

- Original: `.cache/iss-126/review/regression-results.json`
- Exit code: **0**
- Original SHA256: `d1e285089ba7b7e9ce70ce23e1c4ce02a0539b33ec032e02d8cd61c443172563`

````text
Command/context: Temporary mutations applied/restored in finally; this metadata records the actual subprocess results
````

````text
[
  {
    "probe": "bootstrap",
    "command": "npx vitest run tests/integration/legal-bootstrap.test.ts -t 'passes complete preflight'",
    "exit_code": 1,
    "expected": 1,
    "restored": true
  },
  {
    "probe": "public-proof",
    "command": "npx vitest run tests/unit/legal-review.test.tsx -t 'PR72 live publication integrity'",
    "exit_code": 1,
    "expected": 1,
    "restored": true
  },
  {
    "probe": "withdrawal-boundary",
    "command": "npx vitest run tests/unit/legal-review.test.tsx -t 'keeps archive boundaries'",
    "exit_code": 1,
    "expected": 1,
    "restored": true
  },
  {
    "probe": "settled-replay",
    "command": "npx vitest run tests/integration/checkout-consent.test.ts -t 'handles paid replay'",
    "exit_code": 1,
    "expected": 1,
    "restored": true
  }
]
````

## 11. Empty-document schema regression written before hardening

- Original: `.cache/iss-126/review/regression-empty-history-table.log`
- Exit code: **1**
- Original SHA256: `9e05cce8b5f4caddf4263970f78d415beaa20bd83855f1d1449e7791d4aa269f`

````text
Command/context: npx vitest run tests/integration/legal-bootstrap.test.ts -t 'makes the mandatory post-migration gate decisive'
````

````text

 RUN  v3.2.7 /home/user/com

 ❯ tests/integration/legal-bootstrap.test.ts (3 tests | 1 failed | 2 skipped) 286ms
   ↓ ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008
   ↓ ISS-126 review: real 0006 bootstrap before backup/migration > never defers an outage, partial legal schema, or mismatched applied journal
   × ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS 78ms
     → expected false to be true // Object.is equality

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/integration/legal-bootstrap.test.ts > ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS
AssertionError: expected false to be true // Object.is equality

- Expected
+ Received

- true
+ false

 ❯ tests/integration/legal-bootstrap.test.ts:122:77
    120|     await fixture.client`alter table legal_document_versions rename to…
    121|     try {
    122|       expect(isBlockingFailure(await checkPreflightLegal(root, env, pl…
       |                                                                             ^
    123|       expect(isBlockingFailure(await checkLegalCompliance(env))).toBe(…
    124|     } finally {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 2 skipped (3)
   Start at  05:29:14
   Duration  1.36s (transform 267ms, setup 0ms, collect 703ms, tests 286ms, environment 0ms, prepare 81ms)
````

## 12. Restored final focused suite

- Original: `.cache/iss-126/review/focused-final.log`
- Exit code: **0**
- Original SHA256: `3e317ac2a8f6eee5f77c056d741e8eb8c401a39239baaab3f88f5cf612a82f5e`

````text
Command/context: npx vitest run tests/unit/legal-review.test.tsx tests/unit/legal-compliance.test.tsx tests/unit/compliance-registry.test.ts tests/unit/compliance-rendering.test.tsx tests/integration/legal-bootstrap.test.ts tests/integration/legal-admin.test.ts tests/integration/legal-documents.test.ts tests/integration/checkout-consent.test.ts tests/integration/legal-release.test.ts
````

````text

 RUN  v3.2.7 /home/user/com

stderr | tests/integration/legal-bootstrap.test.ts > ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008
[legal] Database content unavailable; rendering draft defaults

stderr | tests/integration/legal-bootstrap.test.ts > ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS
[legal] Database content unavailable; rendering draft defaults

stderr | tests/integration/legal-bootstrap.test.ts > ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS
[legal] Database content unavailable; rendering draft defaults

 ✓ tests/integration/legal-bootstrap.test.ts (3 tests) 2422ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008  757ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS  1401ms
 ✓ tests/integration/legal-release.test.ts (7 tests) 7246ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > exits zero for demo drafts and one for the same live fixture, with a report  661ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > blocks missing MX fields, placeholders and unreviewed publications, then passes complete reviewed live data  775ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > returns BLOCK for unreachable DB or missing settings instead of inventing demo mode  620ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > release-audit writes the legal BLOCK section and exits nonzero; existing gates still execute  5070ms
 ✓ tests/integration/checkout-consent.test.ts (17 tests) 750ms
stderr | tests/integration/legal-documents.test.ts > Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready
[legal] Database content unavailable; rendering draft defaults

stderr | tests/integration/legal-documents.test.ts > Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready
[legal] Database content unavailable; rendering draft defaults

 ✓ tests/integration/legal-documents.test.ts (8 tests) 414ms
   ✓ Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready  310ms
 ✓ tests/integration/legal-admin.test.ts (9 tests) 194ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 27ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 10ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 9ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 5ms

 Test Files  9 passed (9)
      Tests  102 passed (102)
   Start at  05:29:23
   Duration  12.44s (transform 556ms, setup 0ms, collect 988ms, tests 11.08s, environment 0ms, prepare 89ms)
````

## 13. Final universal verification — unchanged eight infrastructure failures

- Original: `.cache/iss-126/review/verify-final.log`
- Exit code: **1**
- Original SHA256: `5a5e0780c6c8666800ea4eb2dabd4a3bce29c03e35b5a1d3d2711b143aeb292e`

````text
Command/context: npm run verify
````

````text

> commerce-starter@0.1.0 verify
> bash scripts/verify.sh

==========================================================
  COMMERCE STARTER - UNIVERSAL VERIFICATION GATEKEEPER
==========================================================
Timestamp: 2026-12-05 05:30:00 UTC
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

 ✓ tests/unit/i18n.test.ts (4 tests) 34ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 56ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 21ms
 ✓ tests/unit/pricing.test.ts (7 tests) 17ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 14ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 13ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 14ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 13ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 9ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 8ms
 ✓ tests/unit/release-audit-checks.test.ts (23 tests) 9ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 7ms
 ✓ tests/unit/seo.test.ts (18 tests) 5ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 9ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/sync-issue-plans.test.ts (11 tests) 4ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 3ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 2ms
 ✓ tests/unit/email.test.ts (1 test) 2ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 2ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/theming.test.ts (4 tests) 1ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  51 passed (51)
      Tests  380 passed (380)
   Start at  05:30:08
   Duration  2.65s (transform 853ms, setup 0ms, collect 1.74s, tests 283ms, environment 1ms, prepare 90ms)

    ✓ Unit Tests Passed
--> Running Gate 4: Vitest Integration Suite (Live Containers)...

> commerce-starter@0.1.0 test:integration
> vitest run tests/integration


 RUN  v3.2.7 /home/user/com

 ❯ tests/integration/worker-route.test.ts (1 test | 1 failed) 419ms
   × Integration: POST /api/jobs/process Worker Cron Route > drains the deliverables queue via HTTP POST and generates S3 deliverable 389ms
     → expected +0 to be 1 // Object.is equality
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
[BookingService] Failed to send booking_confirmed email for BK-EMAIL-1796448613676: TypeError: fetch failed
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
[BookingService] Failed to send booking_cancelled email for BK-DIRECT-1796448613676: TypeError: fetch failed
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

 ❯ tests/integration/booking-email.test.ts (2 tests | 2 failed) 222ms
   × Integration: Booking lifecycle emails via Mailpit (ISS-103) > delivers confirmed/rescheduled/cancelled emails through the order guest-email fallback 19ms
     → fetch failed
   × Integration: Booking lifecycle emails via Mailpit (ISS-103) > prefers the booking row's customer email over order/user lookups 8ms
     → fetch failed
 ❯ tests/integration/storage.test.ts (1 test | 1 failed) 197ms
   × Integration: S3-Compatible Object Storage (MinIO) > uploads, inspects, downloads, and deletes an object from local MinIO 197ms
     →
 ❯ tests/integration/ai-deliverables.test.ts (1 test | 1 failed) 192ms
   × AI Deliverables Integration & Async Workflow > executes the complete async AI deliverable workflow from job queue to MinIO storage 181ms
     →
 ❯ tests/integration/deliverables.test.ts (1 test | 1 failed) 215ms
   × Integration: Digital Deliverables Full Workflow > attaches generated PDF deliverable to order, uploads to MinIO, and provides presigned URL 168ms
     →
 ❯ tests/integration/booking-reminders.test.ts (1 test | 1 failed) 15ms
   × Integration: Booking reminder sweep > stamps and sends 24h and 1h reminders exactly once 6ms
     → expected 0 to be greater than or equal to 3
 ❯ tests/integration/email.test.ts (1 test | 1 failed) 2ms
   × Integration: Transactional Email via Mailpit > delivers an email to local Mailpit HTTP endpoint and confirms receipt 2ms
     → fetch failed
 ✓ tests/integration/legal-release.test.ts (7 tests) 8057ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > exits zero for demo drafts and one for the same live fixture, with a report  812ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > blocks missing MX fields, placeholders and unreviewed publications, then passes complete reviewed live data  886ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > returns BLOCK for unreachable DB or missing settings instead of inventing demo mode  659ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > release-audit writes the legal BLOCK section and exits nonzero; existing gates still execute  5573ms
stderr | tests/integration/legal-bootstrap.test.ts > ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008
[legal] Database content unavailable; rendering draft defaults

stderr | tests/integration/legal-bootstrap.test.ts > ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS
[legal] Database content unavailable; rendering draft defaults

stderr | tests/integration/legal-bootstrap.test.ts > ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS
[legal] Database content unavailable; rendering draft defaults

 ✓ tests/integration/legal-bootstrap.test.ts (3 tests) 2366ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008  808ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS  1310ms
 ✓ tests/integration/release-audit.test.ts (4 tests) 1605ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > env-contract exits 0 on a valid production env and 1 on a missing BLOCK var  435ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > security-smoke exits 1 on a seeded secret log and 0 on a clean tree  439ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > migration-safety fixture exits 1 without an allow-destructive comment and 0 with it  364ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > verification-debt exits 1 with an open row and 0 when empty  366ms
 ✓ tests/integration/headless-api.test.ts (11 tests) 996ms
 ✓ tests/integration/checkout-consent.test.ts (17 tests) 497ms
 ✓ tests/integration/auth-mfa.test.ts (5 tests) 509ms
stderr | tests/integration/legal-documents.test.ts > Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready
[legal] Database content unavailable; rendering draft defaults

stderr | tests/integration/legal-documents.test.ts > Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready
[legal] Database content unavailable; rendering draft defaults

 ✓ tests/integration/legal-documents.test.ts (8 tests) 383ms
 ✓ tests/integration/seeded-users.test.ts (5 tests) 425ms
 ✓ tests/integration/auth.test.ts (5 tests) 231ms
 ✓ tests/integration/legal-admin.test.ts (9 tests) 204ms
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

 ✓ tests/integration/catalog.test.ts (5 tests) 189ms
 ✓ tests/integration/auth-session.test.ts (3 tests) 204ms
stderr | tests/integration/payments-checkout.test.ts > Integration: checkout session persistence then webhook update > creates a fresh order after a definitive failure cancels the attempt
[PaymentService] Failed to send order confirmation email for 0d179e09-e256-4ea5-909c-4ff1f48208ba: TypeError: fetch failed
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

 ✓ tests/integration/payments-checkout.test.ts (2 tests) 74ms
 ✓ tests/integration/cart.test.ts (2 tests) 82ms
 ✓ tests/integration/admin-actions.test.ts (20 tests) 67ms
 ✓ tests/integration/product-customizations.test.ts (5 tests) 62ms
stderr | tests/integration/payments.test.ts > Integration: Payment Webhooks & Replay Protection Ledger > processes successful Stripe payment, records payment, updates order to paid, and commits stock
[PaymentService] Failed to send order confirmation email for 0fbf395b-a02a-4bf0-afa1-68bc9370033d: TypeError: fetch failed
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

 ✓ tests/integration/payments.test.ts (2 tests) 59ms
 ✓ tests/integration/admin-rbac.test.ts (1 test) 50ms
stderr | tests/integration/webhooks.test.ts > Integration: Live Webhook HTTP Route Handlers > handles Conekta webhook POST request via live Next.js route handler
[PaymentService] Failed to send order confirmation email for 3a46da7f-b2a8-42c5-a4fa-ab4c1db921ab: TypeError: fetch failed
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

 ✓ tests/integration/webhooks.test.ts (2 tests) 47ms
stderr | src/modules/payments/service.ts:259:17
[PaymentService] Failed to send order confirmation email for 8aba7a11-2036-4cdb-8ab3-3026205ccdd7: TypeError: fetch failed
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
[PaymentService] Failed to send order confirmation email for 092e68e3-2392-4874-b3ed-75abb450f009: TypeError: fetch failed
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

 ✓ tests/integration/conekta-webhook-secret.test.ts (2 tests) 46ms
 ✓ tests/integration/owner-governance.test.ts (6 tests) 38ms
 ✓ tests/integration/checkout.test.ts (1 test) 29ms
 ✓ tests/integration/booking-engine.test.ts (1 test) 28ms
 ✓ tests/integration/owner-bootstrap.test.ts (5 tests) 22ms
 ✓ tests/integration/collaborators.test.ts (2 tests) 22ms
 ✓ tests/integration/inventory.test.ts (3 tests) 16ms
 ✓ tests/integration/jobs.test.ts (2 tests) 18ms
 ✓ tests/integration/maintenance-mode.test.ts (7 tests) 13ms
 ✓ tests/integration/newsletter.test.ts (5 tests) 8ms
 ✓ tests/integration/post-payment-jobs.test.ts (1 test) 7ms
 ✓ tests/integration/booking-expiry.test.ts (1 test) 6ms
 ✓ tests/integration/db.test.ts (4 tests) 5ms
 ✓ tests/integration/admin-product.test.ts (1 test) 4ms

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
  '$metadata': { attempts: 3, totalRetryDelay: 49 },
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


 Test Files  7 failed | 33 passed (40)
      Tests  8 failed | 157 passed (165)
   Start at  05:30:12
   Duration  20.35s (transform 1.02s, setup 0ms, collect 2.11s, tests 17.64s, environment 1ms, prepare 88ms)

    ❌ Integration Tests Failed
````

## 14. Generated final verification report — captured before restoring tracked baseline

- Original: `.cache/iss-126/review/verify-final-report.md`
- Exit code: **1**
- Original SHA256: `6cfe387accb04c02c3072205ae1b019824b24f4f15bc30add854f373141c8468`

````text
Command/context: Generated by the preceding npm run verify, not a second execution
````

````text
# Milestone Release & Verification Report

~~~
Platform: Next.js 15 App Router (React 19) + PostgreSQL 16 + Drizzle ORM
Status: see gate results below
~~~

## Verification Summary Table

| Gate | Verification Level | Command | Result |
|---|---|---|---|
| 1. Static Typing | Static | `npm run typecheck` | PASS (0 errors) |
| 2. Code Quality | Static | `npm run lint` | PASS (0 warnings, 0 errors) |
| 3. Unit Tests | Unit | `npm run test:unit` | PASS |
````

## 15. Final separate production build

- Original: `.cache/iss-126/review/build-final.log`
- Exit code: **0**
- Original SHA256: `f8aad46fa09e6b071ffd5aeccbebaa019ec200a1d14d7ec77c3fdedeba9042bc`

````text
Command/context: npm run build
````

````text

> commerce-starter@0.1.0 build
> next build

   ▲ Next.js 15.5.29

   Creating an optimized production build ...
 ✓ Compiled successfully in 8.7s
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

## 16. Repeatability and keyboard consent browser journeys

- Original: `.cache/iss-126/review/browser-review-first.log`
- Exit code: **0**
- Original SHA256: `8edd2502b0097bb47a2b6a03ec835a7399a98241b97d05e22b745595029b9346`

````text
Command/context: LD_LIBRARY_PATH="$PWD/.cache/iss-126/browser/runtime/lib" npx playwright test --config .cache/iss-126/playwright.config.mjs tests/e2e/legal-owner.spec.ts tests/e2e/checkout-consent.spec.ts --repeat-each=2
````

````text

Running 10 tests using 1 worker

  ✓   1 [chromium] › tests/e2e/checkout-consent.spec.ts:3:1 › checkout rejects missing consent even after browser validation is bypassed (1.3s)
  ✓   2 [chromium] › tests/e2e/checkout-consent.spec.ts:3:1 › checkout rejects missing consent even after browser validation is bypassed (1.3s)
  ✓   3 [chromium] › tests/e2e/legal-owner.spec.ts:59:1 › owner reviews, edits, withdraws and restores without silently republishing; shared legal DB stays untouched (6.8s)
  ✓   4 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › admin session cannot read either owner page or see owner navigation (590ms)
  ✓   5 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › customer session cannot read either owner page or see owner navigation (539ms)
  ✓   6 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › collaborator session cannot read either owner page or see owner navigation (596ms)
  ✓   7 [chromium] › tests/e2e/legal-owner.spec.ts:59:1 › owner reviews, edits, withdraws and restores without silently republishing; shared legal DB stays untouched (6.1s)
  ✓   8 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › admin session cannot read either owner page or see owner navigation (595ms)
  ✓   9 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › customer session cannot read either owner page or see owner navigation (570ms)
  ✓  10 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › collaborator session cannot read either owner page or see owner navigation (582ms)

  10 passed (24.4s)
````

## 17. Cold-start unavailable statutory disclosure

- Original: `.cache/iss-126/review/browser-outage.log`
- Exit code: **0**
- Original SHA256: `6bf2d743c85c6fbdd5877e9bab5eda4afad16debf0e98bd33551e07e76046403`

````text
Command/context: LD_LIBRARY_PATH="$PWD/.cache/iss-126/browser/runtime/lib" npx playwright test --config .cache/iss-126/playwright.config.mjs tests/e2e/legal-outage.spec.ts
````

````text

Running 1 test using 1 worker

  ✓  1 [chromium] › tests/e2e/legal-outage.spec.ts:7:1 › cold-start legal settings failure keeps statutory disclosure visible instead of assuming MX is off (1.2s)

  1 passed (3.5s)
````

## 18. Full browser suite

- Original: `.cache/iss-126/review/browser-full-final.log`
- Exit code: **0**
- Original SHA256: `fb4edc65d1bedf1c0cd17de21c406d548bb48d18d6e6af25a1d093439686c4e8`

````text
Command/context: LD_LIBRARY_PATH="$PWD/.cache/iss-126/browser/runtime/lib" npx playwright test --config .cache/iss-126/playwright.config.mjs
````

````text

Running 35 tests using 1 worker

  ✓   1 [chromium] › tests/e2e/admin-inventory.spec.ts:4:3 › Admin Backoffice Inventory Adjustment E2E › authenticates as admin, navigates to inventory, and updates stock level (1.3s)
  ✓   2 [chromium] › tests/e2e/admin-ops.spec.ts:18:3 › Admin ops screens E2E (ISS-117 P2/P3) › admin sees sessions, customers, jobs, deliverables, newsletter (2.3s)
  ✓   3 [chromium] › tests/e2e/admin-ops.spec.ts:58:3 › Admin ops screens E2E (ISS-117 P2/P3) › collaborators are denied every ops screen (1.5s)
  ✓   4 [chromium] › tests/e2e/admin-order-detail.spec.ts:63:3 › Admin order detail E2E › finds, views, fulfills, and cancels an order (1.4s)
  ✓   5 [chromium] › tests/e2e/admin-product-prompts.spec.ts:17:3 › Admin product edit — Prompts tab E2E › renders 5 drafts and supports copy + download (1.5s)
  ✓   6 [chromium] › tests/e2e/admin-product-prompts.spec.ts:66:3 › Admin product edit — Prompts tab E2E › denies collaborators the product edit screens (764ms)
  ✓   7 [chromium] › tests/e2e/admin.spec.ts:4:3 › Admin Backoffice E2E › allows admin to log in and view inventory dashboard (673ms)
  ✓   8 [chromium] › tests/e2e/auth.spec.ts:4:3 › Authentication E2E › allows customer to log in and redirects appropriately (551ms)
  ✓   9 [chromium] › tests/e2e/auth.spec.ts:16:3 › Authentication E2E › rejects unauthorized access to admin dashboard (333ms)
  ✓  10 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:16:3 › Catalog sale pricing & attribute facets (ISS-113) › shows a sale badge on the discounted seeded product card (636ms)
  ✓  11 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:27:3 › Catalog sale pricing & attribute facets (ISS-113) › shows no sale badge on a product without a compare-at price (574ms)
  ✓  12 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:35:3 › Catalog sale pricing & attribute facets (ISS-113) › filters the catalog by public attribute facets (1.1s)
  ✓  13 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:51:3 › Catalog sale pricing & attribute facets (ISS-113) › PDP renders the sale block and the attributes spec list (368ms)
  ✓  14 [chromium] › tests/e2e/checkout-consent.spec.ts:3:1 › checkout rejects missing consent even after browser validation is bypassed (1.3s)
  ✓  15 [chromium] › tests/e2e/checkout-journey.spec.ts:4:3 › Full Checkout & Order Confirmation E2E › completes end-to-end checkout and lands on order confirmation (1.0s)
  ✓  16 [chromium] › tests/e2e/checkout-payment-states.spec.ts:27:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_failed banner and keeps the form retryable (595ms)
  ✓  17 [chromium] › tests/e2e/checkout-payment-states.spec.ts:41:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_pending banner (611ms)
  ✓  18 [chromium] › tests/e2e/checkout-payment-states.spec.ts:51:3 › Checkout payment states (ISS-105 client half) › ignores payment params outside the allowlist (612ms)
  ✓  19 [chromium] › tests/e2e/checkout-payment-states.spec.ts:57:3 › Checkout payment states (ISS-105 client half) › unconfigured checkout lands on confirmation with the not-configured notice (877ms)
  ✓  20 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six en documents with explicit draft status and footer links (1.1s)
  ✓  21 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six es-MX documents with explicit draft status and footer links (1.1s)
  ✓  22 [chromium] › tests/e2e/legal-pages.spec.ts:42:3 › Public legal documents (LEG-AC-02–05/11) › preserves cookie preferences after moving the document to server rendering (497ms)
  ✓  23 [chromium] › tests/e2e/seo-metadata.spec.ts:9:3 › SEO metadata, sitemap & robots (ISS-114) › serves /sitemap.xml with locale-prefixed product URLs and lastmod (103ms)
  ✓  24 [chromium] › tests/e2e/seo-metadata.spec.ts:26:3 › SEO metadata, sitemap & robots (ISS-114) › serves /robots.txt with the sensitive-route policy and sitemap reference (115ms)
  ✓  25 [chromium] › tests/e2e/seo-metadata.spec.ts:44:3 › SEO metadata, sitemap & robots (ISS-114) › PDP renders Product+Breadcrumb JSON-LD and OG/Twitter/canonical metadata (351ms)
  ✓  26 [chromium] › tests/e2e/seo-metadata.spec.ts:96:3 › SEO metadata, sitemap & robots (ISS-114) › newsletter submit shows the success state (492ms)
  ✓  27 [chromium] › tests/e2e/storefront.spec.ts:4:3 › Storefront Purchasing Journey & Cart Drawer E2E › navigates landing page, views rich PDP, adds to cart (opening drawer), and visits cart (779ms)
  ✓  28 [chromium] › tests/e2e/storefront.spec.ts:34:3 › Storefront Purchasing Journey & Cart Drawer E2E › renders public institutional & legal pages and submits contact form (1.6s)
  ✓  29 [chromium] › tests/e2e/theme-fallback.spec.ts:4:3 › Theming fallback (no pack active) › renders the default hero, not a slot override (371ms)
  -  30 [chromium] › tests/e2e/theme-override.spec.ts:6:3 › Theming override (THEME_PACKS active) › renders the registered hero slot override
  ✓  31 [chromium] › tests/e2e/legal-outage.spec.ts:7:1 › cold-start legal settings failure keeps statutory disclosure visible instead of assuming MX is off (1.2s)
  ✓  32 [chromium] › tests/e2e/legal-owner.spec.ts:59:1 › owner reviews, edits, withdraws and restores without silently republishing; shared legal DB stays untouched (6.6s)
  ✓  33 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › admin session cannot read either owner page or see owner navigation (546ms)
  ✓  34 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › customer session cannot read either owner page or see owner navigation (541ms)
  ✓  35 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › collaborator session cannot read either owner page or see owner navigation (497ms)

  1 skipped
  34 passed (39.5s)
````

## 19. Separate theme browser

- Original: `.cache/iss-126/review/browser-themed-final.log`
- Exit code: **0**
- Original SHA256: `525c3c38d46c7b8a9515928fea556ca2c4faf932940d6b8c4b807fe98c899c66`

````text
Command/context: LD_LIBRARY_PATH="$PWD/.cache/iss-126/browser/runtime/lib" THEME_PACKS=atelier-sample npx playwright test --config .cache/iss-126/playwright.config.mjs tests/e2e/theme-override.spec.ts
````

````text

Running 1 test using 1 worker

  ✓  1 [chromium] › tests/e2e/theme-override.spec.ts:6:3 › Theming override (THEME_PACKS active) › renders the registered hero slot override (534ms)

  1 passed (1.2s)
````

## 20. Migration safety — direct local URL

- Original: `.cache/iss-126/review/migration-safety.log`
- Exit code: **0**
- Original SHA256: `231f24f85e618b81a92e5aa1c39d1eca460430ec50ecdd8083dc3e6920fb4872`

````text
Command/context: npx tsx scripts/check-migration-safety.ts (DATABASE_URL_UNPOOLED resolved with migrationDatabaseUrl, guarded localhost-only)
````

````text
[PASS] migration-journal (block): 9 journal entries match their SQL + snapshot files
[PASS] migration-phase (block): Every non-legacy migration declares expand or contract
[PASS] migration-destructive-ops (block): No unphased destructive/blocking statements
[PASS] migration-url (warn): Migration URL uses a direct endpoint (localhost/commerce)
[PASS] migration-applied (block): All 9 journaled migrations are applied
Migration safety: passed
````

## 21. Schema drift and byte equality

- Original: `.cache/iss-126/review/drift.log`
- Exit code: **0**
- Original SHA256: `788b6fbf84478dd921673c872e5231f20a64450711fba7e6516bc6ca792c5c51`

````text
Command/context: npm run db:generate -- --name ci-drift-check; compare every Drizzle file SHA256 before/after
````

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

Drizzle files byte-identical before/after: True
````

## 22. Drizzle before/after SHA256 projections

- Original: `.cache/iss-126/review/drizzle-hashes.json`
- Exit code: **0**
- Original SHA256: `9ee11d3976f552544e9218762d732f98dfe8783550dd58f1028673d7b896c185`

````text
Command/context: Read-only file hash capture surrounding the preceding generation command
````

````text
{
  "before": {
    "drizzle/0000_nervous_sally_floyd.sql": "dd6a6f3c291c1c645a8ad1a0c8e138d82fb09b420953ce21ef4c338a0aec29ea",
    "drizzle/0001_tearful_hellcat.sql": "8431c3782e726c2dc6b31577e3a7e1b6e31acc917cc4139e8021af531744d5fe",
    "drizzle/0002_lush_scrambler.sql": "33f943ef440dfb8cfab4f88a1e3409a63b30e3ba6cdc1d93e31397cac43091f6",
    "drizzle/0003_minor_micromax.sql": "efb6f1720057047f9f1b81f9268bc54d5a8cddcdf001d10633b77c3264ec47a7",
    "drizzle/0004_legal_alex_power.sql": "37ee9ca22027066fda83862cef24f3590d026444e8e1ce6a1fe2afc8c6210f1a",
    "drizzle/0005_stormy_loa.sql": "833693e634c1285fc66536bfa13b05a733725d7b7a6d4ace7fd7389fc1f6e27f",
    "drizzle/0006_owner_governance.sql": "0d495112ffb75802324abac5b4ee297099cd42bf99a64489fb8c8fa826753ad8",
    "drizzle/0007_legal_documents.sql": "ed3934d82e514ae63f30eee92801ffd2fb57629a78ddafb4221dd8b13ae14120",
    "drizzle/0008_legal_owner_consent.sql": "96b1696144a2634d45948e450d5a159c7b841ae0fe386b7e54ed95accbb2f2cc",
    "drizzle/meta/0000_snapshot.json": "3f1a14ad4c605eaa8f989f0b6aabe091df24a02111286a7aa6cb3fbc1016fc73",
    "drizzle/meta/0001_snapshot.json": "780238d30bfd4faefff5c19524a4bd293001758ba525cb091664b68dfe06582a",
    "drizzle/meta/0002_snapshot.json": "4aca7d6897697b123c3933869f67507909f61546cfdf7dc77a1ff450df6955c0",
    "drizzle/meta/0003_snapshot.json": "160ec6a6172fb667faf872cb1c75c81b656924720937d2a6c49d4fc3659c9370",
    "drizzle/meta/0004_snapshot.json": "21aae8566047ea63b83cf596e6946849a7dc3b1cd328a134ebe3b60d5d06863a",
    "drizzle/meta/0005_snapshot.json": "119acd7346ff372e55af298781f0423c193020ce33eaf78c9c3d598f6597488c",
    "drizzle/meta/0006_snapshot.json": "fe21f251ebe733706f933820f81de190b1e54a0437dd6a92a24c2eaccb6303fc",
    "drizzle/meta/0007_snapshot.json": "b7e860964bf40cb5017362e8be0c35e61d996af4acd3c9ccd9904861e648dd67",
    "drizzle/meta/0008_snapshot.json": "466131008982fe8cd9b249f96fbca179d117d87c5172b4224319172510b5f7d6",
    "drizzle/meta/_journal.json": "1225c8d1900dc1ef97d66cf09f15a55c7910acaf4b7ac908c53f9092d244e990"
  },
  "after": {
    "drizzle/0000_nervous_sally_floyd.sql": "dd6a6f3c291c1c645a8ad1a0c8e138d82fb09b420953ce21ef4c338a0aec29ea",
    "drizzle/0001_tearful_hellcat.sql": "8431c3782e726c2dc6b31577e3a7e1b6e31acc917cc4139e8021af531744d5fe",
    "drizzle/0002_lush_scrambler.sql": "33f943ef440dfb8cfab4f88a1e3409a63b30e3ba6cdc1d93e31397cac43091f6",
    "drizzle/0003_minor_micromax.sql": "efb6f1720057047f9f1b81f9268bc54d5a8cddcdf001d10633b77c3264ec47a7",
    "drizzle/0004_legal_alex_power.sql": "37ee9ca22027066fda83862cef24f3590d026444e8e1ce6a1fe2afc8c6210f1a",
    "drizzle/0005_stormy_loa.sql": "833693e634c1285fc66536bfa13b05a733725d7b7a6d4ace7fd7389fc1f6e27f",
    "drizzle/0006_owner_governance.sql": "0d495112ffb75802324abac5b4ee297099cd42bf99a64489fb8c8fa826753ad8",
    "drizzle/0007_legal_documents.sql": "ed3934d82e514ae63f30eee92801ffd2fb57629a78ddafb4221dd8b13ae14120",
    "drizzle/0008_legal_owner_consent.sql": "96b1696144a2634d45948e450d5a159c7b841ae0fe386b7e54ed95accbb2f2cc",
    "drizzle/meta/0000_snapshot.json": "3f1a14ad4c605eaa8f989f0b6aabe091df24a02111286a7aa6cb3fbc1016fc73",
    "drizzle/meta/0001_snapshot.json": "780238d30bfd4faefff5c19524a4bd293001758ba525cb091664b68dfe06582a",
    "drizzle/meta/0002_snapshot.json": "4aca7d6897697b123c3933869f67507909f61546cfdf7dc77a1ff450df6955c0",
    "drizzle/meta/0003_snapshot.json": "160ec6a6172fb667faf872cb1c75c81b656924720937d2a6c49d4fc3659c9370",
    "drizzle/meta/0004_snapshot.json": "21aae8566047ea63b83cf596e6946849a7dc3b1cd328a134ebe3b60d5d06863a",
    "drizzle/meta/0005_snapshot.json": "119acd7346ff372e55af298781f0423c193020ce33eaf78c9c3d598f6597488c",
    "drizzle/meta/0006_snapshot.json": "fe21f251ebe733706f933820f81de190b1e54a0437dd6a92a24c2eaccb6303fc",
    "drizzle/meta/0007_snapshot.json": "b7e860964bf40cb5017362e8be0c35e61d996af4acd3c9ccd9904861e648dd67",
    "drizzle/meta/0008_snapshot.json": "466131008982fe8cd9b249f96fbca179d117d87c5172b4224319172510b5f7d6",
    "drizzle/meta/_journal.json": "1225c8d1900dc1ef97d66cf09f15a55c7910acaf4b7ac908c53f9092d244e990"
  }
}
````

## 23. Read-only fixture cleanup projection

- Original: `.cache/iss-126/review/fixture-cleanup.json`
- Exit code: **0**
- Original SHA256: `517daf2a85a0a500b86b89bdc43a1c05db94e91870243b02e31c74677dc62146`

````text
Command/context: Read-only local SQL: pg_database iss126_test_* count and shared legal table counts; see review verification for scope
````

````text
{
  "remaining_review_fixture_databases": 0,
  "shared_settings_rows": 1,
  "shared_document_rows": 24,
  "shared_immutable_history_rows": 4,
  "note": "Historical shared fixture history remains untouched; isolated browser fixtures assert these shared settings/content/history/audits unchanged during each run."
}
````

## Temporary local browser configuration

Canonical tracked Playwright configuration is unchanged. Chromium 158 is a local
workaround; canonical CI uses its own Playwright-installed browser.

````javascript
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
