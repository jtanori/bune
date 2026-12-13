export interface RollbackContext {
  contractApplied: boolean;
  migrationFailed: boolean;
  healthOk: boolean;
  readyOk: boolean;
  smokeFailed: boolean;
  targetVerificationFailed?: boolean;
}

export interface RollbackDecision {
  allowed: boolean;
  reason?: string;
}

export interface RollbackTargetSnapshot {
  status?: string;
  id?: string;
  activeTargetId?: string;
}

export interface ReleaseWorkflowRunMetadata {
  path?: string;
  status?: string;
  event?: string;
  headBranch?: string;
  conclusion?: string | null;
}

/** Only completed runs of the trusted production-release workflow may supply rollback evidence. */
export function isTrustedReleaseWorkflowRun(
  run: ReleaseWorkflowRunMetadata,
  defaultBranch: string,
): boolean {
  if (run.path !== ".github/workflows/release.yml" || run.status !== "completed") return false;
  if (run.event === "release") return true;
  return run.event === "workflow_dispatch" && run.headBranch === defaultBranch;
}

/** Reject a rollback destination that is already the expected live target. */
export function assertRollbackTargetIsDifferent(targetId: string, expectedCurrentId: string): void {
  if (targetId === expectedCurrentId) {
    throw new Error("Rollback target is already the expected active deployment");
  }
}

/** Resolve the live-target snapshot expected by guarded rollback recovery. */
export function expectedRollbackCurrentTarget(options: {
  snapshot: RollbackTargetSnapshot | undefined;
  auto: boolean;
  target: string;
}): string | undefined {
  const { snapshot, auto, target } = options;
  if (snapshot?.status === "verified" && snapshot.activeTargetId) {
    return snapshot.activeTargetId;
  }
  const explicitTarget = target !== "previous";
  if (
    !auto &&
    explicitTarget &&
    snapshot?.id &&
    (snapshot.status === "promotion-unverified" ||
      snapshot.status === "promoting" ||
      snapshot.status === undefined)
  ) {
    return snapshot.id;
  }
  return undefined;
}

/**
 * Automatic rollback is allowed only for a schema-compatible (expand-only)
 * release whose smoke failed while the database stayed healthy (ISS-128 §H).
 */
export function canAutoRollback(context: RollbackContext): RollbackDecision {
  if (context.targetVerificationFailed) {
    return {
      allowed: false,
      reason: "production target verification failed; reconcile Vercel state before rollback",
    };
  }
  if (context.contractApplied) {
    return { allowed: false, reason: "contract migration applied; restore from backup" };
  }
  if (context.migrationFailed) {
    return { allowed: false, reason: "migration failed; do not roll back code" };
  }
  if (context.healthOk && !context.readyOk) {
    return { allowed: false, reason: "database outage; keep maintenance mode and alert" };
  }
  if (!context.smokeFailed) {
    return { allowed: false, reason: "no smoke failure" };
  }
  return { allowed: true };
}

/** Manual rollback is allowed for schema-compatible releases, not DB outages. */
export function canManualRollback(context: RollbackContext): RollbackDecision {
  if (context.contractApplied) {
    return { allowed: false, reason: "contract migration applied; restore from backup" };
  }
  if (context.healthOk && !context.readyOk) {
    return { allowed: false, reason: "database outage; keep maintenance mode and alert" };
  }
  return { allowed: true };
}

/**
 * A pre-claim build ignores `notification_attempt_id` and
 * `acknowledgment_attempt_id`. Do not roll back while any retained claim
 * exists, or older retry/delete handlers can bypass the fence.
 */
export function deliveryClaimRollbackProblem(activeClaims: number): string | null {
  if (!Number.isFinite(activeClaims) || activeClaims <= 0) return null;
  return `${activeClaims} contact delivery claim(s) are still active; reconcile them before rolling back to a build that does not enforce the claim fence`;
}
