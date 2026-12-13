#!/usr/bin/env bash
# Idempotent, non-destructive local setup. See spec section 7.
# Safety rules: never overwrites .env.local; never migrates a non-local
# database from local setup (that would be a silent destructive operation).
set -euo pipefail
cd "$(dirname "$0")/.."

info() { printf '\033[1;34m[setup]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[setup]\033[0m %s\n' "$*"; }
err()  { printf '\033[1;31m[setup]\033[0m %s\n' "$*" >&2; }

# 1. Tool checks
command -v node >/dev/null || { err "node not found (need >= 20.9.0)"; exit 1; }
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 20 || (major === 20 && minor >= 9) ? 0 : 1)' \
  || { err "node >= 20.9.0 required, found $(node -v)"; exit 1; }
command -v npm >/dev/null || { err "npm not found"; exit 1; }
command -v docker >/dev/null || { err "docker not found; for restricted environments see docs/guides/SANDBOX-TOOLCHAINS.md"; exit 1; }
docker compose version >/dev/null 2>&1 || { err "docker compose plugin missing; see docs/guides/SANDBOX-TOOLCHAINS.md for fallback options"; exit 1; }
info "tools ok (node $(node -v), npm $(npm -v))"

# 2. Environment file - never overwrite an existing one
if [ ! -f .env.local ]; then
  cp .env.example .env.local
  info "created .env.local from .env.example"
else
  info ".env.local exists - leaving untouched"
fi

# 3. Local infrastructure
info "starting local infrastructure (postgres, mailpit, minio)"
if ! docker compose up -d; then
  err "docker compose could not start; if Docker is unavailable see docs/guides/SANDBOX-TOOLCHAINS.md"
  exit 1
fi

# 4. Wait for postgres
info "waiting for postgres"
for i in $(seq 1 30); do
  if docker compose exec -T db pg_isready -U commerce -d commerce_bune >/dev/null 2>&1; then
    info "postgres is ready"
    break
  fi
  [ "$i" = "30" ] && { err "postgres did not become ready in time"; exit 1; }
  sleep 1
done

# 5. Dependencies
info "installing dependencies"
npm install

# 6. Migrations + seeds (arrive in Batch 02)
# Guard: local setup migrates ONLY the local docker database. Any other
# DATABASE_URL is respected but not migrated from here. Migrating a remote
# or foreign database from a local setup script would be a silent
# destructive operation (spec section 7.3).
if ls drizzle/*.sql >/dev/null 2>&1; then
  # Check every URL the migration helper may resolve. A remote runtime or
  # migration URL must never be migrated by this local setup script (ISS-123).
  LOCAL_DB="postgres://commerce:commerce@localhost:5434/commerce_bune"
  LOCAL_DB_OK=1
  for VAR in DATABASE_URL DATABASE_URL_UNPOOLED DIRECT_DATABASE_URL POSTGRES_URL_NON_POOLING; do
    VALUE="$(grep -E "^${VAR}=" .env.local 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d '\r' | sed 's/[[:space:]]*$//')"
    if [ -n "$VALUE" ] && [ "$VALUE" != "$LOCAL_DB" ]; then
      LOCAL_DB_OK=0
    fi
  done

  if [ "$LOCAL_DB_OK" = "1" ]; then
    DB_URL="$LOCAL_DB"
    info "running migrations (local database verified)"
    DATABASE_URL="$DB_URL" DATABASE_URL_UNPOOLED="$DB_URL" npm run db:migrate

    # Never overwrite an existing local database's users/passwords. Seed only a
    # fresh database; preserved fork data stays as it is. A failed count must
    # abort, not be mistaken for an empty database.
    if ! USERS="$(docker compose exec -T db psql -U commerce -d commerce_bune -tAc 'select count(*) from users' 2>/dev/null | tr -d '[:space:]')"; then
      err "could not read the local user count; refusing to seed"
      exit 1
    fi
    case "$USERS" in
      ""|*[!0-9]*)
        err "unexpected local user count '${USERS}'; refusing to seed"
        exit 1
        ;;
    esac

    if [ "$USERS" = "0" ]; then
      info "applying demo seeds (empty database)"
      DATABASE_URL="$DB_URL" DATABASE_URL_UNPOOLED="$DB_URL" npm run db:seed
    else
      info "demo seeds skipped: database already has ${USERS} user(s); existing credentials preserved"
      if ! PRODUCTS="$(docker compose exec -T db psql -U commerce -d commerce_bune -tAc 'select count(*) from products' 2>/dev/null | tr -d '[:space:]')"; then
        PRODUCTS=""
      fi
      if [ "${PRODUCTS:-0}" = "0" ]; then
        warn "catalog is empty; the first demo seed may have been interrupted."
        warn "run 'npm run db:seed' manually only if resetting demo credentials is acceptable."
      fi
    fi

    # Legal settings are idempotent (onConflictDoNothing) and required for
    # checkout even on a preserved database.
    info "applying legal seed (idempotent)"
    DATABASE_URL="$DB_URL" DATABASE_URL_UNPOOLED="$DB_URL" npm run db:seed:legal

    # Local E2E must never write into the preserved development database.
    TEST_DB_NAME="commerce_bune_test"
    TEST_DB_URL="postgres://commerce:commerce@localhost:5434/${TEST_DB_NAME}"
    if ! docker compose exec -T db psql -U commerce -d postgres -tAc "select 1 from pg_database where datname='${TEST_DB_NAME}'" | grep -q 1; then
      info "creating disposable E2E database ${TEST_DB_NAME}"
      docker compose exec -T db psql -U commerce -d postgres -v ON_ERROR_STOP=1 -c "create database ${TEST_DB_NAME}"
    fi
    info "preparing disposable E2E database (${TEST_DB_NAME})"
    DATABASE_URL="$TEST_DB_URL" DATABASE_URL_UNPOOLED="$TEST_DB_URL" npm run db:migrate
    DATABASE_URL="$TEST_DB_URL" DATABASE_URL_UNPOOLED="$TEST_DB_URL" npm run db:seed
    DATABASE_URL="$TEST_DB_URL" DATABASE_URL_UNPOOLED="$TEST_DB_URL" npm run db:seed:legal
    DATABASE_URL="$TEST_DB_URL" DATABASE_URL_UNPOOLED="$TEST_DB_URL" npx tsx scripts/seed.ts
  else
    warn "migrations SKIPPED: a runtime or migration DATABASE_URL is not the local compose default"
    warn "local setup migrates only the local docker database (localhost:5434)"
    warn "to migrate a different database deliberately, run: npm run db:migrate"
  fi
else
  warn "no migrations found (arrive in Batch 02) - skipping database init"
fi

# 7. Self-verification
if bash scripts/doctor.sh; then
  info "setup verified"
else
  err "setup completed but doctor reported failures - see above"
  exit 1
fi

echo
info "setup complete. Next commands:"
echo "  npm run dev      # start the app  -> http://localhost:3000"
echo "  npm run verify   # run the verification suite (writes reports/)"
echo "  PostgreSQL       -> localhost:5434 (user commerce / db commerce_bune)"
echo "  Mailpit UI       -> http://localhost:8026"
echo "  MinIO console    -> http://localhost:9003 (commerce / commerce-dev)"
