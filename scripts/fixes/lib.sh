#!/usr/bin/env bash
# Shared helpers for the audit mechanical-fix scripts (docs/planning/GLOBAL-AUDIT.md §13).
# Source this file: `. "$(dirname "$0")/lib.sh"`
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

APPLY=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    --dry-run) APPLY=0 ;;
    -h|--help)
      echo "usage: $(basename "$0") [--dry-run|--apply]"
      echo "  default: dry-run (prints the plan, writes nothing)"
      exit 0
      ;;
    *) echo "unknown flag: $arg" >&2; exit 2 ;;
  esac
done

if [ -t 1 ]; then
  C_RESET=$'\033[0m'; C_DIM=$'\033[2m'; C_OK=$'\033[32m'; C_WARN=$'\033[33m'; C_SKIP=$'\033[36m'; C_BAD=$'\033[31m'
else
  C_RESET=""; C_DIM=""; C_OK=""; C_WARN=""; C_SKIP=""; C_BAD=""
fi

N_PLANNED=0; N_WRITTEN=0; N_SKIPPED=0; N_FAILED=0

section() { printf '\n%s== %s ==%s\n' "$C_DIM" "$1" "$C_RESET"; }
info()    { printf '   %s\n' "$1"; }

# planned <path> [note]
planned() {
  N_PLANNED=$((N_PLANNED+1))
  printf '   %s+ %s%s%s\n' "$C_OK" "$1" "${2:+  ($2)}" "$C_RESET"
}

# skip <path> <reason>
skip() {
  N_SKIPPED=$((N_SKIPPED+1))
  printf '   %s= %s%s  [skip: %s]%s\n' "$C_SKIP" "$1" "" "$2" "$C_RESET"
}

fail() {
  N_FAILED=$((N_FAILED+1))
  printf '   %s! %s%s\n' "$C_BAD" "$1" "$C_RESET"
}

# write_file <path> <<'EOF' ... EOF   (heredoc on stdin)
write_file() {
  local path="$1"
  if [ "$APPLY" -eq 1 ]; then
    mkdir -p "$(dirname "$path")"
    cat > "$path"
    N_WRITTEN=$((N_WRITTEN+1))
    planned "$path"
  else
    cat > /dev/null
    planned "$path" "dry-run"
  fi
}

# replace_in <path> <python-literal-old> <python-literal-new> <label>
# Uses python for literal (non-regex) replacement so quoting is safe.
replace_in() {
  local path="$1" old="$2" new="$3" label="${4:-edit}"
  if [ ! -f "$path" ]; then fail "missing file: $path"; return 0; fi
  if ! python3 - "$path" "$old" <<'PY'
import sys, pathlib
p = pathlib.Path(sys.argv[1]); old = sys.argv[2]
sys.exit(0 if old in p.read_text() else 1)
PY
  then
    skip "$path" "already applied or anchor not found ($label)"
    return 0
  fi
  if [ "$APPLY" -eq 1 ]; then
    python3 - "$path" "$old" "$new" <<'PY'
import sys, pathlib
p = pathlib.Path(sys.argv[1]); old, new = sys.argv[2], sys.argv[3]
text = p.read_text()
p.write_text(text.replace(old, new, 1))
PY
    N_WRITTEN=$((N_WRITTEN+1))
    planned "$path" "$label"
  else
    planned "$path" "$label (dry-run)"
  fi
}

# run_py <patch.py> [args...] — python patcher, skipped when APPLY=0
run_py() {
  local script="$1"; shift
  if [ "$APPLY" -eq 1 ]; then
    python3 "$script" "$@"
  else
    python3 "$script" --dry-run "$@"
  fi
}

banner() {
  printf '\n%s############################################################%s\n' "$C_DIM" "$C_RESET"
  printf '  %s\n' "$1"
  printf '  target: %s   mode: %s\n' "$ROOT" "$([ "$APPLY" -eq 1 ] && echo APPLY || echo DRY-RUN)"
  printf '%s############################################################%s\n' "$C_DIM" "$C_RESET"
}

summary() {
  printf '\n%s-- summary: %d planned, %d written, %d skipped, %d failed --%s\n' \
    "$C_DIM" "$N_PLANNED" "$N_WRITTEN" "$N_SKIPPED" "$N_FAILED" "$C_RESET"
  if [ "$APPLY" -eq 0 ]; then
    printf '%s   dry-run: nothing was written. re-run with --apply%s\n' "$C_DIM" "$C_RESET"
  fi
  [ "$N_FAILED" -eq 0 ] || exit 1
}
