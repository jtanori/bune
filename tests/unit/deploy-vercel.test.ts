import { describe, expect, it, vi } from "vitest";
import {
  buildCreateDeploymentRequest,
  buildRollbackRequest,
  evaluateDeploymentState,
  expectedProductionHosts,
  assertDeploymentIdentity,
  VercelApiError,
  VercelRollbackNotAppliedError,
  promoteAndVerifyProductionTarget,
  promotionAliasProblem,
  rollbackAndVerifyProductionTarget,
  resolveKnownGoodRollbackTarget,
  verifyRollbackCurrentTarget,
  verifySmokeDeploymentTarget,
  main as runVercelDeployment,
  type VercelApiClient,
  type VercelProject,
} from "../../scripts/deploy/vercel";

describe("Unit: Vercel exact-SHA deploy requests (REL2-AC-07)", () => {
  const project = {
    id: "prj_123",
    name: "commerce",
    link: { repoId: 456, orgId: "org_1", type: "github" },
  };

  it("creates a production deployment for the exact SHA, not a branch", () => {
    const request = buildCreateDeploymentRequest(project, "abc123", "org_1");
    expect(request.url).toContain("/v13/deployments");
    expect(request.url).toContain("teamId=org_1");
    expect(request.body).toMatchObject({
      name: "commerce",
      project: "prj_123",
      target: "production",
      gitSource: { type: "github", repoId: 456, ref: "abc123" },
    });
  });

  it("requires every configured production URL to be a valid HTTPS origin", () => {
    expect(expectedProductionHosts("https://shop.example.com", undefined)).toEqual([
      "shop.example.com",
    ]);
    expect(() => expectedProductionHosts("https://shop.example.com", "https://")).toThrow(
      /Invalid configured production URL/,
    );
    expect(() => expectedProductionHosts("http://shop.example.com")).toThrow(/public HTTPS origin/);
  });

  it("rejects IP literals, single-label names, and special-use/reserved DNS names", () => {
    for (const origin of [
      "https://192.168.1.10",
      "https://8.8.8.8",
      "https://[2001:db8::1]",
      "https://localhost",
      "https://api.internal",
      "https://shop.local",
      "https://shop.test",
      "https://shop.invalid",
      "https://shop.example",
      "https://shop.home.arpa",
      "https://shop.onion",
      "https://intranet",
      "https://shop..example.com",
      "https://-shop.example.com",
    ]) {
      expect(() => expectedProductionHosts(origin)).toThrow(/public HTTPS origin/);
    }
    expect(expectedProductionHosts("https://shop.example.com")).toEqual(["shop.example.com"]);
  });

  it("does not make Vercel API requests when configured production host validation fails", async () => {
    const originalArgv = process.argv;
    const fetchMock = vi.fn();
    try {
      process.argv = ["node", "scripts/deploy/vercel.ts", "--tag", "invalid-host", "--sha", "abc"];
      vi.stubEnv("VERCEL_TOKEN", "test-token");
      vi.stubEnv("VERCEL_PROJECT_ID", "prj_test");
      vi.stubEnv("VERCEL_ORG_ID", "");
      vi.stubEnv("APP_URL", "https://192.168.1.10");
      vi.stubEnv("PROD_APP_URL", "");
      vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
      vi.stubEnv("PROD_NEXT_PUBLIC_APP_URL", "");
      vi.stubGlobal("fetch", fetchMock);

      await expect(runVercelDeployment()).rejects.toThrow(/public HTTPS origin/);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      process.argv = originalArgv;
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("fails when the project has no Git link", () => {
    expect(() => buildCreateDeploymentRequest({ id: "prj_1", name: "x" }, "abc", "org")).toThrow(
      /linked Git repository/,
    );
  });

  it("classifies READY, failed, and pending states", () => {
    expect(evaluateDeploymentState("READY")).toBe("ready");
    expect(evaluateDeploymentState("ERROR")).toBe("failed");
    expect(evaluateDeploymentState("CANCELED")).toBe("failed");
    expect(evaluateDeploymentState("BUILDING")).toBe("pending");
    expect(evaluateDeploymentState("QUEUED")).toBe("pending");
  });

  it("rejects deployments with the wrong project or exact commit SHA", () => {
    const deployment = {
      id: "dpl_1",
      url: "commerce.vercel.app",
      readyState: "READY",
      projectId: "prj_123",
      target: "production",
      gitSource: { sha: "abc123" },
    };
    expect(() => assertDeploymentIdentity(deployment, "prj_other", "abc123")).toThrow(
      /belongs to project/,
    );
    expect(() => assertDeploymentIdentity(deployment, "prj_123", "def456")).toThrow(
      /expected def456/,
    );
    expect(() =>
      assertDeploymentIdentity({ ...deployment, gitSource: {} }, "prj_123", "abc123"),
    ).toThrow(/does not expose its Git SHA/);
    expect(() =>
      assertDeploymentIdentity(
        { ...deployment, gitSource: { ref: "main" }, meta: { gitCommitSha: "abc123" } },
        "prj_123",
        "abc123",
      ),
    ).not.toThrow();
  });

  it("builds the rollback request with the team scope", () => {
    const request = buildRollbackRequest("prj_123", "dpl_1", "org_1");
    expect(request.method).toBe("POST");
    expect(request.url).toBe(
      "https://api.vercel.com/v9/projects/prj_123/rollback/dpl_1?teamId=org_1",
    );
  });
});

const previousProject: VercelProject = {
  id: "prj_123",
  name: "commerce",
  autoAssignCustomDomains: true,
  targets: { production: { id: "dpl_previous", alias: ["old.example.com"] } },
};
const candidateProject: VercelProject = {
  ...previousProject,
  targets: { production: { id: "dpl_candidate", alias: ["shop.example.com"] } },
};

function apiClient(overrides: Partial<VercelApiClient> = {}): VercelApiClient {
  return {
    getProject: vi.fn(async () => previousProject),
    createDeployment: vi.fn(),
    getDeployment: vi.fn(),
    listProductionDeployments: vi.fn(async () => []),
    promoteDeployment: vi.fn(async () => {}),
    rollbackDeployment: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("Unit: Vercel production promotion verification (ISS-269)", () => {
  it("does not promote again when candidate and all aliases are already verified", async () => {
    const promote = vi.fn();
    const client = apiClient({
      getProject: vi.fn(async () => candidateProject),
      promoteDeployment: promote,
    });
    const result = await promoteAndVerifyProductionTarget({
      client,
      projectId: "prj_123",
      candidateId: "dpl_candidate",
      previousId: "dpl_previous",
      expectedHosts: ["shop.example.com"],
    });
    expect(result.deploymentId).toBe("dpl_candidate");
    expect(promote).not.toHaveBeenCalled();
  });

  it("promotes once when the candidate pointer is active but required aliases are missing", async () => {
    const aliasPending = {
      ...candidateProject,
      targets: { production: { id: "dpl_candidate", alias: [] } },
    };
    const reads = [aliasPending, candidateProject];
    const client = apiClient({ getProject: vi.fn(async () => reads.shift() ?? candidateProject) });
    const promote = client.promoteDeployment;
    let now = 0;
    const result = await promoteAndVerifyProductionTarget({
      client,
      projectId: "prj_123",
      candidateId: "dpl_candidate",
      previousId: "dpl_previous",
      expectedHosts: ["https://shop.example.com/path"],
      timeoutMs: 5,
      pollMs: 1,
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
    });
    expect(result.deploymentId).toBe("dpl_candidate");
    expect(result.aliases).toEqual(["shop.example.com"]);
    expect(promote).toHaveBeenCalledTimes(1);
  });

  it("reconciles a lost promotion response without retrying the mutating request", async () => {
    let project = previousProject;
    const promote = vi.fn(async () => {
      project = candidateProject;
      throw new Error("socket closed after POST");
    });
    const client = apiClient({
      getProject: vi.fn(async () => project),
      promoteDeployment: promote,
    });
    const result = await promoteAndVerifyProductionTarget({
      client,
      projectId: "prj_123",
      candidateId: "dpl_candidate",
      previousId: "dpl_previous",
      expectedHosts: ["shop.example.com"],
    });
    expect(result.deploymentId).toBe("dpl_candidate");
    expect(promote).toHaveBeenCalledTimes(1);
  });

  it("stops immediately on a definite promotion rejection", async () => {
    const client = apiClient({
      promoteDeployment: vi.fn(async () => {
        throw new VercelApiError(403, "forbidden");
      }),
    });
    let sleeps = 0;
    await expect(
      promoteAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        candidateId: "dpl_candidate",
        previousId: "dpl_previous",
        expectedHosts: ["shop.example.com"],
        sleep: async () => {
          sleeps += 1;
        },
      }),
    ).rejects.toThrow(/rejected promotion \(403\)/);
    expect(sleeps).toBe(0);
  });

  it("refuses to overwrite a target changed since the pre-deploy snapshot", async () => {
    const promote = vi.fn();
    const client = apiClient({
      getProject: vi.fn(async () => ({
        ...previousProject,
        targets: { production: { id: "dpl_manual", alias: ["shop.example.com"] } },
      })),
      promoteDeployment: promote,
    });
    await expect(
      promoteAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        candidateId: "dpl_candidate",
        previousId: "dpl_previous",
        expectedHosts: ["shop.example.com"],
      }),
    ).rejects.toThrow(/drifted before promotion/);
    expect(promote).not.toHaveBeenCalled();
  });

  it("rejects a matching read that completes after the verification deadline", async () => {
    let now = 0;
    let reads = 0;
    const client = apiClient({
      getProject: vi.fn(async () => {
        reads += 1;
        if (reads === 1) return previousProject;
        now = 6;
        return candidateProject;
      }),
    });
    await expect(
      promoteAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        candidateId: "dpl_candidate",
        previousId: "dpl_previous",
        expectedHosts: ["shop.example.com"],
        timeoutMs: 5,
        now: () => now,
        sleep: async () => {},
      }),
    ).rejects.toThrow(/promotion is unverified/);
  });

  it("stops polling if another actor replaces the target during alias propagation", async () => {
    const candidateWithoutAliases = {
      ...candidateProject,
      targets: { production: { id: "dpl_candidate", alias: [] } },
    };
    const changedTarget: VercelProject = {
      ...candidateProject,
      targets: { production: { id: "dpl_manual", alias: ["shop.example.com"] } },
    };
    const reads = [previousProject, candidateWithoutAliases, changedTarget];
    const client = apiClient({ getProject: vi.fn(async () => reads.shift() ?? changedTarget) });
    let now = 0;
    await expect(
      promoteAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        candidateId: "dpl_candidate",
        previousId: "dpl_previous",
        expectedHosts: ["shop.example.com"],
        timeoutMs: 10,
        pollMs: 1,
        now: () => now,
        sleep: async (ms) => {
          now += ms;
        },
      }),
    ).rejects.toThrow(/changed to dpl_manual during promotion/);
  });

  it("fails closed when the active candidate never receives every configured alias", async () => {
    const activeWithoutAlias = {
      ...candidateProject,
      targets: { production: { id: "dpl_candidate", alias: [] } },
    };
    const client = apiClient({ getProject: vi.fn(async () => activeWithoutAlias) });
    let now = 0;
    await expect(
      promoteAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        candidateId: "dpl_candidate",
        previousId: "dpl_previous",
        expectedHosts: ["shop.example.com"],
        timeoutMs: 2,
        pollMs: 1,
        now: () => now,
        sleep: async (ms) => {
          now += ms;
        },
      }),
    ).rejects.toThrow(/promotion is unverified/);
  });
});

describe("Unit: Vercel smoke target verification (ISS-269)", () => {
  const deployment = {
    id: "dpl_candidate",
    url: "candidate.vercel.app",
    readyState: "READY",
    target: "production",
    projectId: "prj_123",
    gitSource: { sha: "abc123" },
  };

  it("requires exact deployment identity, active production pointer, and every alias", async () => {
    const client = apiClient({
      getProject: vi.fn(async () => candidateProject),
      getDeployment: vi.fn(async () => deployment),
    });
    await expect(
      verifySmokeDeploymentTarget({
        client,
        projectId: "prj_123",
        deploymentId: "dpl_candidate",
        sha: "abc123",
        expectedHosts: ["shop.example.com"],
      }),
    ).resolves.toMatchObject({ deploymentId: "dpl_candidate", aliases: ["shop.example.com"] });

    await expect(
      verifySmokeDeploymentTarget({
        client,
        projectId: "prj_123",
        deploymentId: "dpl_candidate",
        sha: "wrong-sha",
        expectedHosts: ["shop.example.com"],
      }),
    ).rejects.toThrow(/expected wrong-sha/);
    await expect(
      verifySmokeDeploymentTarget({
        client,
        projectId: "prj_123",
        deploymentId: "dpl_candidate",
        sha: "abc123",
        expectedHosts: ["missing.example.com"],
      }),
    ).rejects.toThrow(/not the active production target/);
  });
});

describe("Unit: Vercel rollback target and alias verification (ISS-269)", () => {
  it("preflights the expected current target and exact identity for interrupted promotion recovery", async () => {
    const candidateDeployment = {
      id: "dpl_candidate",
      url: "candidate.vercel.app",
      readyState: "READY",
      target: "production",
      projectId: "prj_123",
      gitSource: { sha: "abc123" },
    };
    const client = apiClient({
      getProject: vi.fn(async () => candidateProject),
      getDeployment: vi.fn(async () => candidateDeployment),
    });
    await expect(
      verifyRollbackCurrentTarget({
        client,
        projectId: "prj_123",
        expectedCurrentId: "dpl_candidate",
        expectedCurrentSha: "abc123",
      }),
    ).resolves.toBeUndefined();

    const wrongShaClient = apiClient({
      getProject: vi.fn(async () => candidateProject),
      getDeployment: vi.fn(async () => ({ ...candidateDeployment, gitSource: { sha: "wrong" } })),
    });
    await expect(
      verifyRollbackCurrentTarget({
        client: wrongShaClient,
        projectId: "prj_123",
        expectedCurrentId: "dpl_candidate",
        expectedCurrentSha: "abc123",
      }),
    ).rejects.toBeInstanceOf(VercelRollbackNotAppliedError);

    const staleClient = apiClient({ getProject: vi.fn(async () => previousProject) });
    await expect(
      verifyRollbackCurrentTarget({
        client: staleClient,
        projectId: "prj_123",
        expectedCurrentId: "dpl_candidate",
      }),
    ).rejects.toThrow(/drifted before rollback/);
    expect(staleClient.rollbackDeployment).not.toHaveBeenCalled();
  });

  it("rejects the expected active target before any Vercel API read or mutation", async () => {
    const client = apiClient();
    await expect(
      rollbackAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        targetId: "dpl_candidate",
        expectedCurrentId: "dpl_candidate",
        expectedHosts: ["shop.example.com"],
      }),
    ).rejects.toThrow(/already the expected active production deployment/);
    expect(client.getProject).not.toHaveBeenCalled();
    expect(client.getDeployment).not.toHaveBeenCalled();
    expect(client.rollbackDeployment).not.toHaveBeenCalled();
    expect(client.promoteDeployment).not.toHaveBeenCalled();
  });

  it("rejects an already-active destination when it differs from the expected current snapshot", async () => {
    const activeDestination: VercelProject = {
      ...previousProject,
      targets: { production: { id: "dpl_previous", alias: ["shop.example.com"] } },
    };
    const deployment = {
      id: "dpl_previous",
      url: "previous.vercel.app",
      readyState: "READY",
      target: "production",
      projectId: "prj_123",
      gitSource: { sha: "abc123" },
    };
    const rollback = vi.fn();
    const client = apiClient({
      getProject: vi.fn(async () => activeDestination),
      getDeployment: vi.fn(async () => deployment),
      rollbackDeployment: rollback,
    });
    await expect(
      rollbackAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        targetId: "dpl_previous",
        expectedCurrentId: "dpl_candidate",
        expectedHosts: ["shop.example.com"],
      }),
    ).rejects.toBeInstanceOf(VercelRollbackNotAppliedError);
    expect(rollback).not.toHaveBeenCalled();
  });

  it("verifies the rollback deployment SHA, active pointer, and aliases", async () => {
    let project = candidateProject;
    const rollbackTargetProject: VercelProject = {
      ...previousProject,
      targets: { production: { id: "dpl_previous", alias: ["shop.example.com"] } },
    };
    const deployment = {
      id: "dpl_previous",
      url: "previous.vercel.app",
      readyState: "READY",
      target: "production",
      projectId: "prj_123",
      gitSource: { sha: "abc123" },
    };
    const rollback = vi.fn(async () => {
      project = rollbackTargetProject;
    });
    const client = apiClient({
      getProject: vi.fn(async () => project),
      getDeployment: vi.fn(async () => deployment),
      rollbackDeployment: rollback,
    });
    const result = await rollbackAndVerifyProductionTarget({
      client,
      projectId: "prj_123",
      targetId: "dpl_previous",
      expectedCurrentId: "dpl_candidate",
      expectedHosts: ["shop.example.com"],
    });
    expect(result).toMatchObject({ deploymentId: "dpl_previous", sha: "abc123" });
    expect(result.aliases).toContain("shop.example.com");
    expect(rollback).toHaveBeenCalledTimes(1);
  });

  it("reconciles a lost rollback response without repeating the POST", async () => {
    let project = candidateProject;
    const targetProject: VercelProject = {
      ...previousProject,
      targets: { production: { id: "dpl_previous", alias: ["shop.example.com"] } },
    };
    const deployment = {
      id: "dpl_previous",
      url: "previous.vercel.app",
      readyState: "READY",
      target: "production",
      projectId: "prj_123",
      gitSource: { sha: "abc123" },
    };
    const rollback = vi.fn(async () => {
      project = targetProject;
      throw new Error("connection closed after request");
    });
    const client = apiClient({
      getProject: vi.fn(async () => project),
      getDeployment: vi.fn(async () => deployment),
      rollbackDeployment: rollback,
    });
    const result = await rollbackAndVerifyProductionTarget({
      client,
      projectId: "prj_123",
      targetId: "dpl_previous",
      expectedCurrentId: "dpl_candidate",
      expectedHosts: ["shop.example.com"],
    });
    expect(result.deploymentId).toBe("dpl_previous");
    expect(rollback).toHaveBeenCalledTimes(1);
  });

  it("restores the no-mutation path when the requested rollback target is already active but aliases are missing", async () => {
    const targetWithoutAlias: VercelProject = {
      ...previousProject,
      targets: { production: { id: "dpl_previous", alias: [] } },
    };
    const deployment = {
      id: "dpl_previous",
      url: "previous.vercel.app",
      readyState: "READY",
      target: "production",
      projectId: "prj_123",
      gitSource: { sha: "abc123" },
    };
    const rollback = vi.fn();
    const client = apiClient({
      getProject: vi.fn(async () => targetWithoutAlias),
      getDeployment: vi.fn(async () => deployment),
      rollbackDeployment: rollback,
    });
    let now = 0;
    await expect(
      rollbackAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        targetId: "dpl_previous",
        expectedCurrentId: "dpl_candidate",
        expectedHosts: ["shop.example.com"],
        timeoutMs: 2,
        pollMs: 1,
        now: () => now,
        sleep: async (ms) => {
          now += ms;
        },
      }),
    ).rejects.toBeInstanceOf(VercelRollbackNotAppliedError);
    expect(rollback).not.toHaveBeenCalled();
  });

  it("classifies a definite rollback rejection as not applied", async () => {
    const deployment = {
      id: "dpl_previous",
      url: "previous.vercel.app",
      readyState: "READY",
      target: "production",
      projectId: "prj_123",
      gitSource: { sha: "abc123" },
    };
    const client = apiClient({
      getProject: vi.fn(async () => candidateProject),
      getDeployment: vi.fn(async () => deployment),
      rollbackDeployment: vi.fn(async () => {
        throw new VercelApiError(403, "forbidden");
      }),
    });
    await expect(
      rollbackAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        targetId: "dpl_previous",
        expectedCurrentId: "dpl_candidate",
        expectedHosts: ["shop.example.com"],
      }),
    ).rejects.toBeInstanceOf(VercelRollbackNotAppliedError);
  });

  it("fails closed when rollback target aliases do not propagate before timeout", async () => {
    const deployment = {
      id: "dpl_previous",
      url: "previous.vercel.app",
      readyState: "READY",
      target: "production",
      projectId: "prj_123",
      gitSource: { sha: "abc123" },
    };
    const client = apiClient({
      getProject: vi.fn(async () => candidateProject),
      getDeployment: vi.fn(async () => deployment),
    });
    let now = 0;
    await expect(
      rollbackAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        targetId: "dpl_previous",
        expectedCurrentId: "dpl_candidate",
        expectedHosts: ["shop.example.com"],
        timeoutMs: 2,
        pollMs: 1,
        now: () => now,
        sleep: async (ms) => {
          now += ms;
        },
      }),
    ).rejects.toThrow(/rollback is unverified/);
  });

  it("refuses a stale rollback before mutating Vercel", async () => {
    const rollback = vi.fn();
    const deployment = {
      id: "dpl_previous",
      url: "previous.vercel.app",
      readyState: "READY",
      target: "production",
      projectId: "prj_123",
      gitSource: { sha: "abc123" },
    };
    const client = apiClient({
      getProject: vi.fn(async () => ({
        ...candidateProject,
        targets: { production: { id: "dpl_manual", alias: ["shop.example.com"] } },
      })),
      getDeployment: vi.fn(async () => deployment),
      rollbackDeployment: rollback,
    });
    await expect(
      rollbackAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        targetId: "dpl_previous",
        expectedCurrentId: "dpl_candidate",
        expectedHosts: ["shop.example.com"],
      }),
    ).rejects.toThrow(/drifted before rollback/);
    expect(rollback).not.toHaveBeenCalled();
  });
});

describe("Unit: known-good rollback target selection", () => {
  const hosts = ["shop.example.com"];
  const project = (targetId: string | null, aliases: string[] = []): VercelProject => ({
    id: "prj_123",
    name: "commerce",
    autoAssignCustomDomains: true,
    targets: targetId ? { production: { id: targetId, alias: aliases } } : undefined,
  });
  const deployment = (id: string, aliases: string[]) => ({
    id,
    url: `${id}.vercel.app`,
    readyState: "READY",
    target: "production",
    projectId: "prj_123",
    alias: aliases,
    gitSource: { sha: "a".repeat(40) },
  });

  it("uses the active target when it owns every production host", async () => {
    const list = vi.fn(async () => []);
    const client = apiClient({
      getDeployment: vi.fn(async () => deployment("dpl_active", hosts)),
      listProductionDeployments: list,
    });
    const result = await resolveKnownGoodRollbackTarget({
      client,
      projectId: "prj_123",
      project: project("dpl_active", hosts),
      expectedHosts: hosts,
    });
    expect(result?.id).toBe("dpl_active");
    expect(list).not.toHaveBeenCalled();
  });

  it("skips an unaliased active target and finds the last alias-owning deployment", async () => {
    const details: Record<string, ReturnType<typeof deployment>> = {
      dpl_active: deployment("dpl_active", []),
      dpl_good: deployment("dpl_good", hosts),
    };
    const client = apiClient({
      getDeployment: vi.fn(async (id: string) => {
        const value = details[id];
        if (!value) throw new Error(`missing deployment ${id}`);
        return value;
      }),
      listProductionDeployments: vi.fn(async () => [
        { id: "dpl_active" } as never,
        { id: "dpl_good" } as never,
      ]),
    });
    const result = await resolveKnownGoodRollbackTarget({
      client,
      projectId: "prj_123",
      project: project("dpl_active", []),
      expectedHosts: hosts,
    });
    expect(result?.id).toBe("dpl_good");
    expect(result?.sha).toBe("a".repeat(40));
  });

  it("refuses to release when no alias-owning production deployment exists", async () => {
    const client = apiClient({
      getDeployment: vi.fn(async () => deployment("dpl_active", [])),
      listProductionDeployments: vi.fn(async () => []),
    });
    await expect(
      resolveKnownGoodRollbackTarget({
        client,
        projectId: "prj_123",
        project: project("dpl_active", []),
        expectedHosts: hosts,
      }),
    ).rejects.toThrow(/No verified alias-owning production deployment/);
  });

  it("returns null for a first release with no production target", async () => {
    const client = apiClient();
    await expect(
      resolveKnownGoodRollbackTarget({
        client,
        projectId: "prj_123",
        project: project(null),
        expectedHosts: hosts,
      }),
    ).resolves.toBeNull();
  });
});

describe("Unit: rollback alias precondition", () => {
  it("refuses an unaliased rollback target before mutation when autoAssign is false", async () => {
    const rollback = vi.fn(async () => {});
    const client = apiClient({
      getProject: vi.fn(async () => ({
        ...previousProject,
        autoAssignCustomDomains: false,
        targets: { production: { id: "dpl_candidate", alias: ["shop.example.com"] } },
      })),
      getDeployment: vi.fn(async () => ({
        id: "dpl_previous",
        url: "dpl_previous.vercel.app",
        readyState: "READY",
        target: "production",
        projectId: "prj_123",
        alias: [],
        gitSource: { sha: "b".repeat(40) },
      })),
      rollbackDeployment: rollback,
    });

    await expect(
      rollbackAndVerifyProductionTarget({
        client,
        projectId: "prj_123",
        targetId: "dpl_previous",
        expectedCurrentId: "dpl_candidate",
        expectedHosts: ["shop.example.com"],
      }),
    ).rejects.toBeInstanceOf(VercelRollbackNotAppliedError);
    expect(rollback).not.toHaveBeenCalled();
  });
});

describe("Unit: promotion alias precondition", () => {
  const hosts = ["shop.example.com"];

  it("refuses to promote an unaliased candidate when autoAssign is false", () => {
    expect(promotionAliasProblem({ autoAssignCustomDomains: false }, [], hosts)).toMatch(
      /refusing to promote an unaliased deployment/,
    );
  });

  it("allows a candidate that already owns the hosts when autoAssign is false", () => {
    expect(promotionAliasProblem({ autoAssignCustomDomains: false }, hosts, hosts)).toBeNull();
  });

  it("allows promotion when autoAssign can assign the hosts", () => {
    expect(promotionAliasProblem({ autoAssignCustomDomains: true }, [], hosts)).toBeNull();
  });
});
