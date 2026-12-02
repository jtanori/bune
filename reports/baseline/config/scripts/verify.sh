#!/usr/bin/env bash
# Verification runner. Produces an evidence report in reports/.
# Rules (spec section 11):
#   - a skipped stage is reported as SKIPPED, never as passed
#   - the report records the exact commands so another agent can reproduce them
set -uo pipefail
cd "$(dirname "$0")/.."

mkdir -p reports
STAMP="$(date +%Y%m%d-%H%M%S)"
REPORT="reports/verify-$STAMP.md"
PASS=0; FAILED=0; SKIPPED=0

{
  echo "# Verification Report"
  echo "- Timestamp: $STAMP"
  echo "- Host: $(uname -srm)"
  echo "- Node: $(node -v 2>/dev/null || echo 'n/a')"
} > "$REPORT"

step() {
  local name="$1"; shift
  printf '\033[1;34m[verify]\033[0m %s ... ' "$name"
  {
    echo ""
    echo "## $name"
    echo "- Command: \`$*\`"
    echo '```'
  } >> "$REPORT"
  if "$@" >> "$REPORT" 2>&1; then
    echo '```' >> "$REPORT"; echo "- Result: **PASS**" >> "$REPORT"
    printf '\033[1;32mPASS\033[0m\n'
    PASS=$((PASS + 1))
  else
    echo '```' >> "$REPORT"; echo "- Result: **FAIL**" >> "$REPORT"
    printf '\033[1;31mFAIL\033[0m\n'
    FAILED=$((FAILED + 1))
  fi
}

skip_step() {
  local name="$1"; local reason="$2"
  printf '\033[1;34m[verify]\033[0m %s ... \033[1;33mSKIP\033[0m (%s)\n' "$name" "$reason"
  {
    echo ""
    echo "## $name"
    echo "- Result: **SKIPPED** — $reason"
  } >> "$REPORT"
  SKIPPED=$((SKIPPED + 1))
}

step "typecheck" npm run typecheck
step "lint" npm run lint
step "unit tests" npm run test:unit

if ls tests/integration/*.test.ts >/dev/null 2>&1; then
  step "integration tests" npm run test:integration
else
  skip_step "integration tests" "none authored yet (arrive with database/auth batches)"
fi

if [ -f playwright.config.ts ] && ls tests/e2e/*.spec.ts >/dev/null 2>&1; then
  step "e2e tests" npm run test:e2e
else
  skip_step "e2e tests" "playwright not configured yet (Batch 13)"
fi

{
  echo ""
  echo "## Summary"
  echo "- Passed: $PASS"
  echo "- Failed: $FAILED"
  echo "- Skipped: $SKIPPED (skipped != passed)"
} >> "$REPORT"

ln -sf "$(basename "$REPORT")" reports/latest.md

printf '\n\033[1;34m[verify]\033[0m passed=%d failed=%d skipped=%d\n' "$PASS" "$FAILED" "$SKIPPED"
printf '\033[1;34m[verify]\033[0m report: %s\n' "$REPORT"

[ "$FAILED" -eq 0 ]
