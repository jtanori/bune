import { describe, expect, it } from "vitest";
import {
  buildCreateDeploymentRequest,
  buildRollbackRequest,
  evaluateDeploymentState,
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

  it("builds the rollback request with the team scope", () => {
    const request = buildRollbackRequest("prj_123", "dpl_1", "org_1");
    expect(request.method).toBe("POST");
    expect(request.url).toBe(
      "https://api.vercel.com/v9/projects/prj_123/rollback/dpl_1?teamId=org_1",
    );
  });
});
