import { describe, expect, it } from "vitest";
import { summarizeSmoke } from "../../scripts/deploy/evidence";

describe("release evidence smoke summary", () => {
  it("reports a failed target precheck as smoke not run", () => {
    expect(
      summarizeSmoke({
        passed: false,
        checks: [],
        baseUrl: "https://shop.example.com",
        requestedDeploymentId: "dpl_candidate",
        requestedSha: "abc123",
        probesRun: false,
        verificationFailed: true,
      }),
    ).toBe(
      "not run: target verification failed for requested dpl_candidate (abc123) at https://shop.example.com",
    );
  });

  it("does not guess whether probes ran for legacy verification failures", () => {
    expect(
      summarizeSmoke({
        passed: false,
        checks: [],
        baseUrl: "https://shop.example.com",
        testedDeploymentId: "dpl_candidate",
        testedSha: "abc123",
        verificationFailed: true,
      }),
    ).toBe(
      "target verification failed; probe execution status not recorded for requested dpl_candidate (abc123) at https://shop.example.com",
    );
  });

  it("reports a failed postcheck separately after probes have run", () => {
    expect(
      summarizeSmoke({
        passed: false,
        checks: [],
        baseUrl: "https://shop.example.com",
        testedDeploymentId: "dpl_candidate",
        testedSha: "abc123",
        requestedDeploymentId: "dpl_candidate",
        requestedSha: "abc123",
        probesRun: true,
        verificationFailed: true,
      }),
    ).toBe(
      "probes ran; target verification failed for requested dpl_candidate (abc123) at https://shop.example.com",
    );
  });

  it("reports application probe failure against the deployment that was tested", () => {
    expect(
      summarizeSmoke({
        passed: false,
        checks: [],
        baseUrl: "https://shop.example.com",
        testedDeploymentId: "dpl_candidate",
        testedSha: "abc123",
        requestedDeploymentId: "dpl_candidate",
        requestedSha: "abc123",
        probesRun: true,
        verificationFailed: false,
        allowedHosts: ["shop.example.com"],
      }),
    ).toBe(
      "failed against dpl_candidate (abc123) at https://shop.example.com; allowed hosts shop.example.com",
    );
  });
});
