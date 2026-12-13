#!/usr/bin/env bash
# Environment diagnostics. Reports PASS / FAIL / SKIP per check.
# FAIL = required for local development. SKIP = not yet applicable or optional.
# Port map (docker-compose.yml): db 5434, mailpit 1026/8026, minio 9002/9003.
set -uo pipefail
cd "$(dirname "$0")/.."

FAILURES=0
pass() { printf '  \033[1;32mPASS\033[0m %s\n' "$*"; }
fail() { printf '  \033[1;31mFAIL\033[0m %s\n' "$*"; FAILURES=$((FAILURES + 1)); }
skip() { printf '  \033[1;33mSKIP\033[0m %s\n' "$*"; }

# Show what occupies a host port (used when a check fails, so port conflicts
# name the conflicting process instead of staying mysterious).
port_owner() {
  lsof -nP -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | tail -n +2 || true
}

# True if a TCP connection to host:port succeeds.
tcp_open() {
  (exec 3<>"/dev/tcp/$1/$2") 2>/dev/null
}

echo "== doctor: service setup guidance =="
echo "  Prefer existing local/Docker or provider test services. If unavailable, see docs/guides/SANDBOX-TOOLCHAINS.md."
echo "  This doctor checks Docker/Compose services; it does not certify sandbox stubs."
echo "== doctor: toolchain =="
if command -v node >/dev/null; then
  V="$(node -p "process.versions.node")"
  if node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 20 || (major === 20 && minor >= 9) ? 0 : 1)'; then
    pass "node $V"
  else
    fail "node $V (need >= 20.9.0)"
  fi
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
if [ -f .env.local ]; then
  DBURL="$(grep -E '^DATABASE_URL=' .env.local 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d '\r' | sed 's/[[:space:]]*$//')"
  case "$DBURL" in
    postgres://commerce:commerce@localhost:5434/commerce_bune)
      pass "DATABASE_URL matches the local compose default (localhost:5434)" ;;
    postgres://*@localhost:5432*|postgres://*@127.0.0.1:5432*|postgresql://*@localhost:5432*|postgresql://*@127.0.0.1:5432*)
      fail "DATABASE_URL points at localhost:5432 - that port belongs to another project on this machine (evidence: reports/baseline/port-conflicts.txt); the local compose database listens on 5434" ;;
    *-pooler*|*:6432*|*pgbouncer=true*)
      pass "DATABASE_URL is a pooled runtime endpoint (remote; password not printed)"
      MIGURL="$(grep -E '^DATABASE_URL_UNPOOLED=' .env.local 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d '\r' | sed 's/[[:space:]]*$//')"
      if [ -n "$MIGURL" ]; then
        pass "DATABASE_URL_UNPOOLED is set (migrations use the direct endpoint)"
      else
        skip "DATABASE_URL_UNPOOLED unset - migrations will fall back to DATABASE_URL (pooled)"
      fi ;;
    *neon.tech*)
      pass "DATABASE_URL is a direct Neon endpoint (remote; password not printed)" ;;
    postgres://*|postgresql://*)
      skip "DATABASE_URL is custom - remote, not checked against local ports" ;;
    "")
      fail "DATABASE_URL missing in .env.local" ;;
    *)
      fail "DATABASE_URL malformed in .env.local (expected postgres:// or postgresql://)" ;;
  esac
fi

echo "== doctor: storefront theme (informational) =="
# Describe the deployment selection without printing arbitrary environment values.
PACKS="${THEME_PACKS-}"
if [ -z "${THEME_PACKS+x}" ] && [ -f .env.local ]; then
  PACKS="$(grep -m 1 '^THEME_PACKS=' .env.local | cut -d= -f2- | tr -d '\r')"
fi
case "$PACKS" in
  ""|bune-retail) skip "Bune Lite default; confirm data-theme=bune-retail; product: Admin > Operations > Configuration > Business" ;;
  none) skip "THEME_PACKS=none disables pack overrides, not shared page behavior" ;;
  *) skip "Check THEME_PACKS after restart: Bune runs alone, unknown or conflicting names fall back to config" ;;
esac

skip "Verify both locales: when no product qualifies, the hero and footer should link to the full catalog"

echo "== doctor: headless api =="
if [ -f .env.local ]; then
  CORS_ALLOWED="$(grep -E '^CORS_ALLOWED_ORIGINS=' .env.local 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d '\r' | sed 's/[[:space:]]*$//')"
  case "$CORS_ALLOWED" in
    "") skip "CORS_ALLOWED_ORIGINS empty - no browser CORS headers (server-to-server only)" ;;
    *"*"*) fail "CORS_ALLOWED_ORIGINS must not contain '*'" ;;
    *)
      if printf '%s' "$CORS_ALLOWED" | grep -qE '^https?://[^,[:space:]]+(,https?://[^,[:space:]]+)*$'; then
        pass "CORS_ALLOWED_ORIGINS is an absolute-origin allowlist"
      else
        fail "CORS_ALLOWED_ORIGINS must be comma-separated absolute origins (no spaces/trailing slashes)"
      fi ;;
  esac

  HEADLESS_ONLY="$(grep -E '^HEADLESS_STOREFRONT_ONLY=' .env.local 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d '\r' | sed 's/[[:space:]]*$//')"
  SPEC_PUBLIC="$(grep -E '^SPEC_PUBLIC_ENABLED=' .env.local 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d '\r' | sed 's/[[:space:]]*$//')"
  if [ "$HEADLESS_ONLY" = "true" ]; then
    pass "HEADLESS_STOREFRONT_ONLY=true - admin/API/spec only (storefront 404s)"
    if [ "$SPEC_PUBLIC" = "false" ]; then
      pass "SPEC_PUBLIC_ENABLED=false - /spec requires an admin Bearer token"
    else
      skip "SPEC_PUBLIC_ENABLED is public - recommend setting false in production"
    fi
  else
    pass "storefront + API mode (HEADLESS_STOREFRONT_ONLY is not true)"
  fi
fi

echo "== doctor: legal content =="
skip "legal identity is DB-backed; local: db:migrate then db:seed:legal; production: workflow backup first; check-legal-compliance.ts needs an explicit direct URL"

echo "== doctor: production setup =="
if [ -f .env.production.example ]; then
  pass ".env.production.example present (committed template)"
else
  fail ".env.production.example missing (restore it from git)"
fi
if [ -f .env.production ]; then
  if git ls-files --error-unmatch .env.production >/dev/null 2>&1; then
    fail ".env.production is tracked by git - remove it before pushing"
  else
    pass ".env.production exists and is ignored (values are never printed)"
  fi
  FILLED="$(grep -E '^[A-Z][A-Z0-9_]*=.+' .env.production 2>/dev/null | wc -l | tr -d ' ')"
  TOTAL="$(grep -E '^[A-Z][A-Z0-9_]*=' .env.production 2>/dev/null | wc -l | tr -d ' ')"
  pass "$FILLED/$TOTAL production keys have a value (names only)"
  skip "validate with: npm run env:check -- --file .env.production (names only; the apply-time promotion guard requires an explicit EMAIL_ALLOW_MAILPIT_IN_PRODUCTION)"
else
  skip ".env.production missing - copy .env.production.example and follow docs/operations/DEPLOYMENT.md"
fi

echo "== doctor: connectivity =="
if docker compose exec -T db pg_isready -U commerce -d commerce_bune >/dev/null 2>&1; then
  pass "postgres accepting connections (container)"
else
  fail "postgres not accepting connections (container)"
fi
if tcp_open 127.0.0.1 5434; then
  pass "postgres reachable on host port 5434"
else
  fail "postgres not reachable on host port 5434"
  port_owner 5434
fi
if curl -sf http://localhost:8026/api/v1/info >/dev/null 2>&1; then
  pass "mailpit reachable (http://localhost:8026)"
else
  fail "mailpit not reachable (http://localhost:8026)"
  port_owner 8026
fi
if curl -sf http://localhost:9002/minio/health/live >/dev/null 2>&1; then
  pass "minio reachable (http://localhost:9002)"
  if docker compose ps -a --services 2>/dev/null | grep -qx "minio-init"; then
    MINIO_INIT_STATE="$(docker compose ps -a --format '{{.State}}' minio-init 2>/dev/null | head -n 1 || true)"
    if [ "$MINIO_INIT_STATE" = "exited" ]; then
      pass "minio-init lifecycle setup completed (commerce-deliverables)"
    else
      skip "minio-init state: ${MINIO_INIT_STATE:-unknown} (run: npx tsx scripts/storage/init-imports-lifecycle.ts)"
    fi
  fi
else
  fail "minio not reachable (http://localhost:9002)"
  port_owner 9002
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
