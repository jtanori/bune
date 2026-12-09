#!/usr/bin/env bash
# Match the existing Next.js 15 `next lint` default directories while using
# the ESLint CLI, which remains available after Next.js 16 removes `next lint`.
set -euo pipefail
cd "$(dirname "$0")/.."
dirs=()
for dir in app pages components lib src; do
  if [ -d "$dir" ]; then
    dirs+=("$dir")
  fi
done
if [ "${#dirs[@]}" -eq 0 ]; then
  echo "No default application directories found to lint." >&2
  exit 1
fi
exec eslint --ext .js,.mjs,.cjs,.jsx,.ts,.mts,.cts,.tsx "${dirs[@]}" "$@"
