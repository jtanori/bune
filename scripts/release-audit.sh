#!/usr/bin/env bash
# Production release audit (ISS-118).
#
#   bash scripts/release-audit.sh
#
# Runs the six verification gates (unless RELEASE_AUDIT_SKIP_VERIFY=1) plus the
# env-contract, security-smoke, migration-safety, verification-debt, and legal-compliance checks.
# Writes reports/release-audit.md and exits 1 on any BLOCK-severity failure.
set -uo pipefail
cd "$(dirname "$0")/.."

REPORT="reports/release-audit.md"
SKIP_VERIFY="${RELEASE_AUDIT_SKIP_VERIFY:-0}"
# Explicit exemption for the applied-migrations check when the production
# database is not reachable from the runner (see docs/operations/OPERATIONS.md).
SKIP_DB_CHECK="${RELEASE_AUDIT_SKIP_DB_CHECK:-0}"
mkdir -p reports
FAILED=0

cat > "$REPORT" <<EOF
# Production Release Audit

- **Timestamp**: $(date -u '+%Y-%m-%d %H:%M:%S UTC')
- **Commit**: $(git rev-parse --short HEAD 2>/dev/null || echo "unknown")
- **Mode**: $([ "$SKIP_VERIFY" = "1" ] && echo "audit-only (verify.sh run separately)" || echo "full (verify.sh + audit)")

## Verification gates

| Check | Severity | Status | Detail |
|---|---|---|---|
EOF

if [ "$SKIP_VERIFY" = "1" ]; then
  VERIFY_STATUS="${RELEASE_AUDIT_VERIFY_STATUS:-skip}"
  printf '| verify.sh | block | %s | not re-run by the audit; caller asserts the six gates (the release workflow runs them earlier in the same job) |\n' "$VERIFY_STATUS" >> "$REPORT"
else
  echo "== Release audit 1/6: verify.sh =="
  if bash scripts/verify.sh; then
    printf '| verify.sh | block | pass | six gates passed |\n' >> "$REPORT"
  else
    printf '| verify.sh | block | fail | see the gate output above |\n' >> "$REPORT"
    FAILED=1
  fi
fi

run_checker() {
  local title="$1"
  shift
  local script="$1"
  shift
  echo "== Release audit: ${title} =="
  if ! npx tsx "scripts/${script}" --report "$REPORT" "$@"; then
    FAILED=1
  fi
}

run_checker "Environment contract" "check-env-contract.ts"
run_checker "Security smoke" "check-security-smoke.ts"
if [ "$SKIP_DB_CHECK" = "1" ]; then
  # Applied-migrations check exempted (unreachable prod DB); journal consistency
  # and destructive-op scanning still run. See OPERATIONS.md before enabling.
  run_checker "Migration safety" "check-migration-safety.ts" --no-db
else
  run_checker "Migration safety" "check-migration-safety.ts"
fi
run_checker "Verification debt" "check-verification-debt.ts"
# No SKIP_DB exemption for legal: an unknown mode is never inferred as demo.
run_checker "Legal compliance" "check-legal-compliance.ts"

{
  echo ""
  echo "## Result"
  echo ""
  if [ "$FAILED" -eq 0 ]; then
    echo "**PASSED** — no BLOCK-severity failures."
  else
    echo "**FAILED** — one or more BLOCK-severity checks failed."
  fi
} >> "$REPORT"

if [ "$FAILED" -ne 0 ]; then
  echo "Release audit FAILED; see ${REPORT}"
  exit 1
fi

echo "Release audit passed; report written to ${REPORT}"
