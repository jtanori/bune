#!/usr/bin/env bash
# Environment diagnostics. Reports PASS / FAIL / SKIP per check.
# FAIL = required for local development. SKIP = not yet applicable or optional.
set -uo pipefail
cd "$(dirname "$0")/.."

FAILURES=0
pass() { printf '  \033[1;32mPASS\033[0m %s\n' "$*"; }
fail() { printf '  \033[1;31mFAIL\033[0m %s\n' "$*"; FAILURES=$((FAILURES + 1)); }
skip() { printf '  \033[1;33mSKIP\033[0m %s\n' "$*"; }

echo "== doctor: toolchain =="
if command -v node >/dev/null; then
  V="$(node -p "process.versions.node")"
  M="$(node -p "process.versions.node.split('.')[0]")"
  [ "$M" -ge 20 ] && pass "node $V" || fail "node $V (need >= 20)"
else
  fail "node not installed"
fi
command -v npm >/dev/null && pass "npm $(npm -v)" || fail "npm not installed"
command -v docker >/dev/null && pass "docker present" || fail "docker not installed"

echo "== doctor: docker =="
if docker info >/dev/null 2>&1; then
  pass "docker daemon running"
  for svc in db mailpit minio; do
    if docker compose ps --status running --services 2>/dev/null | grep -qx "$svc"; then
      pass "service $svc running"
    else
      fail "service $svc not running (run: docker compose up -d)"
    fi
  done
else
  fail "docker daemon not running"
fi

echo "== doctor: environment =="
[ -f .env.local ] && pass ".env.local exists" || fail ".env.local missing (run scripts/setup.sh)"
if [ -f .env.local ] && grep -q '^DATABASE_URL=.\+#' .env.local 2>/dev/null; then :; fi
if [ -f .env.local ] && grep -qE '^DATABASE_URL=postgres' .env.local; then
  pass "DATABASE_URL set"
else
  fail "DATABASE_URL missing or malformed in .env.local"
fi

echo "== doctor: connectivity =="
if docker compose exec -T db pg_isready -U commerce -d commerce >/dev/null 2>&1; then
  pass "postgres accepting connections"
else
  fail "postgres not accepting connections"
fi
if curl -sf http://localhost:8025/api/v1/info >/dev/null 2>&1; then
  pass "mailpit reachable (http://localhost:8025)"
else
  fail "mailpit not reachable"
fi
if curl -sf http://localhost:9000/minio/health/live >/dev/null 2>&1; then
  pass "minio reachable (http://localhost:9000)"
else
  fail "minio not reachable"
fi

echo "== doctor: application (informational) =="
if curl -sf http://localhost:3000/api/health >/dev/null 2>&1; then
  pass "app responding on :3000"
else
  skip "app not running (start with: npm run dev)"
fi

echo
if [ "$FAILURES" -gt 0 ]; then
  printf '\033[1;31mdoctor: %d failure(s)\033[0m\n' "$FAILURES"
  exit 1
fi
printf '\033[1;32mdoctor: all required checks passed\033[0m\n'
