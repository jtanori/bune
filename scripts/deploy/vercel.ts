#!/usr/bin/env npx tsx
/**
 * Vercel exact-SHA deploy/poll/rollback (ISS-128 §F/H).
 *
 * The deployment is created for the promoted Git SHA, never a branch head.
 * All requests are pinned and can be fixture-tested without a real token.
 */
import { updateState } from "./state";

export interface VercelProject {
  id: string;
  name: string;
  link?: { repoId?: string | number; orgId?: string; type?: string };
}

export interface VercelDeployment {
  id: string;
  url: string;
  readyState: string;
  target?: string | null;
  createdAt?: number;
}

export interface CreateDeploymentRequest {
  url: string;
  body: Record<string, unknown>;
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

export type DeploymentPollState = "ready" | "pending" | "failed";

export function evaluateDeploymentState(readyState: string): DeploymentPollState {
  if (readyState === "READY") return "ready";
  if (["ERROR", "CANCELED"].includes(readyState)) return "failed";
  return "pending";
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

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function vercel<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`https://api.vercel.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new Error(`Vercel API ${path} failed (${response.status})`);
  }
  return (await response.json()) as T;
}

async function main(): Promise<void> {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA;
  const rollbackTarget = argValue("--rollback");
  const dryRun = process.argv.includes("--dry-run");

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

  if (rollbackTarget) {
    const state = (await import("./state")).readState(tag);
    const targetId = rollbackTarget === "previous" ? state?.deployment?.previousId : rollbackTarget;
    if (!targetId) {
      console.error("[release:vercel] no previous READY deployment recorded");
      process.exit(1);
    }
    const request = buildRollbackRequest(projectId, targetId, teamId);
    if (dryRun) {
      console.log(`[release:vercel] dry-run rollback ${projectId} -> ${targetId}`);
      return;
    }
    await vercel(request.url, token, { method: request.method });
    updateState(tag, sha, {
      rollback: { attempted: true, status: "promoted", target: targetId },
    });
    console.log(`[release:vercel] rolled back to ${targetId}`);
    return;
  }

  const project = await vercel<VercelProject>(
    `/v9/projects/${encodeURIComponent(projectId)}${teamId ? `?teamId=${encodeURIComponent(teamId)}` : ""}`,
    token,
  );
  const previous = await vercel<{ deployments: VercelDeployment[] }>(
    `/v6/deployments?projectId=${encodeURIComponent(projectId)}&target=production&state=READY&limit=1${
      teamId ? `&teamId=${encodeURIComponent(teamId)}` : ""
    }`,
    token,
  );
  const previousId = previous.deployments[0]?.id ?? null;
  const request = buildCreateDeploymentRequest(project, sha, teamId);

  if (dryRun) {
    console.log(
      `[release:vercel] dry-run create ${project.name} for ${sha} (previous ${previousId ?? "none"})`,
    );
    return;
  }

  const deployment = await vercel<VercelDeployment>(
    request.url.replace("https://api.vercel.com", ""),
    token,
    {
      method: "POST",
      body: JSON.stringify(request.body),
    },
  );

  const deadline = Date.now() + 15 * 60 * 1000;
  let current = deployment;
  while (Date.now() < deadline) {
    const state = evaluateDeploymentState(current.readyState);
    if (state === "ready") break;
    if (state === "failed") {
      throw new Error(`Vercel deployment ${current.id} ended in ${current.readyState}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
    current = await vercel<VercelDeployment>(
      `/v13/deployments/${encodeURIComponent(deployment.id)}${teamId ? `?teamId=${encodeURIComponent(teamId)}` : ""}`,
      token,
    );
  }

  if (evaluateDeploymentState(current.readyState) !== "ready") {
    throw new Error(`Vercel deployment ${deployment.id} did not become READY before timeout`);
  }

  const url = current.url.startsWith("http") ? current.url : `https://${current.url}`;
  updateState(tag, sha, {
    deployment: { id: current.id, url, previousId },
  });
  console.log(`[release:vercel] READY ${current.id} ${url}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[release:vercel] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
