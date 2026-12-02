#!/usr/bin/env bash
# Batch 01 closeout: read-only audit, then runs the existing setup.sh
# only if its prerequisites are on disk. Creates and overwrites nothing itself.
set -uo pipefail
cd "$(dirname "$0")/.."

missing=0

check() {  # check <required|expected> <path>
  if [ -e "$2" ]; then
    printf '  OK       %s\n' "$2"
  elif [ "$1" = required ]; then
    printf '  MISSING  %s  (required by setup)\n' "$2"
    missing=$((missing + 1))
  else
    printf '  absent   %s\n' "$2"
  fi
}

echo "== needed to run setup =="
for f in package.json .env.example scripts/setup.sh scripts/doctor.sh scripts/verify.sh; do
  check required "$f"
done

compose=""
for f in docker-compose.yml docker-compose.yaml compose.yml compose.yaml; do
  [ -f "$f" ] && compose="$f"
done
if [ -n "$compose" ]; then
  printf '  OK       %s\n' "$compose"
else
  printf '  MISSING  docker compose file  (required by setup)\n'
  missing=$((missing + 1))
fi

echo "== spec artifacts (some may belong to later batches) =="
for f in README.md AGENTS.md CONTRIBUTING.md .gitignore .gitattributes \
         docs/adr docs/architecture docs/agent-workflow \
         .github/workflows .github/ISSUE_TEMPLATE tests/unit; do
  check expected "$f"
done

echo "== README tail (does it end cleanly or mid-sentence?) =="
if [ -f README.md ]; then
  printf '  %s lines\n' "$(wc -l < README.md | tr -d ' ')"
  tail -n 8 README.md | sed 's/^/  | /'
else
  echo "  README.md not found"
fi

echo
if [ "$missing" -gt 0 ]; then
  echo "STOP: $missing required file(s) missing. Nothing was changed."
  echo "Send this whole output back and the missing files will be regenerated."
  exit 1
fi

echo "== prerequisites present: running scripts/setup.sh =="
exec bash scripts/setup.sh
