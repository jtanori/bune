#!/usr/bin/env bash
set -euo pipefail

REPORT_FILE="reports/FINAL_RELEASE_REPORT.md"
mkdir -p reports

echo "=========================================================="
echo "  COMMERCE STARTER - UNIVERSAL VERIFICATION GATEKEEPER"
echo "=========================================================="
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"

# Report Markdown is literal: a backtick in a double-quoted argument would
# execute the command a second time (including database writes and E2E).
log_report() {
  echo "$1" >> "$REPORT_FILE"
}

cat << 'HEADER' > "$REPORT_FILE"
# Milestone Release & Verification Report

~~~
Platform: Next.js 16 App Router (React 19) + PostgreSQL 16 + Drizzle ORM
Status: see gate results below
~~~

## Verification Summary Table

| Gate | Verification Level | Command | Result |
|---|---|---|---|
HEADER

# Gate 1: Typecheck
echo "--> Running Gate 1: TypeScript Strict Typecheck..."
if npm run typecheck; then
  echo "    ✓ Typecheck Passed"
  log_report '| 1. Static Typing | Static | `npm run typecheck` | PASS (0 errors) |'
else
  echo "    ❌ Typecheck Failed"
  exit 1
fi

# Gate 2: Lint
echo "--> Running Gate 2: ESLint..."
if npm run lint; then
  echo "    ✓ Lint Passed"
  log_report '| 2. Code Quality | Static | `npm run lint` | PASS (0 errors) |'
else
  echo "    ❌ Lint Failed"
  exit 1
fi

# Gate 2b: Component catalog freshness (ISS-207 partial wiring; other governance gates remain separate)
echo "--> Running Gate 2b: Component Catalog Freshness..."
if npm run catalog:check; then
  echo "    ✓ Component Catalog Freshness Passed"
  log_report '| 2b. Component Catalog | Static | `npm run catalog:check` | PASS |'
else
  echo "    ❌ Component Catalog Freshness Failed"
  exit 1
fi

# Gate 2c: Design-system static audit + generated CSS freshness (ISS-207)
echo "--> Running Gate 2c: Design-System Audit + Theme CSS Freshness..."
if npm run audit:design-system -- --error && npm run theme:check; then
  echo "    ✓ Design-System Audit Passed"
  log_report '| 2c. Design System | Static | `npm run audit:design-system -- --error` + `npm run theme:check` | PASS |'
else
  echo "    ❌ Design-System Audit Failed"
  exit 1
fi

# Gate 3: Unit Tests
echo "--> Running Gate 3: Vitest Unit Suite..."
if npm run test:unit; then
  echo "    ✓ Unit Tests Passed"
  log_report '| 3. Unit Tests | Unit | `npm run test:unit` | PASS |'
else
  echo "    ❌ Unit Tests Failed"
  exit 1
fi

# Gate 4: Integration Tests
echo "--> Running Gate 4: Vitest Integration Suite..."
if npm run test:integration; then
  echo "    ✓ Integration Tests Passed"
  log_report '| 4. Integration Tests | Integration | `npm run test:integration` | PASS |'
else
  echo "    ❌ Integration Tests Failed"
  exit 1
fi

# Gate 5: Production Build
echo "--> Running Gate 5: Next.js Production Build..."
if npm run build; then
  echo "    ✓ Production Build Passed"
  log_report '| 5. Next.js App Router Build | Operational | `npm run build` | PASS |'
else
  echo "    ❌ Production Build Failed"
  exit 1
fi

# Gate 6: Playwright E2E Tests
echo "--> Running Gate 6: Playwright End-to-End Suite..."
if npx playwright test; then
  echo "    ✓ E2E Tests Passed"
  log_report '| 6. End-to-End Browser Journeys | E2E | `npx playwright test` | PASS |'
else
  echo "    ❌ E2E Tests Failed"
  exit 1
fi

# Gate 6b: Themed override E2E (pays off the theme-override verification debt).
# Both pack kinds run: the slot pack covers the hero override, the screens pack
# covers catalog paging when an override discards the route body.
echo "--> Running Gate 6b: Themed End-to-End Suite (pack-free + slot + screens)..."
if npm run test:e2e:theme:screens; then
  echo "    ✓ Themed E2E Passed"
  log_report '| 6b. Themed Override E2E | E2E | `npm run test:e2e:theme:screens` | PASS |'
else
  echo "    ❌ Themed E2E Failed"
  exit 1
fi

cat << 'FOOTER' >> "$REPORT_FILE"

## Application contracts (record the actual verification environment separately)

- **Database**: PostgreSQL 16 with Drizzle ORM, row-level locking (`SELECT FOR UPDATE`), and durable queue processing (`SKIP LOCKED`).
- **Object Storage**: S3-compatible MinIO adapter with presigned URL download support.
- **Transactional Email**: Local Mailpit HTTP adapter and verification test fixtures; no SMTP delivery claim.
- **Payment Providers**: Stripe & Conekta multi-provider adapter with webhook replay protection ledger (`processed_webhook_events`).
- **AI Deliverables**: Structured OpenAI JSON schema generation with deterministic test fallbacks.
- **Internationalization**: `next-intl` with 100% key and ICU placeholder parity between `en` and `es-MX`.
- **E2E Browser Coverage**: Storefront, Cart, Checkout, Auth, and Admin Backoffice journeys tested in headless Chromium.

~~~
All 9 verification stages (Gates 1, 2, 2b, 2c, 3–6, and 6b) passed. This result alone does not attest to external services or production readiness.
~~~
FOOTER

cp "$REPORT_FILE" reports/latest.md

echo ""
echo "=========================================================="
echo "  🎉 ALL 9 VERIFICATION STAGES PASSED! Verification written to $REPORT_FILE (copied to reports/latest.md)"
echo "=========================================================="
