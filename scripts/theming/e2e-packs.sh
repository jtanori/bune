#!/usr/bin/env bash
# Themed E2E in both pack modes and the explicit pack-free rollback (ISS-190 / #176).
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
# it down. The deployment modes cover disjoint behaviour:
#
#   none                rollback     -> fallback, cookie switching and responsive widths
#   atelier-sample      slot pack    -> hero slot override
#   editorial-reference screens pack -> catalog paging under an override
#
# Usage: bash scripts/theming/e2e-packs.sh [port]
set -euo pipefail

PORT="${1:-3100}"
BASE_URL="http://localhost:${PORT}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

# Unlike Playwright's webServer, this script launches Next itself. Use the
# fixture guard before launch: exported E2E_DATABASE_URL or commerce_bune_test,
# never the development DATABASE_URL from the shell or .env.local.
APP_DB="$(node --require tsx/cjs -p 'require("./tests/e2e/helpers/db-target").assertLocalTestDatabase("themed E2E")')"
export E2E_DATABASE_URL="$APP_DB"
export DATABASE_URL="$APP_DB"
export DATABASE_URL_UNPOOLED="$APP_DB"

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

# Portable process-group isolation. `setsid` does not exist on macOS (Darwin
# ships no util-linux), and a bare `cmd &` in a non-interactive shell has no job
# control, so the server would share this script's group and a group kill would
# take the runner down with it.
#
#   setsid      Linux: new session, so its pid is the group id.
#   perl setpgrp, Perl fallback (macOS): setpgrp(0,0) makes the child leader.
#   neither     no isolation available — run the child as-is and warn loudly.
if command -v setsid > /dev/null 2>&1; then
  LAUNCH="setsid"
elif command -v perl > /dev/null 2>&1; then
  LAUNCH="perl"
else
  LAUNCH="plain"
  echo "warning: neither setsid nor perl found; server cleanup uses npx's pid" >&2
fi

# One cleanup path for normal exit, Ctrl-C and SIGTERM, so an interrupted run
# never leaves a detached server holding the port for the next invocation.
ACTIVE_PID=""
cleanup() {
  local code=$?
  if [ -n "$ACTIVE_PID" ]; then
    stop_server
  fi
  exit "$code"
}
trap cleanup EXIT INT TERM

stop_server() {
  [ -n "$ACTIVE_PID" ] || return 0
  # Negative pid = whole group (when it is a group leader), plain pid = the
  # unisolated fallback. Both forms are safe to repeat.
  kill -- -"$ACTIVE_PID" 2>/dev/null || kill "$ACTIVE_PID" 2>/dev/null || true
  wait "$ACTIVE_PID" 2>/dev/null || true
  # Do not hand the next pack a port that still answers.
  local i
  for i in $(seq 1 40); do
    curl -sf "http://localhost:${PORT}/api/health" > /dev/null 2>&1 || break
    sleep 0.25
  done
  if curl -sf "http://localhost:${PORT}/api/health" > /dev/null 2>&1; then
    echo "error: port ${PORT} still answers after teardown; another listener owns it" >&2
    return 1
  fi
  ACTIVE_PID=""
  return 0
}

status=0

run_pack() {
  local pack="$1"
  echo "--> themed E2E: THEME_PACKS=${pack}"

  # `$!` is npx's pid; signalling only npx leaves the real `next-server` child
  # holding the port, and then the second pack's tests silently run against the
  # first pack's registry — a failure that looks like a code bug. LAUNCH puts
  # the server in its own process group so the group can be signalled.
  case "$LAUNCH" in
    setsid)
      setsid env THEME_PACKS="$pack" npx next start -p "$PORT" \
        > "/tmp/next-${pack}.log" 2>&1 &
      ;;
    perl)
      perl -e 'setpgrp(0, 0) or die "setpgrp: $!"; exec @ARGV' env \
        THEME_PACKS="$pack" npx next start -p "$PORT" > "/tmp/next-${pack}.log" 2>&1 &
      ;;
    *)
      env THEME_PACKS="$pack" npx next start -p "$PORT" \
        > "/tmp/next-${pack}.log" 2>&1 &
      ;;
  esac
  ACTIVE_PID=$!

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
    stop_server
    return 1
  fi

  local rc=0
  if [ "$pack" = none ]; then
    THEME_PACKS=none PLAYWRIGHT_TEST_BASE_URL="$BASE_URL" \
      npx playwright test tests/e2e/theme-{fallback,token-contract}.spec.ts tests/e2e/storefront.spec.ts \
      --grep 'Theming fallback|Generated theme token|Default storefront mode|without horizontal overflow' || rc=$?
  else
    THEME_PACKS="$pack" PLAYWRIGHT_TEST_BASE_URL="$BASE_URL" \
      npx playwright test tests/e2e/theme-override.spec.ts || rc=$?
  fi

  # Fail the pack if the port is not actually released: continuing would run
  # the next pack against a stale registry.
  if ! stop_server; then
    return 1
  fi
  return "$rc"
}

for pack in none atelier-sample editorial-reference; do
  if ! run_pack "$pack"; then
    status=1
  fi
done

exit "$status"
