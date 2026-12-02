# ISS-107: Replace reports/latest.md symlink with portable file copy in scripts/verify.sh

- **Status**: Open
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
- [ ] `test ! -L reports/latest.md && test -f reports/latest.md` exits 0 (`reports/latest.md` is a regular file, not a symlink).
- [ ] `scripts/verify.sh` writes `reports/latest.md` via `cp -f`.

## Verification
~~~bash
test ! -L reports/latest.md && test -f reports/latest.md
~~~
