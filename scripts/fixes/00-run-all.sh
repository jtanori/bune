#!/usr/bin/env bash
# Run all mechanical fixes from docs/planning/GLOBAL-AUDIT.md §13.
#   bash scripts/fixes/00-run-all.sh --dry-run   # preview
#   bash scripts/fixes/00-run-all.sh --apply     # write
# Stops at the first failing script; each script is independently idempotent.
set -euo pipefail

MODE="${1:---dry-run}"
case "$MODE" in
  --apply|--dry-run) ;;
  *) echo "usage: $0 [--dry-run|--apply]" >&2; exit 2 ;;
esac

DIR="$(cd "$(dirname "$0")" && pwd)"
SCRIPTS=(
  01-ci-hygiene.sh
  02-seo-quickwins.sh
  03-storefront-quickwins.sh
  04-db-indexes.sh
  05-error-boundaries.sh
  06-deploy-config.sh
  07-checkout-consent.sh
  08-evidence-hygiene.sh
)

for script in "${SCRIPTS[@]}"; do
  echo
  echo "============================================================"
  echo "  running scripts/fixes/$script $MODE"
  echo "============================================================"
  bash "$DIR/$script" "$MODE"
done

echo
echo "============================================================"
echo "  all fix scripts completed ($MODE)"
echo "============================================================"
if [ "$MODE" = "--apply" ]; then
  cat <<'NEXT'

Next steps (in order):
  1. npm i -D @vitest/coverage-v8
  2. Add the "Errors" i18n namespace to messages/en.json + messages/es-MX.json
     (see scripts/fixes/05-error-boundaries.sh output)
  3. npx drizzle-kit generate   # expect no changes; 0008 is hand-written
  4. npm run db:migrate && npx tsx scripts/check-migration-safety.ts
  5. npm run verify             # all gates must stay green
  6. Update docs/planning/ISSUES.md rows for: ISS-156..164 (this audit),
     ISS-131..155 (page audits) — then:
        npx tsx scripts/sync-issue-plans.ts --all --dry-run
        npx tsx scripts/sync-issue-plans.ts --all --apply
NEXT
fi
