
Contributing
This repository is built by humans and AI agents under the same standard:
nothing is done until it is verified, and the evidence is captured.

Ground rules
Work is tracked as issues (in docs/planning/issues/ until GitHub Issues
becomes the canonical tracker at repository creation). Create or claim an
issue before starting work.
Follow AGENTS.md (it applies to humans too) and the accepted ADRs in
docs/adr/.
Keep changes scoped to the issue. Architectural changes require an ADR.
Never weaken tests or acceptance criteria to make work pass. If a
criterion is wrong, propose the change transparently.
Before reporting work complete
Bash

./scripts/doctor.sh   # environment healthy
npm run verify        # all gates; evidence written to reports/
A pull request must state, per acceptance criterion: the verification command,
its result, and where the evidence lives (see
docs/agent-workflow/EVIDENCE-STANDARD.md). Issues move to Done only from
Verification with evidence attached.

Local development
See README.md. Setup is idempotent and non-destructive. Destructive
operations (for example, resetting the local database) require an explicit
development-environment guard and confirmation.
