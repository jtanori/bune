import fs from "node:fs";
import path from "node:path";

export interface SmokeCheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

export interface ReleaseState {
  tag: string;
  sha: string;
  actor?: string;
  ciRunUrl?: string;
  auditReport?: string;
  migrationPlan?: unknown;
  journalHash?: string;
  appliedCount?: number;
  contractMigrationStatus?: "none" | "deferred" | "applying" | "applied";
  applicationFirstContract?: boolean;
  backup?: { method: string; id: string; createdAt: string };
  deployment?: {
    id?: string;
    url?: string;
    previousId?: string | null;
    previousAliases?: string[];
    previousVerified?: boolean;
    previousSha?: string;
    sha?: string;
    projectSettings?: {
      autoAssignCustomDomains?: boolean;
      createDeployments?: string;
    };
    reconciliation?: {
      attempted: boolean;
      status: "none" | "compensated" | "quarantined";
      detail?: string;
    };
    status?:
      | "creating"
      | "creation-unknown"
      | "creation-failed"
      | "building"
      | "ready"
      | "promoting"
      | "promotion-unverified"
      | "verified";
    activeTargetId?: string;
    expectedHosts?: string[];
    verifiedAliases?: string[];
    autoAssignCustomDomainsBefore?: boolean;
    autoAssignCustomDomainsAfter?: boolean;
  };
  smoke?: {
    passed: boolean;
    checks: SmokeCheckResult[];
    baseUrl?: string;
    testedDeploymentId?: string;
    testedSha?: string;
    requestedDeploymentId?: string;
    requestedSha?: string;
    probesRun?: boolean;
    verificationFailed?: boolean;
    allowedHosts?: string[];
  };
  rollback?: {
    attempted: boolean;
    status: string;
    target?: string;
    verifiedAliases?: string[];
    autoAssignCustomDomainsBefore?: boolean;
    autoAssignCustomDomainsAfter?: boolean;
    testedSha?: string;
    reason?: string;
    generation?: string | null;
    freezeRestored?: boolean;
    frozenGeneration?: string | null;
  };
  n1?: {
    previous: string;
    current: string;
    mode?: "expand" | "contract";
    compatible: boolean;
    checkedAt: string;
    nonExpand: string[];
    contract?: string[];
  };
  startedAt: string;
  updatedAt: string;
}

export function releaseDir(tag: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(tag)) {
    throw new Error("Release tag contains unsupported path characters");
  }
  const root = process.env.RELEASE_STATE_DIR
    ? path.resolve(process.env.RELEASE_STATE_DIR)
    : path.join(process.cwd(), "reports", "releases");
  return path.join(root, tag);
}

export function statePath(tag: string): string {
  return path.join(releaseDir(tag), "state.json");
}

export function readState(tag: string): ReleaseState | null {
  const file = statePath(tag);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8")) as ReleaseState;
}

/** Preserve legacy conservative behavior while distinguishing deferred from applied contracts. */
export function hasAppliedContractMigration(state: ReleaseState): boolean {
  if (state.contractMigrationStatus !== undefined) {
    return (
      state.contractMigrationStatus === "applying" || state.contractMigrationStatus === "applied"
    );
  }
  return Boolean((state.migrationPlan as { contract?: string[] } | undefined)?.contract?.length);
}

export function writeState(state: ReleaseState): void {
  fs.mkdirSync(releaseDir(state.tag), { recursive: true });
  fs.writeFileSync(statePath(state.tag), `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export function ensureState(tag: string, sha: string): ReleaseState {
  const existing = readState(tag);
  const now = new Date().toISOString();
  if (existing) {
    existing.sha = sha;
    existing.updatedAt = now;
    writeState(existing);
    return existing;
  }
  const state: ReleaseState = {
    tag,
    sha,
    actor: process.env.GITHUB_ACTOR,
    startedAt: now,
    updatedAt: now,
  };
  writeState(state);
  return state;
}

export function updateState(tag: string, sha: string, patch: Partial<ReleaseState>): ReleaseState {
  const state = ensureState(tag, sha);
  const next = { ...state, ...patch, updatedAt: new Date().toISOString() };
  writeState(next);
  return next;
}
