/**
 * ISS-229: the single definition of "a local LLM provider".
 *
 * Before this module the answer existed three times and disagreed with itself:
 *
 *  - `modules/settings/policy.ts` tested the raw base URL with
 *    `/localhost|127\.0\.0\.1|::1/`, so it accepted `https://localhost.evil.example.com`
 *    and `http://localhost@evil.example.com`, and rejected `host.docker.internal`;
 *  - `modules/ai-deliverables/llm-config.ts` parsed the URL but compared
 *    `url.hostname` against a literal list, so `[::1]` never matched (the parsed
 *    hostname keeps its brackets) while `host.docker.internal` did;
 *  - `adapters/openai.ts` recomputed `isConfigured` from the *pre-override* base
 *    URL, so an override could produce a keyless call at a remote provider.
 *
 * The regex failed open and the parse failed closed, which is the dangerous
 * direction: the policy enabled the module without a credential, and the adapter
 * then called a public host with no `Authorization` header.
 *
 * There is now one answer, and it is derived only from the parsed hostname. A
 * provider *label* (`LLM_PROVIDER=ollama`) never grants a keyless call: only the
 * host does, because the label is free text an operator can mistype onto a remote
 * URL.
 *
 * Deliberately pure — no `server-only`, no `process.env`. Callers pass values in,
 * so the truth table below is unit-testable without infrastructure, and the
 * release audit (`scripts/check-env-contract.ts`) can import it outside Next.
 */

/**
 * Hosts allowed to run without a credential. Exact matches after normalisation,
 * never substrings: `localhost.evil.example.com` and `notlocalhost.example.com`
 * are remote. See `docs/guides/LLM-PROVIDERS.md` for the wording operators see.
 *
 * Deliberately NOT on the list, with reasons:
 *  - `127.0.0.0/8` (e.g. `127.0.0.2`): loopback, but widening this allowlist is a
 *    behaviour change of its own and buys nothing for a `fix`;
 *  - `0.0.0.0`: a bind address, not a client target;
 *  - `gateway.docker.internal`, `host.containers.internal`: same class as
 *    `host.docker.internal`, not requested by the issue; each needs an argument;
 *  - IPv4-mapped IPv6 (`[::ffff:127.0.0.1]`, which `URL` renders `[::ffff:7f00:1]`):
 *    genuinely loopback, but accepting it needs a decoder nobody needs yet, and
 *    failing closed here only means "set a key on a loopback endpoint".
 */
export const LOCAL_PROVIDER_HOSTS = [
  "localhost",
  "127.0.0.1",
  "::1",
  "host.docker.internal",
] as const;

/** The scheme must be one `fetch` can actually call. */
const CALLABLE_PROTOCOLS = new Set(["http:", "https:"]);

/**
 * Reduce a `URL.hostname` to something comparable: lower-cased, brackets removed
 * (`[::1]` → `::1`), and one trailing dot removed (`localhost.` → `localhost`).
 * Idempotent, so callers may normalise twice without changing the answer.
 */
export function normalizeProviderHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^\[/, "").replace(/\]$/, "").replace(/\.$/, "");
}

/**
 * True only when `baseUrl` parses, uses http/https, and its **hostname** — not its
 * path, userinfo or a superstring — is one of `LOCAL_PROVIDER_HOSTS`.
 *
 * Never throws: an unparseable value is treated as remote, so the caller requires
 * a key. That is the safe direction; the previous regex failed the other way.
 */
export function isLocalProviderUrl(baseUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(baseUrl.trim());
  } catch {
    return false;
  }

  if (!CALLABLE_PROTOCOLS.has(url.protocol)) return false;
  if (!url.hostname) return false;

  const host = normalizeProviderHost(url.hostname);
  return (LOCAL_PROVIDER_HOSTS as readonly string[]).includes(host);
}

export interface ProviderCredentialState {
  /** Parsed hostname is a local provider; no credential is needed. */
  isLocal: boolean;
  /**
   * `!isLocal`. A property of the *host*, not of the configuration: a remote provider
   * with a valid key reports `requiresApiKey: true` and `isConfigured: true`, so this
   * is deliberately not the inverse of `isConfigured`. Nothing branches on it.
   */
  requiresApiKey: boolean;
  /** The one answer to "may this provider run?". */
  isConfigured: boolean;
  /**
   * Why the provider must not run, when it must not — `null` when it may.
   *
   * Today the only reason is a credential that would be sent in cleartext; see
   * `resolveProviderCredentialState`.
   */
  refusal: ProviderRefusalReason | null;
}

/**
 * Reasons a provider configuration is refused outright, regardless of credentials.
 *
 * `cleartext_credential` is separate from `isConfigured` on purpose: the key is
 * present, so "configured" would be true, but sending it would expose it.
 */
export type ProviderRefusalReason = "cleartext_credential";

/**
 * The credential decision, in one place: `isConfigured` is `hasKey || isLocal`.
 *
 * That is deliberately the whole rule, and it is the rule the pre-ISS-229 adapter
 * already applied (`Boolean(apiKey) || local`). Elaborating it - reasoning about
 * `LLM_AUTH_SCHEME=none` suppressing the header, or an alternate `Authorization` in
 * `LLM_EXTRA_HEADERS_JSON` - was attempted and reverted: it changed behaviour for
 * configurations that work today, made this function depend on two more variables, and
 * each refinement produced a new edge case. A blank or whitespace-only key counts as
 * absent, matching `firstNonEmpty` in `llm-config.ts`.
 */
export function resolveProviderCredentialState(input: {
  baseUrl: string;
  apiKey: string | null | undefined;
}): ProviderCredentialState {
  const isLocal = isLocalProviderUrl(input.baseUrl);
  const hasKey = typeof input.apiKey === "string" && input.apiKey.trim().length > 0;

  // A credential must never travel in cleartext. `llm.baseUrl` is an admin setting
  // validated only with `.url()`, which accepts `http://`, so before this check an
  // operator-stored `http://` endpoint received `Authorization: Bearer <key>` on the
  // wire. Keyless local endpoints keep working over HTTP (there is no credential to
  // expose); a remote endpoint is refused while a key is set.
  //
  // Refusing here rather than at `fetch` keeps the answer in the same single place the
  // adapter and the module policy already read, so policy, readiness and generation
  // cannot disagree about whether this configuration may run.
  //
  // Deliberately NOT enforced in the `llm.baseUrl` settings schema: `coerceSetting`
  // returns `undefined` when a schema fails, and the caller then falls through to the
  // next source - so rejecting `http://` there would silently swap the operator's
  // endpoint for the `https://api.openai.com/v1` fallback and send their prompts to a
  // host they did not choose. The schema also has no access to the key, which this rule
  // depends on. Keep the rule here; surface it in the audit and the field help text.
  const refusal =
    !isLocal && hasKey && isCleartextUrl(input.baseUrl) ? "cleartext_credential" : null;

  return {
    isLocal,
    requiresApiKey: !isLocal,
    // Deliberately NOT narrowed by `refusal`: `isConfigured` answers "is a credential
    // present for this host", which `ModulePolicy.reason`, `/api/ready`, the admin
    // costs page and the release audit all read. Folding a transport rule in here
    // would report a present key as missing. Callers that may transmit must also
    // check `refusal`.
    isConfigured: hasKey || isLocal,
    refusal,
  };
}

/** True when `baseUrl` parses and uses the `http:` scheme. Never throws. */
function isCleartextUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl.trim()).protocol === "http:";
  } catch {
    return false;
  }
}
