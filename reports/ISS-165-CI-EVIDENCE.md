# command: npx tsx scripts/check-evidence-hygiene.ts && npx vitest run tests/unit/evidence-hygiene.test.ts tests/unit/sync-issue-state.test.ts
# revision: 5dc98c6 (+3 dirty)
# runner: sandbox
# date: 2026-12-06T20:47:49.067Z
# exit: 0

# ISS-165 — CI-EVIDENCE

Capture the least flattering result: failures, skips and infrastructure
errors stay in.

### Command 1

- **command**: `npx tsx scripts/check-evidence-hygiene.ts`
- **date**: 2026-12-06T20:47:49.067Z
- **exit**: 0

```text
[PASS] evidence-no-ansi (block): 44 evidence file(s) clean
[PASS] evidence-no-credentials (block): no credential-shaped URLs
[WARN] evidence-provenance-header (warn): 1 bundle(s) without a full header (new bundles: npx tsx scripts/capture-evidence.ts; pre-standard records: reports/LEGACY-EVIDENCE.md): reports/ISS-157-VERIFICATION.md (command, revision, runner, date, exit)
[PASS] evidence-review-section (warn): no empty review sections
Evidence hygiene: passed
```

### Command 2

- **command**: `npx vitest run tests/unit/evidence-hygiene.test.ts tests/unit/sync-issue-state.test.ts`
- **date**: 2026-12-06T20:47:50.246Z
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/sync-issue-state.test.ts (17 tests) 27ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 5ms

 Test Files  2 passed (2)
      Tests  28 passed (28)
   Start at  20:47:49
   Duration  516ms (transform 116ms, setup 22ms, collect 110ms, tests 32ms, environment 0ms, prepare 73ms)
```
