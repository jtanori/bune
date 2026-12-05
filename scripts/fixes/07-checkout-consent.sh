#!/usr/bin/env bash
# Fix 07 — hoist checkout consent resolution (GLOBAL-AUDIT G-C05, post-merge).
. "$(dirname "$0")/lib.sh"
banner "Fix 07 — Checkout consent ordering"

if [ "$APPLY" -eq 1 ]; then
  run_py scripts/fixes/patch-checkout-consent.py
else
  run_py scripts/fixes/patch-checkout-consent.py --dry-run
fi

section "Verify after --apply"
info "npx tsc --noEmit"
info "npx vitest run tests/integration/checkout-consent.test.ts   # needs the docker DB"
info "npx vitest run tests/unit   # replay-planner + checkout plans"

summary
