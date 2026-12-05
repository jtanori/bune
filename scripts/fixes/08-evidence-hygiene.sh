#!/usr/bin/env bash
# Fix 08 — Release-evidence hygiene (G-EH01..G-EH04, post-merge)
#   * strip ANSI escapes from the committed baseline evidence
#   * add docs/operations/EVIDENCE.md (content standard)
#   * add scripts/check-evidence-hygiene.ts + CI Gate 7
. "$(dirname "$0")/lib.sh"
banner "Fix 08 — Evidence hygiene"

if [ "$APPLY" -eq 1 ]; then
  run_py scripts/fixes/patch-evidence-hygiene.py
else
  run_py scripts/fixes/patch-evidence-hygiene.py --dry-run
fi

section "Verify after --apply"
info "npx tsx scripts/check-evidence-hygiene.ts    # expect 2 PASS lines, exit 0"
info "npx tsc --noEmit"
info "git diff --stat reports/                      # ANSI-only changes"

summary
