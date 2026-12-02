# Evidence Standard

## 1. Evidence Record Format

Every verified issue must produce an evidence record in its pull request
or completion report:

~~~
Issue: <ID>
Criterion: <CRITERION-ID>
Status: VERIFIED | IMPLEMENTED_UNVERIFIED | FAILED | BLOCKED

Environment: <Local Docker PostgreSQL 16 | CI Ephemeral | Sandbox>
Verification Level: <Static | Unit | Integration | E2E | Operational | Security>
Command executed: <exact reproducible command>

Results:
- <sub-check 1>: PASS
- <sub-check 2>: PASS

Evidence artifacts:
- Report: <path to verify report>
- Log: <path to execution log>

Limitations:
- <explicit limitations, or "None">

Conclusion: <agent assessment based on evidence>
~~~

## 2. Evidence Rules

- Never invent command outputs or fabricate test results.
- A test file existing in the repo is not proof that the test ran.
- An agent must include the exact command so another agent or human
  can reproduce the check independently.
- Skipped stages must be recorded as SKIPPED, never as PASS.
