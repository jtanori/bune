import { describe, expect, it } from "vitest";
import { evaluateProductionSettings } from "../../scripts/deploy/production-settings";

describe("Unit: production project settings invariants", () => {
  it("passes when promotion can assign hosts and Git deployments are disabled", () => {
    expect(
      evaluateProductionSettings({
        autoAssignCustomDomains: true,
        gitProviderOptions: { createDeployments: "disabled" },
      }),
    ).toEqual({
      ok: true,
      failures: [],
      autoAssignCustomDomains: true,
      createDeployments: "disabled",
    });
  });

  it("fails when custom domains are not auto-assigned", () => {
    const result = evaluateProductionSettings({
      autoAssignCustomDomains: false,
      gitProviderOptions: { createDeployments: "disabled" },
    });
    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("autoAssignCustomDomains must be true");
  });

  it("fails when Git deployments are not disabled", () => {
    const result = evaluateProductionSettings({
      autoAssignCustomDomains: true,
      gitProviderOptions: { createDeployments: "enabled" },
    });
    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("createDeployments must be");
  });

  it("fails when both invariants are missing", () => {
    const result = evaluateProductionSettings({});
    expect(result.ok).toBe(false);
    expect(result.failures).toHaveLength(2);
  });
});
