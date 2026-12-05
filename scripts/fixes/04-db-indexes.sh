#!/usr/bin/env bash
# Fix 04 — Missing indexes on 10 tables (GLOBAL-AUDIT G-D02)
# Additive, expand-phase only: safe to ship without a maintenance window.
. "$(dirname "$0")/lib.sh"
banner "Fix 04 — Database indexes for 10 unindexed tables"

if [ "$APPLY" -eq 1 ]; then
  run_py scripts/fixes/patch-db-indexes.py
else
  run_py scripts/fixes/patch-db-indexes.py --dry-run
fi

section "Verify after --apply"
info "npm run typecheck"
info "npx drizzle-kit generate                       # 0008_*.sql + journal (17 indexes)"
info "sed -i '1i -- migration-phase: expand' drizzle/0008_*.sql   # preflight requires it"
info "npm run build                                  # rebuilds .next → schema-drift check reads it"
info "npm run db:migrate && npx tsx scripts/check-migration-safety.ts"
info "npm run test:integration   # bookings/deliverables/account suites"

section "Note"
info "0008 is additive (expand phase). Rollback is forward — see docs/guides/DATABASE-MIGRATIONS.md."

summary
