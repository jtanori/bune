import { describe, expect, it } from "vitest";
import {
  DEFERRED_BOOKING_CONTRACT,
  evaluateSmokeMigrationCount,
  findLocalhostLeak,
  resolveSmokeMode,
  responseUsesConfiguredHost,
  redirectLocationUsesConfiguredHost,
} from "../../scripts/deploy/smoke";

type Plan = Parameters<typeof evaluateSmokeMigrationCount>[0];

function plan(overrides: Partial<Plan> = {}): Plan {
  return {
    applied: 23,
    journalCount: 23,
    pending: [],
    expand: [],
    contract: [],
    ...overrides,
  };
}

const deferredBookingPlan = plan({
  applied: 22,
  pending: [DEFERRED_BOOKING_CONTRACT],
  contract: [DEFERRED_BOOKING_CONTRACT],
});

describe("Unit: smoke final response host", () => {
  it("accepts a redirect ending at any verified production alias", () => {
    expect(
      responseUsesConfiguredHost("https://shop.example.com/en", [
        "shop.example.com",
        "www.example.com",
      ]),
    ).toBe(true);
    expect(
      responseUsesConfiguredHost("https://www.example.com/en", [
        "shop.example.com",
        "www.example.com",
      ]),
    ).toBe(true);
  });

  it("rejects redirects to unconfigured hosts and malformed URLs", () => {
    expect(responseUsesConfiguredHost("https://attacker.example/en", ["shop.example.com"])).toBe(
      false,
    );
    expect(responseUsesConfiguredHost("not a URL", ["shop.example.com"])).toBe(false);
  });
});

describe("Unit: manually handled admin redirect destination", () => {
  const requestUrl = "https://shop.example.com/en/admin";
  const allowedHosts = ["shop.example.com", "www.example.com"];

  it("accepts same-host absolute and relative HTTPS destinations", () => {
    expect(
      redirectLocationUsesConfiguredHost(
        requestUrl,
        "https://shop.example.com/en/login",
        allowedHosts,
      ),
    ).toBe(true);
    expect(redirectLocationUsesConfiguredHost(requestUrl, "/en/login", allowedHosts)).toBe(true);
    expect(
      redirectLocationUsesConfiguredHost(
        requestUrl,
        "https://www.example.com/en/login",
        allowedHosts,
      ),
    ).toBe(true);
  });

  it("rejects off-host, scheme-relative, downgrade, credential, and non-default-port destinations", () => {
    for (const location of [
      "https://attacker.example/en/login",
      "//attacker.example/en/login",
      "http://shop.example.com/en/login",
      "https://user@shop.example.com/en/login",
      "https://shop.example.com:8443/en/login",
    ]) {
      expect(redirectLocationUsesConfiguredHost(requestUrl, location, allowedHosts)).toBe(false);
    }
  });

  it("rejects missing, blank, and malformed locations", () => {
    for (const location of [null, "", "   ", "http://[invalid"]) {
      expect(redirectLocationUsesConfiguredHost(requestUrl, location, allowedHosts)).toBe(false);
    }
  });
});

describe("Unit: smoke mode resolution", () => {
  it("defaults to strict", () => {
    expect(resolveSmokeMode([])).toBe("strict");
  });

  it("keeps contract mode separate from deferred mode", () => {
    expect(resolveSmokeMode(["--contract"])).toBe("contract");
    expect(resolveSmokeMode(["--deferred-contract"])).toBe("deferred-contract");
  });

  it("rejects combining contract and deferred modes", () => {
    expect(() => resolveSmokeMode(["--contract", "--deferred-contract"])).toThrow(
      /mutually exclusive/,
    );
  });
});

describe("Unit: smoke migration-count expectation", () => {
  it("normal smoke passes only when every journaled migration is applied", () => {
    expect(evaluateSmokeMigrationCount(plan(), "strict")).toEqual({
      ok: true,
      detail: "23/23 applied",
    });
  });

  it("normal smoke fails on any pending migration", () => {
    const expectation = evaluateSmokeMigrationCount(
      plan({ applied: 22, pending: [DEFERRED_BOOKING_CONTRACT] }),
      "strict",
    );
    expect(expectation.ok).toBe(false);
    expect(expectation.detail).toContain("22/23 applied");
    expect(expectation.detail).toContain(DEFERRED_BOOKING_CONTRACT);
  });

  it("contract smoke keeps the strict fully-applied requirement", () => {
    expect(evaluateSmokeMigrationCount(plan(), "contract").ok).toBe(true);
    expect(evaluateSmokeMigrationCount(deferredBookingPlan, "contract").ok).toBe(false);
  });

  it("deferred smoke passes 22/23 when booking 0021 is the sole pending contract", () => {
    expect(evaluateSmokeMigrationCount(deferredBookingPlan, "deferred-contract")).toEqual({
      ok: true,
      detail: `22/23 applied (deferred contract: ${DEFERRED_BOOKING_CONTRACT})`,
    });
  });

  it("deferred smoke fails when another migration is also pending", () => {
    const expectation = evaluateSmokeMigrationCount(
      plan({
        applied: 21,
        pending: [DEFERRED_BOOKING_CONTRACT, "0022_other_expand"],
        expand: ["0022_other_expand"],
        contract: [DEFERRED_BOOKING_CONTRACT],
      }),
      "deferred-contract",
    );
    expect(expectation.ok).toBe(false);
    expect(expectation.detail).toContain("0022_other_expand");
  });

  it("deferred smoke fails for a different pending contract", () => {
    const expectation = evaluateSmokeMigrationCount(
      plan({
        applied: 22,
        pending: ["0099_other_contract"],
        contract: ["0099_other_contract"],
      }),
      "deferred-contract",
    );
    expect(expectation.ok).toBe(false);
  });

  it("deferred smoke fails when only an expand migration is pending", () => {
    const expectation = evaluateSmokeMigrationCount(
      plan({
        applied: 22,
        pending: ["0022_other_expand"],
        expand: ["0022_other_expand"],
      }),
      "deferred-contract",
    );
    expect(expectation.ok).toBe(false);
  });

  it("deferred smoke fails when the contract is already applied", () => {
    expect(evaluateSmokeMigrationCount(plan(), "deferred-contract").ok).toBe(false);
  });

  it("deferred smoke fails when more than one migration behind", () => {
    const expectation = evaluateSmokeMigrationCount(
      plan({
        applied: 21,
        pending: [DEFERRED_BOOKING_CONTRACT],
        contract: [DEFERRED_BOOKING_CONTRACT],
      }),
      "deferred-contract",
    );
    expect(expectation.ok).toBe(false);
    expect(expectation.detail).toContain("21/23 applied");
  });
});

describe("Unit: smoke localhost leak detector", () => {
  it("does not flag the word localhost in operator prose", () => {
    expect(
      findLocalhostLeak(
        "http:// is refused when an API key is set because the key would travel in cleartext (localhost endpoints are exempt).",
      ),
    ).toBeNull();
    expect(findLocalhostLeak("The word localhost alone is documentation.")).toBeNull();
  });

  it("flags scheme-qualified localhost and loopback URLs", () => {
    expect(findLocalhostLeak('<a href="http://localhost:3000/x">')).toBe("http://localhost:3000");
    expect(findLocalhostLeak('<img src="https://127.0.0.1/logo.png">')).toBe("https://127.0.0.1");
  });

  it("flags protocol-relative and host:port forms", () => {
    expect(findLocalhostLeak('<script src="//localhost:9000/app.js">')).toBe("//localhost:9000");
    expect(findLocalhostLeak("connect to localhost:5432 now")).toBe(" localhost:5432");
  });

  it("does not flag bare loopback text without a URL or port", () => {
    expect(findLocalhostLeak("127.0.0.1 is a loopback address")).toBeNull();
  });
});
