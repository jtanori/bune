#!/usr/bin/env bash
set -euo pipefail

if ! command -v gh >/dev/null 2>&1; then
  echo "Error: GitHub CLI ('gh') is not installed. Issue files are saved locally in docs/planning/issues/."
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "Error: Not authenticated with 'gh'. Run 'gh auth login' first."
  exit 1
fi

echo "Creating Epic EPIC-010 on GitHub..."
gh issue create \
  --title "EPIC-010: Post-Baseline Production Hardening (FUNCTIONAL to FINISHED)" \
  --body-file "docs/planning/epics/EPIC-010-post-baseline-hardening.md"

for issue_file in docs/planning/issues/ISS-10*.md; do
  title=$(head -n 1 "$issue_file" | sed 's/^# //')
  echo "Creating GitHub Issue: $title..."
  gh issue create \
    --title "$title" \
    --body-file "$issue_file"
done

echo "All hardening issues synced to GitHub Issues!"
