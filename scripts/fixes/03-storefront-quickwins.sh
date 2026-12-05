#!/usr/bin/env bash
# Fix 03 — Storefront quick wins (cart totals, i18n, locale redirect)
# Canonical findings: STOREFRONT-AUDIT F-S04 + §2.4 hardcoded strings + §3.5 redirect.
. "$(dirname "$0")/lib.sh"
banner "Fix 03 — Storefront quick wins"

if [ "$APPLY" -eq 1 ]; then
  run_py scripts/fixes/patch-storefront.py
else
  run_py scripts/fixes/patch-storefront.py --dry-run
fi

section "Verify after --apply"
info "npx tsc --noEmit"
info "npm run test:unit   # i18n parity test must stay green (en vs es-MX)"

summary
