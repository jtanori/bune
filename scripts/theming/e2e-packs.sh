#!/usr/bin/env bash
# Themed E2E in both pack modes (ISS-190 / #176).
#
# Theme packs are registered from the environment when the server starts
# (`src/themes/activate.ts` reads `THEME_PACKS` at request time), so a default
# production build can serve either kind of pack without a rebuild. Gate 6b and
# `npm run test:e2e:theme` pass THEME_PACKS to `npx playwright test`, but the
# server is started by Playwright's own `webServer` and inherits only the
# environment it was launched with — which is how the screens pack silently
# never ran.
#
# This script starts one `next start` per pack mode with an explicit
# THEME_PACKS, waits for readiness, runs the themed spec against it, and tears
# it down. Both modes are asserted, because they cover disjoint behaviour:
#
#   atelier-sample      slot pack    -> hero slot override
#   editorial-reference screens pack -> catalog paging under an override
#
# Usage: bash scripts/theming/e2e-packs.sh [port]
set -euo pipefail

PORT="${1:-3100}"
BASE_URL="http://localhost:${PORT}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

if [ ! -d .next ]; then
  echo "error: run 'npm run build' first (this script does not build)" >&2
  exit 1
fi

# A server already on the port would be reused for both pack modes, so the
# second run would silently test the first pack's registry and report a
# failure that has nothing to do with the code.
if curl -sf "http://localhost:${PORT}/api/health" > /dev/null 2>&1; then
  echo "error: something is already serving port ${PORT}; stop it first" >&2
  exit 1
fi

status=0

run_pack() {
  local pack="$1"
  echo "--> themed E2E: THEME_PACKS=${pack}"

  # `setsid` puts the server in its own process group: `$!` is npx's pid, and
  # signalling only npx leaves the real `next-server` child holding the port.
  # Without this the second pack's server dies on EADDRINUSE and its tests run
  # against the first pack's registry — a failure that looks like a code bug.
  setsid env THEME_PACKS="$pack" npx next start -p "$PORT" > "/tmp/next-${pack}.log" 2>&1 &
  local server_pid=$!

  # Wait for the server to accept requests rather than sleeping a fixed time.
  local ready=0
  for _ in $(seq 1 60); do
    if curl -sf "${BASE_URL}/api/health" > /dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 0.5
  done

  if [ "$ready" -ne 1 ]; then
    echo "error: server for ${pack} never became ready; see /tmp/next-${pack}.log" >&2
    kill -- -"$server_pid" 2>/dev/null || true
    return 1
  fi

  local rc=0
  THEME_PACKS="$pack" PLAYWRIGHT_TEST_BASE_URL="$BASE_URL" \
    npx playwright test tests/e2e/theme-override.spec.ts || rc=$?

  # Negative pid = the whole group, so the port is actually released before the
  # next pack starts.
  kill -- -"$server_pid" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
  for _ in $(seq 1 40); do
    curl -sf "http://localhost:${PORT}/api/health" > /dev/null 2>&1 || break
    sleep 0.25
  done
  return "$rc"
}

for pack in atelier-sample editorial-reference; do
  if ! run_pack "$pack"; then
    status=1
  fi
done

exit "$status"
