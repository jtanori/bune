import { describe, it, expect } from "vitest";
import { jobService } from "../../src/modules/jobs/service";

describe("Background Jobs Unit Tests", () => {
  it("calculates exponential backoff progression accurately", () => {
    // 2^1 * 10 = 20s
    expect(jobService.calculateRetryBackoffSeconds(1)).toBe(20);
    // 2^2 * 10 = 40s
    expect(jobService.calculateRetryBackoffSeconds(2)).toBe(40);
    // 2^3 * 10 = 80s
    expect(jobService.calculateRetryBackoffSeconds(3)).toBe(80);
    // Capped at 3600s
    expect(jobService.calculateRetryBackoffSeconds(10)).toBe(3600);
  });
});
