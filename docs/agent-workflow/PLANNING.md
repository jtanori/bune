# Planning Standard

## 1. Canonical Tracker

GitHub Issues and Milestones are the canonical tracker once the repository
is created. Until then, issues live in docs/planning/ and are migrated to
GitHub at repository creation.

Hierarchy:

- Milestone - a meaningful, verifiable delivery objective (M0-M8)
- Epic - a parent issue labeled type:epic with objective, scope,
  exclusions, dependencies, acceptance criteria, and child issues
- Issue - an implementable unit of work with acceptance and verification
- Task - a sub-step inside an issue, never a substitute for the issue

Pull requests link to the issues they implement. CI runs provide
automated verification evidence linked from the issue.

## 2. Initial Planning Requirement

When an agent receives a new project or substantial feature request, the
first deliverable is a complete development plan, not code. The plan must
include: objectives, scope and exclusions, assumptions, architecture
decisions, domain breakdown, dependencies, milestones, epics, issues,
acceptance criteria, test and verification plans, external service and
credential requirements, risks and mitigations, implementation sequence,
release gates, and Definition of Done.

The agent must not begin implementation simply because it has identified
a possible solution. It must first expose missing decisions.

## 3. Milestone Standard

A milestone must represent a verifiable delivery objective. The template
build uses M0 (foundation) through M8 (acceptance). Order may differ only
when dependencies justify it, and the reason must be documented.

## 4. Epic Standard

Every epic must contain: objective, scope, explicit exclusions,
dependencies, affected domains, acceptance criteria, required tests,
verification strategy, risks, child issues, and completion evidence.

## 5. Proportionality

Small changes may use a single issue without a new milestone or epic.
The process stays proportional to the work, but verification and
evidence are never skipped regardless of size.
