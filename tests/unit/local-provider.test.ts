import { describe, expect, it } from "vitest";
import {
  isLocalProviderUrl,
  LOCAL_PROVIDER_HOSTS,
  normalizeProviderHost,
  resolveProviderCredentialState,
} from "../../src/modules/ai-deliverables/local-endpoint";

/**
 * ISS-229 — the single local-provider decision.
 *
 * These tests are a truth table on purpose. The defect being closed was two
 * checks that each looked reasonable and disagreed: a regex over the raw URL
 * (which failed *open* — `localhost.evil.example.com` counted as local) and a
 * parsed-hostname comparison (which failed *closed* — `[::1]` never matched).
 * Asserting hosts one by one makes any future widening of the allowlist a
 * visible, reviewed change instead of a side effect.
 */

describe("normalizeProviderHost", () => {
  it("strips IPv6 brackets, one trailing dot, and case", () => {
    expect(normalizeProviderHost("[::1]")).toBe("::1");
    expect(normalizeProviderHost("LOCALHOST.")).toBe("localhost");
    expect(normalizeProviderHost("  Host.Docker.Internal  ")).toBe("host.docker.internal");
  });

  it("is idempotent", () => {
    for (const host of ["[::1]", "localhost.", "host.docker.internal"]) {
      const once = normalizeProviderHost(host);
      expect(normalizeProviderHost(once)).toBe(once);
    }
  });

  it("does not strip brackets or dots from the middle of a host", () => {
    expect(normalizeProviderHost("a[b].c")).toBe("a[b].c");
    expect(normalizeProviderHost("local.host")).toBe("local.host");
  });
});

describe("isLocalProviderUrl — local hosts", () => {
  it.each([
    ["http://localhost:11434/v1", "plain localhost with a port"],
    ["http://localhost", "localhost without a port"],
    ["http://LOCALHOST:11434/v1", "uppercase host"],
    ["HTTP://localhost:11434/v1", "uppercase scheme"],
    ["http://localhost.:11434/v1", "trailing dot"],
    ["  http://localhost:11434/v1  ", "surrounding whitespace"],
    ["http://user:pass@localhost:11434/v1", "credentials in userinfo"],
    ["http://127.0.0.1:11434/v1", "IPv4 loopback"],
    ["http://127.0.0.1.:11434/v1", "IPv4 loopback with a trailing dot"],
    ["http://[::1]:11434/v1", "bracketed IPv6 loopback — the old adapter bug"],
    ["http://[0:0:0:0:0:0:0:1]:11434/v1", "expanded IPv6 loopback"],
    ["https://localhost/v1", "https is callable too"],
    ["http://host.docker.internal:11434/v1", "Docker Desktop host — the old policy bug"],
    ["http://HOST.docker.internal:11434/v1", "Docker host, mixed case"],
  ])("treats %s as local (%s)", (url) => {
    expect(isLocalProviderUrl(url)).toBe(true);
  });
});

describe("isLocalProviderUrl — remote, including the old false positives", () => {
  it.each([
    ["https://api.openai.com/v1", "the default base URL"],
    ["http://notlocalhost.example.com/v1", "localhost as a suffix"],
    [
      "https://localhost.evil.example.com/v1",
      "localhost as a prefix — the regex enabled the module here",
    ],
    [
      "http://localhost@evil.example.com/v1",
      "localhost in userinfo — the regex enabled the module here",
    ],
    ["https://api.example.com/localhost/v1", "localhost in the path"],
    ["http://evil.example.com/?next=http://localhost:11434", "localhost in the query"],
    ["http://127.0.0.2:11434/v1", "loopback but outside the allowlist"],
    ["http://0.0.0.0:11434/v1", "bind address, not a client target"],
    ["http://[::]:11434/v1", "unspecified address"],
    ["http://[::ffff:127.0.0.1]/v1", "IPv4-mapped loopback — fails closed, deliberately"],
    [
      "http://gateway.docker.internal:11434/v1",
      "same class as host.docker.internal, not allowlisted",
    ],
    ["http://host.containers.internal:11434/v1", "Podman equivalent, not allowlisted"],
    ["http://10.0.0.5:8000/v1", "private network, still remote"],
    ["ftp://localhost/v1", "not a scheme fetch can call"],
    ["file:///v1", "no host at all"],
    ["", "empty"],
    ["   ", "whitespace only"],
    ["localhost:11434/v1", "no scheme — unparseable"],
    ["not a url at all", "garbage"],
  ])("treats %s as remote (%s)", (url) => {
    expect(isLocalProviderUrl(url)).toBe(false);
  });
});

describe("isLocalProviderUrl — canonicalisation surprises", () => {
  /**
   * WHATWG `URL` rewrites these to 127.0.0.1 before we ever see them. That is the
   * *right* answer (they are the same interface) and it is why the helper must
   * parse rather than regex-match: the old policy called them remote while the old
   * adapter called them local.
   */
  it.each([
    ["http://2130706433:11434/v1", "decimal IPv4"],
    ["http://0x7f000001/v1", "hexadecimal IPv4"],
    ["http://0x7f.1/v1", "mixed radix IPv4"],
    ["http://127.1/v1", "short IPv4"],
  ])("treats %s as loopback once URL canonicalises it (%s)", (url) => {
    expect(isLocalProviderUrl(url)).toBe(true);
  });
});

describe("LOCAL_PROVIDER_HOSTS", () => {
  it("is the documented list and nothing more", () => {
    expect([...LOCAL_PROVIDER_HOSTS]).toEqual([
      "localhost",
      "127.0.0.1",
      "::1",
      "host.docker.internal",
    ]);
  });

  it("contains no bracket or case variants, so a widening is a visible diff", () => {
    for (const host of LOCAL_PROVIDER_HOSTS) {
      expect(host).toBe(host.toLowerCase());
      expect(host.startsWith("[")).toBe(false);
      expect(host.endsWith(".")).toBe(false);
    }
  });
});

describe("resolveProviderCredentialState", () => {
  const local = "http://host.docker.internal:11434/v1";
  const remote = "https://api.openai.com/v1";

  it("allows every local host without a key, and requires none", () => {
    for (const url of [
      "http://localhost:11434/v1",
      "http://127.0.0.1:11434/v1",
      "http://host.docker.internal:11434/v1",
      "http://[::1]:11434/v1",
    ]) {
      expect(resolveProviderCredentialState({ baseUrl: url, apiKey: null })).toEqual({
        isLocal: true,
        requiresApiKey: false,
        isConfigured: true,
        refusal: null,
      });
    }
  });

  it("refuses a remote provider without a key", () => {
    expect(resolveProviderCredentialState({ baseUrl: remote, apiKey: null })).toEqual({
      isLocal: false,
      requiresApiKey: true,
      isConfigured: false,
      refusal: null,
    });
  });

  it("configures a remote provider with a key", () => {
    expect(resolveProviderCredentialState({ baseUrl: remote, apiKey: "sk-test" })).toEqual({
      isLocal: false,
      requiresApiKey: true,
      isConfigured: true,
      refusal: null,
    });
  });

  it("treats a blank or whitespace key as absent", () => {
    for (const apiKey of ["", "   ", "\t\n"]) {
      expect(resolveProviderCredentialState({ baseUrl: remote, apiKey }).isConfigured).toBe(false);
      expect(resolveProviderCredentialState({ baseUrl: local, apiKey }).isConfigured).toBe(true);
    }
    expect(
      resolveProviderCredentialState({ baseUrl: remote, apiKey: undefined }).isConfigured,
    ).toBe(false);
  });

  it("keys requiresApiKey off the host, not the credential state", () => {
    // requiresApiKey is a host property and is deliberately not the inverse of
    // isConfigured: a remote provider WITH a key is configured and still requires one.
    for (const url of [local, remote, "", "https://localhost.evil.example.com/v1"]) {
      const state = resolveProviderCredentialState({ baseUrl: url, apiKey: null });
      expect(state.requiresApiKey).toBe(!state.isLocal);
      expect(state.isConfigured).toBe(state.isLocal);
    }
    const keyed = resolveProviderCredentialState({ baseUrl: remote, apiKey: "sk-1" });
    expect(keyed.requiresApiKey).toBe(true);
    expect(keyed.isConfigured).toBe(true);
  });

  /**
   * `LLM_AUTH_SCHEME=none` and `LLM_EXTRA_HEADERS_JSON` are NOT part of this decision.
   *
   * An attempt to make `isConfigured` account for them (a key that is never sent is not
   * a credential; an alternate Authorization header is one) was reverted: main's rule is
   * `Boolean(apiKey) || isLocal`, it works for the configurations operators run today,
   * and each refinement changed behaviour for one of them. `authScheme` is carried on
   * `LlmConfig`; this function deliberately does not read it.
   */
  it("decides from the host and the key alone", () => {
    const local = resolveProviderCredentialState({
      baseUrl: "http://localhost:11434/v1",
      apiKey: null,
    });
    expect(local.isConfigured).toBe(true);

    const remoteKeyless = resolveProviderCredentialState({
      baseUrl: "https://api.openai.com/v1",
      apiKey: null,
    });
    expect(remoteKeyless.isConfigured).toBe(false);

    const remoteKeyed = resolveProviderCredentialState({
      baseUrl: "https://api.openai.com/v1",
      apiKey: "sk-1",
    });
    expect(remoteKeyed.isConfigured).toBe(true);
  });
});

describe("resolveProviderCredentialState — cleartext credentials", () => {
  /**
   * `llm.baseUrl` is an admin setting validated with `.url()`, which accepts `http://`.
   * `buildLlmHeaders` attaches `Authorization: Bearer <key>` unconditionally, so a remote
   * cleartext endpoint would receive the key on the wire (CWE-319). The adapter now
   * refuses before `fetch`; the decision lives here so policy, readiness and generation
   * cannot disagree.
   */
  it("refuses a remote http endpoint that carries a key", () => {
    const state = resolveProviderCredentialState({
      baseUrl: "http://llm.example.com/v1",
      apiKey: "sk-secret",
    });
    expect(state.refusal).toBe("cleartext_credential");
    // A credential really is present; the refusal is about transport, not absence.
    expect(state.isConfigured).toBe(true);
    expect(state.isLocal).toBe(false);
  });

  it("allows the same remote endpoint over https", () => {
    expect(
      resolveProviderCredentialState({ baseUrl: "https://llm.example.com/v1", apiKey: "sk-1" })
        .refusal,
    ).toBeNull();
  });

  it("keeps keyless local http working, because there is no credential to expose", () => {
    expect(
      resolveProviderCredentialState({ baseUrl: "http://localhost:11434/v1", apiKey: null })
        .refusal,
    ).toBeNull();
  });

  it("keeps a local http endpoint usable even when a key is set", () => {
    // The key is not required locally, but if one is supplied it must not trip the rule:
    // the host is loopback, so nothing leaves the machine.
    expect(
      resolveProviderCredentialState({ baseUrl: "http://127.0.0.1:8000/v1", apiKey: "sk-1" })
        .refusal,
    ).toBeNull();
  });

  it("does not refuse a keyless remote http endpoint for transport", () => {
    // Nothing to leak. The call still cannot be configured (no key), which is reported
    // separately by `isConfigured`, so the reasons stay distinguishable.
    const state = resolveProviderCredentialState({
      baseUrl: "http://llm.example.com/v1",
      apiKey: null,
    });
    expect(state.refusal).toBeNull();
    expect(state.isConfigured).toBe(false);
  });
});
