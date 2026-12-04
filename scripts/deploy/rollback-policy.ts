export interface RollbackContext {
  contractApplied: boolean;
  migrationFailed: boolean;
  healthOk: boolean;
  readyOk: boolean;
  smokeFailed: boolean;
}

export interface RollbackDecision {
  allowed: boolean;
  reason?: string;
}

/**
 * Automatic rollback is allowed only for a schema-compatible (expand-only)
 * release whose smoke failed while the database stayed healthy (ISS-128 §H).
 */
export function canAutoRollback(context: RollbackContext): RollbackDecision {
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
