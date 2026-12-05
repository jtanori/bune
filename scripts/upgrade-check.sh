#!/usr/bin/env bash
# Read-only preflight for pulling a newer Commerce Starter release into a
# downstream copy. It never edits the working tree, the database, or env files.
#
# Usage:
#   bash scripts/upgrade-check.sh --dry-run
#   bash scripts/upgrade-check.sh            # fetches upstream tags, then reports
#   bash scripts/upgrade-check.sh --upstream starter --dry-run
#
# See docs/guides/STARTER-UPGRADES.md for the full upgrade procedure.
set -euo pipefail

UPSTREAM="upstream"
DRY_RUN=0

usage() {
  cat <<'EOF'
Commerce Starter upgrade preflight (read-only).

Usage: bash scripts/upgrade-check.sh [--dry-run] [--upstream <name>]

Options:
  --dry-run, -n      Query tags with `git ls-remote`; do not fetch or write refs.
  --upstream <name>  Remote name that points at the starter (default: upstream).
  --help, -h         Show this help.

The script refuses to run on a dirty working tree, verifies the upstream remote,
prints STARTER_VERSION and newer stable v* tags, lists local core changes, and
reports upstream migrations that are not present locally. It prints file names
and tag names only, never environment values.
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run | -n)
      DRY_RUN=1
      shift
      ;;
    --upstream)
      if [ "$#" -lt 2 ] || [ -z "$2" ]; then
        echo "ERROR: --upstream requires a remote name." >&2
        exit 64
      fi
      UPSTREAM="$2"
      shift 2
      ;;
    --help | -h)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: unknown option: $1" >&2
      usage >&2
      exit 64
      ;;
  esac
done

REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$REPO_ROOT" ]; then
  echo "ERROR: not inside a git repository." >&2
  exit 1
fi
cd "$REPO_ROOT"

section() {
  printf '\n== %s ==\n' "$1"
}

# 1. Refuse a dirty tree so conflicts stay attributable to the upgrade.
dirty_status="$(git status --porcelain --untracked-files=normal)"
if [ -n "$dirty_status" ]; then
  echo "ERROR: the working tree is dirty; refusing to run the upgrade preflight." >&2
  echo "Commit or stash these paths, then re-run:" >&2
  printf '%s\n' "$dirty_status" | sed -n '1,20p' >&2
  dirty_count="$(printf '%s\n' "$dirty_status" | grep -c . || true)"
  if [ "$dirty_count" -gt 20 ]; then
    echo "... and $((dirty_count - 20)) more." >&2
  fi
  echo "No files were changed by this script." >&2
  exit 2
fi

# 2. Verify the upstream remote exists. Read it through `git config` so a
# caller can supply GIT_CONFIG_* variables for tests without writing config.
if [ -z "$(git config --get "remote.${UPSTREAM}.url" 2>/dev/null || true)" ]; then
  echo "ERROR: git remote '${UPSTREAM}' is not configured." >&2
  echo "Add the starter as upstream, for example:" >&2
  echo "  git remote add ${UPSTREAM} https://github.com/jtanori/com.git" >&2
  echo "No files were changed by this script." >&2
  exit 1
fi

# 3. Read the version anchor.
if [ ! -f STARTER_VERSION ]; then
  echo "ERROR: STARTER_VERSION is missing from the repository root." >&2
  exit 1
fi
CURRENT_VERSION="$(tr -d '[:space:]' <STARTER_VERSION)"
if ! printf '%s' "$CURRENT_VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "ERROR: STARTER_VERSION is not semver (MAJOR.MINOR.PATCH): ${CURRENT_VERSION}" >&2
  exit 1
fi
CURRENT_TAG="v${CURRENT_VERSION}"

BASE_REF=""
if git rev-parse --verify --quiet "refs/tags/${CURRENT_TAG}" >/dev/null 2>&1; then
  BASE_REF="$CURRENT_TAG"
else
  BASE_REF="$(git describe --tags --abbrev=0 --match 'v*' HEAD 2>/dev/null || true)"
fi

section "Commerce Starter upgrade preflight"
echo "Repository:             ${REPO_ROOT}"
echo "Upstream remote:        ${UPSTREAM} (configured)"
echo "Current STARTER_VERSION: ${CURRENT_VERSION}"
if [ -n "$BASE_REF" ]; then
  echo "Base tag for comparison: ${BASE_REF}"
else
  echo "Base tag for comparison: unknown (no matching v* tag is reachable)"
fi

# 4. Collect stable tags. In --dry-run nothing is mutated; `git ls-remote` only
# reads refs. In fetch mode the script fetches tags, which writes refs but not
# the working tree.
remote_tag_names=""
if [ "$DRY_RUN" -eq 1 ]; then
  echo "Mode:                   dry-run (read-only; using git ls-remote)"
  if remote_output="$(git ls-remote --tags --refs "$UPSTREAM" 2>/dev/null)"; then
    remote_tag_names="$(printf '%s\n' "$remote_output" | sed -n 's#.*refs/tags/v##p')"
  else
    echo "WARN: could not contact upstream '${UPSTREAM}'; using local tags only." >&2
    remote_tag_names="$(git tag -l 'v*' | sed 's/^v//')"
  fi
else
  echo "Mode:                   fetch (git fetch ${UPSTREAM} --tags; no working-tree writes)"
  if ! git fetch "$UPSTREAM" --tags --prune >/dev/null 2>&1; then
    echo "WARN: git fetch failed for '${UPSTREAM}'; using local tags only." >&2
  fi
  remote_tag_names="$(git tag -l 'v*' | sed 's/^v//')"
fi

stable_tags="$(printf '%s\n' "$remote_tag_names" | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | LC_ALL=C sort -u || true)"

version_gt() {
  local candidate="$1"
  local baseline="$2"
  if [ "$candidate" = "$baseline" ]; then
    return 1
  fi
  local highest
  highest="$(
    printf '%s\n%s\n' "$candidate" "$baseline" |
      sort -t. -k1,1n -k2,2n -k3,3n |
      tail -n 1
  )"
  [ "$highest" = "$candidate" ]
}

newer_tags=""
while IFS= read -r tag; do
  [ -z "$tag" ] && continue
  if version_gt "$tag" "$CURRENT_VERSION"; then
    newer_tags="${newer_tags}${tag}"$'\n'
  fi
done <<<"$stable_tags"
newer_tags="$(printf '%s' "$newer_tags" | sed '/^$/d' | sort -t. -k1,1n -k2,2n -k3,3n)"

section "Newer stable tags"
if [ -z "$newer_tags" ]; then
  echo "None. This copy is at the latest known stable v* tag (${CURRENT_TAG})."
else
  while IFS= read -r tag; do
    [ -z "$tag" ] && continue
    echo "  v${tag}"
  done <<<"$newer_tags"
fi

# 5. List local core changes. These are the files most likely to conflict if a
# newer tag touches the same paths. Customization surfaces (store config,
# themes, screen packs, messages, docs) are deliberately excluded.
CORE_PATHS=(
  "src/modules"
  "src/app"
  "src/components"
  "src/infrastructure"
  "src/i18n"
  "src/providers"
  "scripts"
  "tests"
  ".github"
  "package.json"
  "package-lock.json"
  "next.config.ts"
  "tsconfig.json"
  "tailwind.config.ts"
  "postcss.config.mjs"
  "vitest.config.ts"
  "playwright.config.ts"
  "drizzle"
  "drizzle.config.ts"
)

local_core=""
if [ -n "$BASE_REF" ]; then
  local_core="$(git diff --name-only "${BASE_REF}..HEAD" -- "${CORE_PATHS[@]}" 2>/dev/null | LC_ALL=C sort -u || true)"
fi
local_core_count=0
if [ -n "$local_core" ]; then
  local_core_count="$(printf '%s\n' "$local_core" | grep -c . || true)"
fi

section "Local core changes since ${BASE_REF:-base}"
if [ "$local_core_count" -eq 0 ]; then
  echo "None."
else
  echo "${local_core_count} file(s). These are the paths a newer tag may also touch:"
  printf '%s\n' "$local_core" | sed 's/^/  /'
fi

# 6. New upstream migrations. Only fetched tag objects can be inspected in a
# dry-run; unfetched tags are called out explicitly instead of guessed at.
section "New upstream migrations"
migration_found=0
conflict_found=0
if [ -z "$newer_tags" ]; then
  echo "None (no newer tags)."
else
  while IFS= read -r tag; do
    [ -z "$tag" ] && continue
    tag_ref="v${tag}"
    if ! git rev-parse --verify --quiet "refs/tags/${tag_ref}" >/dev/null 2>&1; then
      echo "v${tag}: tag is not present locally;"
      echo "  run without --dry-run (or: git fetch ${UPSTREAM} --tags) to inspect migrations and conflicts."
      continue
    fi

    upstream_changed=""
    if [ -n "$BASE_REF" ]; then
      merge_base="$(git merge-base "$BASE_REF" "$tag_ref" 2>/dev/null || true)"
      [ -z "$merge_base" ] && merge_base="$BASE_REF"
      upstream_changed="$(git diff --name-only "${merge_base}..${tag_ref}" -- "${CORE_PATHS[@]}" 2>/dev/null | LC_ALL=C sort -u || true)"
      if [ -n "$local_core" ] && [ -n "$upstream_changed" ]; then
        tag_conflicts="$(
          LC_ALL=C comm -12 \
            <(printf '%s\n' "$local_core" | sed '/^$/d') \
            <(printf '%s\n' "$upstream_changed" | sed '/^$/d') | sed '/^$/d' || true
        )"
        if [ -n "$tag_conflicts" ]; then
          conflict_found=1
          echo "v${tag}: likely conflict files:"
          printf '%s\n' "$tag_conflicts" | sed 's/^/  /'
        fi
      fi
    fi

    migrations="$(
      git ls-tree -r --name-only "$tag_ref" -- drizzle 2>/dev/null |
        grep -E '^drizzle/[0-9]+_.*\.sql$' |
        LC_ALL=C sort || true
    )"
    new_migrations=""
    while IFS= read -r path; do
      [ -z "$path" ] && continue
      if ! git cat-file -e "HEAD:${path}" 2>/dev/null; then
        new_migrations="${new_migrations}${path}"$'\n'
      fi
    done <<<"$migrations"
    if [ -n "$(printf '%s' "$new_migrations" | sed '/^$/d')" ]; then
      migration_found=1
      echo "v${tag}: new migration(s) not present locally:"
      printf '%s' "$new_migrations" | sed '/^$/d' | sed 's/^/  /'
    else
      echo "v${tag}: no new migration files."
    fi
  done <<<"$newer_tags"
fi

if [ "$conflict_found" -eq 0 ] && [ -n "$newer_tags" ]; then
  echo ""
  echo "No core-file overlap with fetched newer tags."
fi
if [ "$migration_found" -eq 1 ]; then
  echo ""
  echo "CAUTION: upstream and downstream share drizzle/meta/_journal.json."
  echo "Never edit or renumber upstream entries; read the migration caveat in"
  echo "docs/guides/STARTER-UPGRADES.md before merging."
fi

section "Summary"
if [ -z "$newer_tags" ]; then
  echo "No upgrade available. Current version: ${CURRENT_VERSION} (${CURRENT_TAG})."
else
  newest_tag="$(printf '%s\n' "$newer_tags" | tail -n 1)"
  echo "Upgrade available: ${CURRENT_TAG} -> v${newest_tag}"
  echo "Next steps:"
  echo "  1. Review: git log --oneline ${CURRENT_TAG}..v${newest_tag}"
  echo "  2. Read:   docs/guides/STARTER-UPGRADES.md"
  echo "  3. Merge the tag (not main): git merge --no-ff v${newest_tag}"
fi
echo "No working-tree, database, or env changes were made."
