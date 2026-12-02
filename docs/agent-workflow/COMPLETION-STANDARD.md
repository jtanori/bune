# Completion Standard & Release Gates

## 1. Issue Completion Gate

An issue moves to Done ONLY when:
1. All acceptance criteria have passing verification evidence.
2. Required test suites (unit + integration) pass.
3. Relevant documentation and ADRs are updated.
4. No unresolved security vulnerabilities introduced.
5. Evidence record is attached.

## 2. Epic Completion Gate

An epic is complete ONLY when:
1. All child issues are Done.
2. Cross-domain integration tests pass.
3. Epic-level acceptance criteria are verified.
4. Domain specifications reflect actual implementation.

## 3. Milestone Completion Gate

A milestone is complete ONLY when:
1. All child epics meet their completion requirements.
2. Milestone-level verification suite runs with 0 failures.
3. Verification report is generated and linked.

## 4. Final Project Acceptance Gate (Spec section 16)

The Commerce Template is complete ONLY when all 8 areas (A through H)
pass their acceptance criteria with reproducible evidence records.
