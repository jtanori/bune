# Issue Standard

## 1. Required Fields

Every implementation issue must include:

- Title and unique identifier (for example AUTH-012)
- Problem or requirement statement
- Context and relevant spec or ADR references
- For UI work: the closest existing component from `docs/specs/COMPONENT-CATALOG.md`, and whether the
  issue reuses it, extends it, or creates a new one with a stated reason (design-system spec §4.10)
- Scope and explicit out-of-scope items
- Dependencies (issues, services, credentials, decisions)
- Expected behavior
- Acceptance criteria (testable, numbered, for example AUTH-AC-04)
- Security considerations
- Test requirements (unit, integration, E2E as applicable)
- Verification instructions (exact commands, prerequisites, environment)
- Required evidence (what artifacts prove each criterion)
- Documentation updates required
- Completion checklist

Issues must be small enough to implement and verify independently
where practical.

## 2. Acceptance Criteria Rules

- Each criterion has a stable ID so evidence can trace to it.
- Criteria are defined BEFORE implementation.
- An agent must not redefine criteria after implementation. If a
  criterion is impossible or wrong, propose the change with a reason
  and update the issue transparently. Weakening a requirement silently
  and marking the issue complete is forbidden.

## 3. Lifecycle

- Backlog - identified but not ready
- Ready - requirements and dependencies are clear
- In progress - implementation has started
- In review - implementation and initial checks are complete
- Verification - required evidence is being collected
- Blocked - external dependency or unresolved problem (reason documented)
- Done - all acceptance and verification conditions passed with evidence

A feature that is implemented but not verified must not be marked Done.
It stays in Verification or moves to Blocked with the reason documented.
