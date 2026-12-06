# Pre-standard evidence bundles (ISS-165 allowlist)

Audit **G-EH02** requires a provenance header on every captured bundle. These
files were captured before the standard existed, are quoted by release notes and
PRs, and are therefore **historical records**: they are exempt from the header
rule and are never retro-edited to look provenance-complete.

`scripts/check-evidence-hygiene.ts` reads this file as the exemption list. Only
two kinds of entry belong here:

| Kind | Example | Why exempt |
|---|---|---|
| A capture with no header | `reports/verify-20261201-102655.md` (written by `verify.sh`) | Predates the standard; the command and timestamp are in the filename and body. |
| Reviewer analysis, not a capture | `reports/REALITY-AUDIT.md`, `reports/E2E-STREAMING-INVESTIGATION.md` | A written analysis has no single command to record; its claims cite the commands inline. |

Everything else must carry the header, produced by
`npx tsx scripts/capture-evidence.ts`. Adding a new file here is a deliberate,
reviewable decision — not a way to silence a warning.

The blocks under `reports/baseline/`, `reports/handoff/`, `reports/releases/`
and `reports/drills/` that are `.txt`/`.json` captures are covered by the
ANSI/credential rules but not by this list, which is `.md`-only by design.

## Allowlist

```text
# Pre-standard captures written by scripts/verify.sh (command + date in filename)
reports/verify-20261130-205829.md
reports/verify-20261130-211257.md
reports/verify-20261130-224356.md
reports/verify-20261130-230848.md
reports/verify-20261201-000150.md
reports/verify-20261201-004729.md
reports/verify-20261201-102655.md

# Pre-standard release/production bundles cited by published release notes
reports/FINAL-RELEASE-GATES.md
reports/FINAL_RELEASE_REPORT.md
reports/release-audit.md
reports/V0.1.2-RELEASE-PLAN.md
reports/ISS-125-VERIFICATION.md
reports/ISS-126-VERIFICATION.md
reports/ISS-126-LOCAL-EVIDENCE.md
reports/ISS-126-REVIEW-VERIFICATION.md
reports/ISS-126-REVIEW-LOCAL-EVIDENCE.md
reports/ISS-129-VERIFICATION.md
reports/ISS-130-VERIFICATION.md
reports/ISS-159-VERIFICATION.md
reports/M8-AI-DELIVERABLES-VERIFICATION.md
reports/drills/restore-branch.md

# Reviewer analyses (no single command; claims cite commands inline)
reports/REALITY-AUDIT.md
reports/E2E-STREAMING-INVESTIGATION.md

# Quarantined records retained verbatim for history
reports/quarantine/README.pre-01r2.md
reports/quarantine/README.truncated.md
```
