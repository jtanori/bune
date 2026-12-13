#!/usr/bin/env npx tsx
/**
 * Vercel exact-SHA deploy/promotion/rollback helpers (ISS-128 §F/H, ISS-269).
 *
 * A READY production-target deployment is not necessarily serving the
 * configured production host. Promotion is verified against the project's
 * active production target and aliases before release smoke may run.
 */
import fs from "node:fs";
import { isIP } from "node:net";
import { evaluateProductionSettings } from "./production-settings";
import { readState, updateState } from "./state";

/** Workflow guard: older release checkouts must not bypass ISS-269 promotion verification. */
export const ISS_269_PROMOTION_VERIFICATION_VERSION = 1;

export interface VercelProductionTarget {
  id?: string;
  alias?: string[];
}

export interface VercelProject {
  id: string;
  name: string;
  link?: { repoId?: string | number; orgId?: string; type?: string };
  autoAssignCustomDomains?: boolean;
  gitProviderOptions?: { createDeployments?: string };
  targets?: { production?: VercelProductionTarget };
}

export interface VercelDeployment {
  id: string;
  url: string;
  readyState: string;
  target?: string | null;
  projectId?: string;
  ref?: string;
  gitSource?: { ref?: string; sha?: string };
  meta?: { githubCommitSha?: string; gitCommitSha?: string; [key: string]: unknown };
  alias?: string[];
}

export interface CreateDeploymentRequest {
  url: string;
  body: Record<string, unknown>;
}

export interface VercelApiClient {
  getProject(signal?: AbortSignal): Promise<VercelProject>;
  createDeployment(request: CreateDeploymentRequest): Promise<VercelDeployment>;
  getDeployment(id: string, signal?: AbortSignal): Promise<VercelDeployment>;
  listProductionDeployments(signal?: AbortSignal): Promise<VercelDeployment[]>;
  promoteDeployment(id: string): Promise<void>;
  rollbackDeployment(id: string): Promise<void>;
}

export interface ProductionTargetVerification {
  deploymentId: string;
  aliases: string[];
  autoAssignCustomDomains?: boolean;
}

export interface PromoteAndVerifyOptions {
  client: VercelApiClient;
  projectId: string;
  candidateId: string;
  previousId: string | null;
  expectedHosts: string[];
  timeoutMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export function buildCreateDeploymentRequest(
  project: VercelProject,
  sha: string,
  teamId: string,
): CreateDeploymentRequest {
  if (!project.link?.repoId) {
    throw new Error("Vercel project has no linked Git repository ID");
  }
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  return {
    url: `https://api.vercel.com/v13/deployments${query}`,
    body: {
      name: project.name,
      project: project.id,
      target: "production",
      gitSource: {
        type: "github",
        repoId: project.link.repoId,
        ref: sha,
      },
    },
  };
}

export function buildPromoteRequest(
  projectId: string,
  deploymentId: string,
  teamId: string,
): { url: string; method: string } {
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  return {
    url: `https://api.vercel.com/v10/projects/${encodeURIComponent(projectId)}/promote/${encodeURIComponent(deploymentId)}${query}`,
    method: "POST",
  };
}

export function buildRollbackRequest(
  projectId: string,
  deploymentId: string,
  teamId: string,
): { url: string; method: string } {
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  return {
    url: `https://api.vercel.com/v9/projects/${encodeURIComponent(projectId)}/rollback/${encodeURIComponent(deploymentId)}${query}`,
    method: "POST",
  };
}

export type DeploymentPollState = "ready" | "pending" | "failed";

export function evaluateDeploymentState(readyState: string): DeploymentPollState {
  if (readyState === "READY") return "ready";
  if (["ERROR", "CANCELED"].includes(readyState)) return "failed";
  return "pending";
}

export function normalizeHost(value: string): string {
  try {
    return new URL(value.includes("://") ? value : `https://${value}`).hostname.toLowerCase();
  } catch {
    return "";
  }
}

const NON_PUBLIC_HOST_SUFFIXES = [
  "localhost",
  "local",
  "internal",
  "test",
  "invalid",
  "example",
  "onion",
  "arpa",
] as const;

function isPublicDnsHostname(hostname: string): boolean {
  const unwrapped =
    hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  if (isIP(unwrapped) !== 0) return false;
  const labels = hostname.split(".");
  if (
    hostname.length > 253 ||
    labels.length < 2 ||
    labels.some(
      (label) =>
        label.length === 0 ||
        label.length > 63 ||
        !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
    )
  ) {
    return false;
  }
  return !NON_PUBLIC_HOST_SUFFIXES.some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
  );
}

export function expectedProductionHosts(...values: Array<string | undefined>): string[] {
  const hosts = values.flatMap((value) => {
    if (value === undefined || value.trim() === "") return [];
    const candidate = value.includes("://") ? value : `https://${value}`;
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new Error(`Invalid configured production URL: ${value}`);
    }
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (
      parsed.protocol !== "https:" ||
      !hostname ||
      !isPublicDnsHostname(hostname) ||
      parsed.username ||
      parsed.password ||
      (parsed.pathname !== "/" && parsed.pathname !== "") ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error(`Configured production URL must be a public HTTPS origin: ${value}`);
    }
    return [hostname];
  });
  return [...new Set(hosts)];
}

export function activeProductionTarget(project: VercelProject): VercelProductionTarget | null {
  return project.targets?.production ?? null;
}

export function productionTargetMatches(
  project: VercelProject,
  deploymentId: string,
  expectedHosts: string[],
): boolean {
  const target = activeProductionTarget(project);
  if (!target?.id || target.id !== deploymentId) return false;
  return hostsOwnedByAliases(target.alias, expectedHosts);
}

export function hostsOwnedByAliases(
  aliases: string[] | undefined,
  expectedHosts: string[],
): boolean {
  const owned = new Set((aliases ?? []).map(normalizeHost).filter(Boolean));
  return expectedHosts.every((host) => owned.has(normalizeHost(host)));
}

/**
 * With autoAssignCustomDomains disabled, promotion moves the target pointer but
 * not the custom domains. Refuse before mutating unless the candidate already
 * owns every host.
 */
export function promotionAliasProblem(
  project: Pick<VercelProject, "autoAssignCustomDomains">,
  candidateAliases: string[] | undefined,
  expectedHosts: string[],
): string | null {
  if (project.autoAssignCustomDomains !== false) return null;
  if (hostsOwnedByAliases(candidateAliases, expectedHosts)) return null;
  return `Candidate does not own ${expectedHosts.join(
    ", ",
  )} and autoAssignCustomDomains=false; refusing to promote an unaliased deployment`;
}

export interface KnownGoodRollbackTarget {
  id: string;
  aliases: string[];
  sha: string | null;
}

/**
 * Select a rollback target that actually owns every production hostname.
 * The active target is not enough: a failed release can leave an unaliased
 * deployment as the target, and using it for rollback splits target/aliases.
 */
export async function resolveKnownGoodRollbackTarget(options: {
  client: VercelApiClient;
  projectId: string;
  project: VercelProject;
  expectedHosts: string[];
  limit?: number;
}): Promise<KnownGoodRollbackTarget | null> {
  const { client, projectId, project, expectedHosts, limit = 20 } = options;
  if (!expectedHosts.length) throw new Error("At least one production hostname is required");

  const target = activeProductionTarget(project);
  if (!target?.id) return null;

  const activeDeployment = await client.getDeployment(target.id);
  if (productionTargetMatches(project, target.id, expectedHosts)) {
    const sha = deploymentCommitSha(activeDeployment);
    if (!sha) {
      throw new Error(
        `Active production target ${target.id} does not expose its Git SHA; cannot use it as a rollback target`,
      );
    }
    return { id: target.id, aliases: target.alias ?? [], sha };
  }

  const recent = await client.listProductionDeployments();
  for (const summary of recent.slice(0, limit)) {
    if (!summary.id) continue;
    let deployment: VercelDeployment;
    try {
      deployment = await client.getDeployment(summary.id);
    } catch {
      continue;
    }
    if (deployment.readyState !== "READY") continue;
    if (deployment.projectId && deployment.projectId !== projectId) continue;
    if (!hostsOwnedByAliases(deployment.alias, expectedHosts)) continue;
    const sha = deploymentCommitSha(deployment);
    if (!sha) continue;
    return {
      id: deployment.id,
      aliases: deployment.alias ?? [],
      sha,
    };
  }

  throw new Error(
    "No verified alias-owning production deployment is available as a rollback target; reconcile the Vercel production target and aliases before releasing",
  );
}

export async function verifySmokeDeploymentTarget(options: {
  client: VercelApiClient;
  projectId: string;
  deploymentId: string;
  sha: string;
  expectedHosts: string[];
}): Promise<ProductionTargetVerification> {
  const { client, projectId, deploymentId, sha, expectedHosts } = options;
  const deployment = await client.getDeployment(deploymentId);
  assertDeploymentIdentity(deployment, projectId, sha);
  if (deployment.readyState !== "READY") {
    throw new Error(`Smoke deployment ${deploymentId} is ${deployment.readyState}, not READY`);
  }
  const project = await client.getProject();
  if (project.id !== projectId) {
    throw new Error(`Vercel returned project ${project.id}, expected ${projectId}`);
  }
  if (!productionTargetMatches(project, deploymentId, expectedHosts)) {
    throw new Error(
      `Smoke deployment ${deploymentId} is not the active production target with aliases ${expectedHosts.join(", ")}`,
    );
  }
  const target = activeProductionTarget(project);
  return {
    deploymentId,
    aliases: target?.alias ?? [],
    autoAssignCustomDomains: project.autoAssignCustomDomains,
  };
}

export function deploymentCommitSha(deployment: VercelDeployment): string | null {
  const value =
    deployment.gitSource?.sha ??
    deployment.meta?.githubCommitSha ??
    deployment.meta?.gitCommitSha ??
    deployment.gitSource?.ref ??
    deployment.ref;
  return typeof value === "string" && value.length > 0 ? value.toLowerCase() : null;
}

export function assertDeploymentIdentity(
  deployment: VercelDeployment,
  expectedProjectId: string,
  expectedSha: string,
): void {
  if (!deployment.id) throw new Error("Vercel returned a deployment without an ID");
  if (deployment.projectId !== expectedProjectId) {
    throw new Error(
      `Vercel deployment ${deployment.id} belongs to project ${deployment.projectId ?? "unknown"}, expected ${expectedProjectId}`,
    );
  }
  if (deployment.target !== "production") {
    throw new Error(
      `Vercel deployment ${deployment.id} has target ${deployment.target ?? "unknown"}, expected production`,
    );
  }
  const actualSha = deploymentCommitSha(deployment);
  if (!actualSha) {
    throw new Error(`Vercel deployment ${deployment.id} does not expose its Git SHA`);
  }
  if (actualSha !== expectedSha.toLowerCase()) {
    throw new Error(
      `Vercel deployment ${deployment.id} is for ${actualSha}, expected ${expectedSha}`,
    );
  }
}

const defaultSleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Ensure the expected deployment is the project's active production target
 * and owns every required hostname. A lost promotion response is reconciled
 * via GETs; the POST is never blindly retried.
 */
export async function promoteAndVerifyProductionTarget(
  options: PromoteAndVerifyOptions,
): Promise<ProductionTargetVerification> {
  const {
    client,
    projectId,
    candidateId,
    previousId,
    expectedHosts,
    timeoutMs = 90_000,
    pollMs = 2_000,
    sleep = defaultSleep,
    now = Date.now,
  } = options;
  const requiredHosts = expectedHosts.map(normalizeHost).filter(Boolean);
  if (!candidateId) throw new Error("A candidate deployment ID is required");
  if (!requiredHosts.length) throw new Error("At least one production hostname is required");

  let project = await client.getProject();
  if (project.id !== projectId) {
    throw new Error(`Vercel returned project ${project.id}, expected ${projectId}`);
  }
  let target = activeProductionTarget(project);
  if (productionTargetMatches(project, candidateId, requiredHosts)) {
    return {
      deploymentId: candidateId,
      aliases: target?.alias ?? [],
      autoAssignCustomDomains: project.autoAssignCustomDomains,
    };
  }

  if (target?.id !== candidateId && (target?.id ?? null) !== previousId) {
    throw new Error(
      `Vercel production target drifted before promotion (active ${target?.id ?? "none"}, expected ${previousId ?? "none"}); refusing to overwrite it`,
    );
  }

  let promotionError: unknown;
  try {
    // The candidate may already own the production pointer while a custom
    // domain is still assigned elsewhere (notably with autoAssignCustomDomains
    // disabled). Send this one explicit promotion when the full target+alias
    // invariant is not already true; never repeat it after an ambiguous result.
    await client.promoteDeployment(candidateId);
  } catch (error) {
    if (error instanceof VercelApiError && error.status >= 400 && error.status < 500) {
      throw new Error(`Vercel rejected promotion (${error.status}); no retry was attempted`);
    }
    // Promotion may have succeeded even if the response was lost. Reconcile
    // through GETs below; never repeat the mutating POST automatically.
    promotionError = error;
  }

  const deadline = now() + timeoutMs;
  let lastReadError: unknown;
  while (now() <= deadline) {
    const remainingMs = deadline - now();
    if (remainingMs <= 0) break;
    try {
      project = await client.getProject(
        AbortSignal.timeout(Math.max(1, Math.min(30_000, Math.ceil(remainingMs)))),
      );
      if (project.id !== projectId) {
        throw new Error(`Vercel returned project ${project.id}, expected ${projectId}`);
      }
      target = activeProductionTarget(project);
      if (now() > deadline) {
        lastReadError = new Error(
          "Vercel project read exceeded the promotion verification deadline",
        );
        break;
      }
      if (productionTargetMatches(project, candidateId, requiredHosts)) {
        return {
          deploymentId: candidateId,
          aliases: target?.alias ?? [],
          autoAssignCustomDomains: project.autoAssignCustomDomains,
        };
      }
      if (target?.id && target.id !== previousId && target.id !== candidateId) {
        throw new Error(
          `Vercel production target changed to ${target.id} during promotion; refusing to overwrite it`,
        );
      }
      lastReadError = undefined;
    } catch (error) {
      // A target-drift error is definitive; transient API errors are retried
      // only as reads until the bounded deadline.
      if (error instanceof Error && error.message.includes("changed to ")) throw error;
      lastReadError = error;
    }
    if (now() >= deadline) break;
    await sleep(Math.min(pollMs, Math.max(0, deadline - now())));
  }

  const activeId = target?.id ?? "none";
  const cause =
    promotionError instanceof Error ? `; promote response: ${promotionError.message}` : "";
  const read = lastReadError instanceof Error ? `; last read: ${lastReadError.message}` : "";
  throw new Error(
    `Vercel promotion is unverified for ${candidateId} (active target ${activeId}; required aliases ${requiredHosts.join(", ")})${cause}${read}. Reconcile project target and aliases before retrying; no smoke was run`,
  );
}

export class VercelApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "VercelApiError";
  }
}

export class VercelRollbackNotAppliedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VercelRollbackNotAppliedError";
  }
}

/** Read-only rollback preflight before the caller changes delivery-freeze ownership. */
export async function verifyRollbackCurrentTarget(options: {
  client: VercelApiClient;
  projectId: string;
  expectedCurrentId: string;
  expectedCurrentSha?: string;
}): Promise<void> {
  const { client, projectId, expectedCurrentId, expectedCurrentSha } = options;
  try {
    const project = await client.getProject();
    if (project.id !== projectId) {
      throw new Error(`Vercel returned project ${project.id}, expected ${projectId}`);
    }
    const activeId = activeProductionTarget(project)?.id ?? null;
    if (activeId !== expectedCurrentId) {
      throw new Error(
        `Vercel production target drifted before rollback (active ${activeId ?? "none"}, expected ${expectedCurrentId})`,
      );
    }
    if (expectedCurrentSha) {
      const deployment = await client.getDeployment(expectedCurrentId);
      if (deployment.id !== expectedCurrentId || deployment.readyState !== "READY") {
        throw new Error(
          `Expected current deployment ${expectedCurrentId} is not the matching READY target`,
        );
      }
      assertDeploymentIdentity(deployment, projectId, expectedCurrentSha);
    }
  } catch (error) {
    if (error instanceof VercelRollbackNotAppliedError) throw error;
    throw new VercelRollbackNotAppliedError(
      `Rollback preflight failed before changing the delivery freeze (${error instanceof Error ? error.message : String(error)})`,
    );
  }
}

export interface RollbackAndVerifyOptions {
  client: VercelApiClient;
  projectId: string;
  targetId: string;
  expectedCurrentId: string;
  expectedHosts: string[];
  timeoutMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/** Roll back once, then reconcile the exact target and configured aliases. */
export async function rollbackAndVerifyProductionTarget(
  options: RollbackAndVerifyOptions,
): Promise<
  ProductionTargetVerification & { sha: string; autoAssignCustomDomainsBefore?: boolean }
> {
  const {
    client,
    projectId,
    targetId,
    expectedCurrentId,
    expectedHosts,
    timeoutMs = 90_000,
    pollMs = 2_000,
    sleep = defaultSleep,
    now = Date.now,
  } = options;
  if (targetId === expectedCurrentId) {
    throw new VercelRollbackNotAppliedError(
      "Rollback target is already the expected active production deployment; no Vercel mutation was sent",
    );
  }
  let targetDeployment: VercelDeployment;
  let project: VercelProject;
  let sha: string;
  let hosts: string[];
  let autoAssignCustomDomainsBefore: boolean | undefined;
  let activeId: string | null;
  try {
    if (!targetId || !expectedCurrentId) {
      throw new Error("Rollback target and expected current production target are required");
    }
    targetDeployment = await client.getDeployment(targetId);
    if (targetDeployment.id !== targetId) {
      throw new Error(`Vercel returned ${targetDeployment.id} for rollback target ${targetId}`);
    }
    if (targetDeployment.readyState !== "READY") {
      throw new Error(`Rollback target ${targetId} is ${targetDeployment.readyState}, not READY`);
    }
    const commitSha = deploymentCommitSha(targetDeployment);
    if (!commitSha) throw new Error(`Rollback target ${targetId} does not expose its Git SHA`);
    assertDeploymentIdentity(targetDeployment, projectId, commitSha);
    sha = commitSha;
    hosts = expectedHosts.map(normalizeHost).filter(Boolean);
    if (!hosts.length) throw new Error("At least one production hostname is required for rollback");

    project = await client.getProject();
    if (project.id !== projectId) {
      throw new Error(`Vercel returned project ${project.id}, expected ${projectId}`);
    }
    autoAssignCustomDomainsBefore = project.autoAssignCustomDomains;
    if (
      project.autoAssignCustomDomains === false &&
      !hostsOwnedByAliases(targetDeployment.alias, hosts)
    ) {
      throw new VercelRollbackNotAppliedError(
        `Rollback target ${targetId} does not own ${hosts.join(
          ", ",
        )} and autoAssignCustomDomains=false; no rollback request was sent`,
      );
    }
    activeId = activeProductionTarget(project)?.id ?? null;
    if (activeId === targetId && activeId !== expectedCurrentId) {
      throw new VercelRollbackNotAppliedError(
        `Rollback destination ${targetId} is already active but differs from the expected current target ${expectedCurrentId}; no rollback request was sent`,
      );
    }
    if (
      !productionTargetMatches(project, targetId, hosts) &&
      activeId !== expectedCurrentId &&
      activeId !== targetId
    ) {
      throw new Error(
        `Vercel production target drifted before rollback (active ${activeId ?? "none"}, expected ${expectedCurrentId}); refusing to overwrite it`,
      );
    }
  } catch (error) {
    if (error instanceof VercelRollbackNotAppliedError) throw error;
    throw new VercelRollbackNotAppliedError(
      `Rollback precondition failed; no Vercel mutation was sent (${error instanceof Error ? error.message : String(error)})`,
    );
  }

  if (productionTargetMatches(project, targetId, hosts)) {
    return {
      deploymentId: targetId,
      aliases: activeProductionTarget(project)?.alias ?? [],
      autoAssignCustomDomains: project.autoAssignCustomDomains,
      autoAssignCustomDomainsBefore,
      sha,
    };
  }
  let rollbackError: unknown;
  const alreadyActive = activeId === targetId;
  const mutationSent = !alreadyActive;
  if (mutationSent) {
    try {
      await client.rollbackDeployment(targetId);
    } catch (error) {
      if (error instanceof VercelApiError && error.status >= 400 && error.status < 500) {
        throw new VercelRollbackNotAppliedError(
          `Vercel rejected rollback (${error.status}); no retry was attempted`,
        );
      }
      rollbackError = error;
    }
  }

  const deadline = now() + timeoutMs;
  let lastReadError: unknown;
  while (now() <= deadline) {
    const remainingMs = deadline - now();
    if (remainingMs <= 0) break;
    try {
      project = await client.getProject(
        AbortSignal.timeout(Math.max(1, Math.min(30_000, Math.ceil(remainingMs)))),
      );
      if (project.id !== projectId) {
        throw new Error(`Vercel returned project ${project.id}, expected ${projectId}`);
      }
      const target = activeProductionTarget(project);
      activeId = target?.id ?? null;
      if (now() > deadline) {
        lastReadError = new Error(
          "Vercel project read exceeded the rollback verification deadline",
        );
        break;
      }
      if (productionTargetMatches(project, targetId, hosts)) {
        return {
          deploymentId: targetId,
          aliases: target?.alias ?? [],
          autoAssignCustomDomains: project.autoAssignCustomDomains,
          autoAssignCustomDomainsBefore,
          sha,
        };
      }
      if (activeId !== null && activeId !== expectedCurrentId && activeId !== targetId) {
        throw new Error(`Vercel production target changed to ${activeId} during rollback`);
      }
      lastReadError = undefined;
    } catch (error) {
      if (error instanceof Error && error.message.includes("changed to ")) {
        if (!mutationSent) {
          throw new VercelRollbackNotAppliedError(
            `Rollback target was already active and no rollback request was sent (${error.message})`,
          );
        }
        throw error;
      }
      lastReadError = error;
    }
    if (now() >= deadline) break;
    await sleep(Math.min(pollMs, Math.max(0, deadline - now())));
  }
  const cause =
    rollbackError instanceof Error ? `; rollback response: ${rollbackError.message}` : "";
  const read = lastReadError instanceof Error ? `; last read: ${lastReadError.message}` : "";
  const detail = `Vercel rollback is unverified for ${targetId} (active ${activeId ?? "none"}; required aliases ${hosts.join(", ")})${cause}${read}; no rollback smoke was run`;
  if (!mutationSent) {
    throw new VercelRollbackNotAppliedError(`${detail}; no rollback request was sent`);
  }
  throw new Error(detail);
}

async function vercel<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`https://api.vercel.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: init.signal ?? AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new VercelApiError(response.status, `Vercel API ${path} failed (${response.status})`);
  }
  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Vercel API ${path} returned invalid JSON`);
  }
}

export function createVercelApiClient(
  projectId: string,
  teamId: string,
  token: string,
): VercelApiClient {
  const scope = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  return {
    getProject: (signal) =>
      vercel<VercelProject>(`/v9/projects/${encodeURIComponent(projectId)}${scope}`, token, {
        signal,
      }),
    createDeployment: (request) =>
      vercel<VercelDeployment>(request.url.replace("https://api.vercel.com", ""), token, {
        method: "POST",
        body: JSON.stringify(request.body),
      }),
    getDeployment: (id, signal) =>
      vercel<VercelDeployment>(`/v13/deployments/${encodeURIComponent(id)}${scope}`, token, {
        signal,
      }),
    listProductionDeployments: async (signal) => {
      const params = new URLSearchParams({
        projectId,
        target: "production",
        state: "READY",
        limit: "20",
      });
      if (teamId) params.set("teamId", teamId);
      const result = await vercel<{ deployments?: VercelDeployment[] }>(
        `/v6/deployments?${params.toString()}`,
        token,
        { signal },
      );
      return result.deployments ?? [];
    },
    promoteDeployment: async (id) => {
      const request = buildPromoteRequest(projectId, id, teamId);
      await vercel<unknown>(request.url.replace("https://api.vercel.com", ""), token, {
        method: request.method,
      });
    },
    rollbackDeployment: async (id) => {
      const request = buildRollbackRequest(projectId, id, teamId);
      await vercel<unknown>(request.url.replace("https://api.vercel.com", ""), token, {
        method: request.method,
      });
    },
  };
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

export function requiredProductionHosts(): string[] {
  const hosts = expectedProductionHosts(
    argValue("--base-url") ?? process.env.APP_URL ?? process.env.PROD_APP_URL,
    process.env.NEXT_PUBLIC_APP_URL ?? process.env.PROD_NEXT_PUBLIC_APP_URL,
  );
  if (!hosts.length) {
    throw new Error("A public production URL is required to verify Vercel aliases");
  }
  return hosts;
}

async function waitUntilReady(
  client: VercelApiClient,
  initial: VercelDeployment,
  projectId: string,
  sha: string,
  timeoutMs = 15 * 60_000,
  pollMs = 5_000,
): Promise<VercelDeployment> {
  const deadline = Date.now() + timeoutMs;
  let current = await client.getDeployment(initial.id);
  if (current.id !== initial.id) {
    throw new Error(`Vercel returned deployment ${current.id} while reading ${initial.id}`);
  }
  assertDeploymentIdentity(current, projectId, sha);
  while (Date.now() <= deadline) {
    const status = evaluateDeploymentState(current.readyState);
    if (status === "ready") {
      assertDeploymentIdentity(current, projectId, sha);
      return current;
    }
    if (status === "failed") {
      throw new Error(`Vercel deployment ${current.id} ended in ${current.readyState}`);
    }
    if (Date.now() >= deadline) break;
    await defaultSleep(pollMs);
    current = await client.getDeployment(initial.id);
    assertDeploymentIdentity(current, projectId, sha);
  }
  throw new Error(`Vercel deployment ${initial.id} did not become READY before timeout`);
}

export async function main(): Promise<void> {
  if (process.argv.includes("--rollback")) {
    throw new Error(
      "--rollback is disabled; use scripts/deploy/rollback.ts so delivery-claim and compatibility guards run",
    );
  }
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA;
  if (!tag || !sha) {
    console.error("[release:vercel] --tag and --sha are required");
    process.exit(1);
  }

  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  const teamId = process.env.VERCEL_ORG_ID ?? "";
  if (!token || !projectId) {
    console.error("[release:vercel] VERCEL_TOKEN and VERCEL_PROJECT_ID are required");
    process.exit(1);
  }
  const expectedHosts = requiredProductionHosts();
  const client = createVercelApiClient(projectId, teamId, token);
  const project = await client.getProject();
  if (project.id !== projectId) {
    throw new Error(`Vercel returned project ${project.id}, expected ${projectId}`);
  }
  const settings = evaluateProductionSettings(project);
  if (!settings.ok) {
    throw new Error(
      `Production project settings are not release-safe: ${settings.failures.join("; ")}`,
    );
  }
  const rollbackTarget = await resolveKnownGoodRollbackTarget({
    client,
    projectId,
    project,
    expectedHosts,
  });
  const previousId = rollbackTarget?.id ?? null;
  const deploymentBase = {
    previousId,
    previousAliases: rollbackTarget?.aliases,
    previousVerified: Boolean(rollbackTarget),
    previousSha: rollbackTarget?.sha ?? undefined,
    sha,
    expectedHosts,
    autoAssignCustomDomainsBefore: project.autoAssignCustomDomains,
    projectSettings: {
      autoAssignCustomDomains: settings.autoAssignCustomDomains,
      createDeployments: settings.createDeployments,
    },
  };
  const request = buildCreateDeploymentRequest(project, sha, teamId);

  if (process.argv.includes("--dry-run")) {
    console.log(
      `[release:vercel] dry-run create ${project.name} for ${sha}; active production target ${previousId ?? "none"}; verify aliases ${expectedHosts.join(", ")}`,
    );
    return;
  }

  const priorState = readState(tag);
  if (priorState?.deployment) {
    const attempt = priorState.deployment.id
      ? `deployment ${priorState.deployment.id}`
      : `status ${priorState.deployment.status ?? "unknown"}`;
    throw new Error(
      `Release state already records ${attempt} for ${priorState.sha}; reconcile that Vercel deployment before creating another`,
    );
  }

  updateState(tag, sha, {
    deployment: {
      ...deploymentBase,
      status: "creating",
    },
  });

  let deployment: VercelDeployment;
  try {
    deployment = await client.createDeployment(request);
  } catch (error) {
    updateState(tag, sha, {
      deployment: {
        ...deploymentBase,
        status:
          error instanceof VercelApiError && error.status >= 400 && error.status < 500
            ? "creation-failed"
            : "creation-unknown",
      },
    });
    const detail = error instanceof Error ? error.message : String(error);
    if (error instanceof VercelApiError && error.status >= 400 && error.status < 500) {
      throw new Error(
        `Vercel rejected deployment creation (${error.status}); no retry was attempted (${detail})`,
      );
    }
    throw new Error(
      `Vercel create outcome is unknown; inspect project deployments before retrying (${detail})`,
    );
  }
  if (!deployment.id) throw new Error("Vercel returned a deployment without an ID");
  updateState(tag, sha, {
    deployment: {
      ...deploymentBase,
      id: deployment.id,
      url: deployment.url,
      status: "building",
    },
  });

  const ready = await waitUntilReady(client, deployment, projectId, sha);
  const readyUrl = ready.url.startsWith("http") ? ready.url : `https://${ready.url}`;
  const aliasProblem = promotionAliasProblem(project, ready.alias, expectedHosts);
  if (aliasProblem) throw new Error(aliasProblem);
  updateState(tag, sha, {
    deployment: {
      ...deploymentBase,
      id: ready.id,
      url: readyUrl,
      status: "promoting",
    },
  });

  let verified: ProductionTargetVerification;
  try {
    verified = await promoteAndVerifyProductionTarget({
      client,
      projectId,
      candidateId: ready.id,
      previousId,
      expectedHosts,
    });
  } catch (error) {
    updateState(tag, sha, {
      deployment: {
        ...deploymentBase,
        id: ready.id,
        url: readyUrl,
        status: "promotion-unverified",
        reconciliation: {
          attempted: false,
          status: "quarantined",
          detail:
            error instanceof Error
              ? error.message
              : "promotion verification failed; manual reconciliation required",
        },
      },
    });
    throw error;
  }
  updateState(tag, sha, {
    deployment: {
      ...deploymentBase,
      id: ready.id,
      url: readyUrl,
      status: "verified",
      activeTargetId: verified.deploymentId,
      verifiedAliases: verified.aliases,
      autoAssignCustomDomainsAfter: verified.autoAssignCustomDomains,
    },
  });
  if (
    project.autoAssignCustomDomains !== undefined &&
    verified.autoAssignCustomDomains !== undefined &&
    project.autoAssignCustomDomains !== verified.autoAssignCustomDomains
  ) {
    console.warn(
      `[release:vercel] note: autoAssignCustomDomains changed ${project.autoAssignCustomDomains} -> ${verified.autoAssignCustomDomains} during promotion`,
    );
  }
  if (verified.autoAssignCustomDomains === true) {
    console.warn(
      "[release:vercel] autoAssignCustomDomains is enabled; verify Vercel production-branch auto-deploy behavior before the next production push. This workflow does not change the project setting.",
    );
  }
  const output = process.env.GITHUB_OUTPUT;
  if (output) {
    fs.appendFileSync(
      output,
      `deployment_id=${ready.id}\ndeployment_url=${readyUrl}\ndeployment_sha=${sha}\nprevious_deployment_id=${previousId ?? ""}\nproduction_hosts=${expectedHosts.join(",")}\nverified_aliases=${verified.aliases.join(",")}\n`,
    );
  }
  console.log(
    `[release:vercel] promoted and verified ${ready.id} (${sha}) serving ${expectedHosts.join(", ")} ${readyUrl}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[release:vercel] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
