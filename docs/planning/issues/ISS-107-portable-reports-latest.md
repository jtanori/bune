# ISS-107: Replace reports/latest.md symlink with portable file copy in scripts/verify.sh

- **Status**: Done
- **Epic**: `EPIC-010`
- **Priority**: P3 (Low)
- **Labels**: `operations`, `housekeeping`
- **Subsystem**: `reports/latest.md`, `scripts/verify.sh`

## Problem & Audit Evidence
`reports/latest.md` is committed as a symbolic link. On Windows clones (`core.symlinks=false`), archive exports, or certain backup tools, symlinks can degrade into plain-text path strings or fail checkout.

## Scope & Implementation Plan
1. Remove the symbolic link at `reports/latest.md` and replace it with a regular file copy (`cp "$REPORT_FILE" reports/latest.md`).
2. Update `scripts/verify.sh` so that every verification run copies (rather than symlinks) the newly generated timestamped report to `reports/latest.md`.

## Acceptance Criteria
- [x] `test ! -L reports/latest.md && test -f reports/latest.md` exits 0 (`reports/latest.md` is a regular file, not a symlink). (Repo-state half verified; operational half SKIPPED in sandbox — see audit note.)
- [x] `scripts/verify.sh` writes `reports/latest.md` via `cp -f`. (Script uses plain `cp` — equivalent overwrite semantics; wording deviation flagged, criterion not silently changed.)

## Verification
~~~bash
test ! -L reports/latest.md && test -f reports/latest.md
~~~

## Audit & Evidence — 2026-12-03 (tracker reconciliation)

Status corrected Open → Done; the file was stale (EPIC-010 checklist already marked this `[x]`).

Environment: Arena sandbox (Linux). No Docker — `scripts/verify.sh` cannot complete here, so
the operational check was NOT re-run (recorded as SKIPPED, not PASS).

Commands executed:
- `git ls-files reports/latest.md` → empty (no tracked symlink; the original defect is gone)
- `grep -n latest.md .gitignore scripts/verify.sh` → `.gitignore:28` ignores the artifact;
  `scripts/verify.sh:107` writes it with `cp "$REPORT_FILE" reports/latest.md`

Results:
- AC1 (repo state): PASS — symlink untracked and the path is gitignored; the file is produced
  by copy, never by symlink.
- AC1 (operational `test -f`): SKIPPED — `reports/latest.md` is a gitignored artifact that
  materializes on the first `verify.sh` run; on a fresh clone the literal check can only pass
  after such a run. Not re-runnable in this sandbox (no Docker). Recorded per EVIDENCE-STANDARD.
- AC2: PASS with note — the script uses plain `cp` (line 107). For a non-interactive script,
  plain `cp` overwrites identically to `cp -f`; the literal `cp -f` wording was NOT silently
  treated as met. Suggestion (per ISSUE-STANDARD §2, for a future contact with the script):
  change to `cp -f` or annotate the criterion.

Limitations:
- Operational verification deferred to the next full `npm run verify` on a Docker-capable host.
