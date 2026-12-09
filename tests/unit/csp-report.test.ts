import { beforeEach, describe, expect, it } from "vitest";
import {
  normalizeCspReports,
  resetCspReportDedupe,
  shouldLogViolation,
} from "@/modules/security/csp-report";

beforeEach(() => {
  resetCspReportDedupe();
});

describe("Unit: CSP report normalization", () => {
  it("drops paths and queries from the legacy report shape", () => {
    const violations = normalizeCspReports({
      "csp-report": {
        "document-uri": "https://shop.example.com/orders/secret-token?email=a@b.test",
        "violated-directive": "script-src-elem",
        "blocked-uri": "https://evil.example.com/x.js?stolen=1",
        "line-number": 42,
      },
    });

    expect(violations).toEqual([
      {
        directive: "script-src-elem",
        blockedOrigin: "https://evil.example.com",
        documentOrigin: "https://shop.example.com",
        line: 42,
      },
    ]);
  });

  it("reads the Reporting API array shape", () => {
    const violations = normalizeCspReports([
      {
        type: "csp-violation",
        body: {
          documentURL: "https://shop.example.com/checkout",
          effectiveDirective: "img-src",
          blockedURL: "inline",
        },
      },
    ]);

    expect(violations).toEqual([
      {
        directive: "img-src",
        blockedOrigin: "inline",
        documentOrigin: "https://shop.example.com",
      },
    ]);
  });

  it("ignores unknown shapes and unsafe directive strings", () => {
    expect(normalizeCspReports(null)).toEqual([]);
    expect(normalizeCspReports({ nope: true })).toEqual([]);
    expect(
      normalizeCspReports([
        {
          "csp-report": { "violated-directive": "script-src; DROP TABLE", "blocked-uri": "inline" },
        },
      ]),
    ).toEqual([{ directive: "unknown", blockedOrigin: "inline", documentOrigin: "unknown" }]);
  });

  it("dedupes identical violations inside the window without hiding new ones", () => {
    const violation = {
      directive: "script-src",
      blockedOrigin: "inline",
      documentOrigin: "https://shop.example.com",
    };

    expect(shouldLogViolation(violation, 1_000)).toBe(true);
    expect(shouldLogViolation(violation, 2_000)).toBe(false);
    expect(shouldLogViolation({ ...violation, directive: "img-src" }, 2_000)).toBe(true);
    expect(shouldLogViolation(violation, 62_000)).toBe(true);
  });
});
