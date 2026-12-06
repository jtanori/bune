import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Session token signing (ISS-212 / audit finding G-S05).
 *
 * ## The finding this fixes
 *
 * `BETTER_AUTH_SECRET` was presented in `.env.example`, `.env.production.example`
 * and the deployment env manifest as "the session signing secret", and it was
 * read by nothing. Sessions were opaque random values stored in
 * `sessions.token` and looked up with an equality match, so rotating the secret
 * changed nothing. An operator reasonably believed a control existed.
 *
 * Two honest fixes were available: wire the secret up, or delete the claim.
 * Deleting the claim was rejected because the deployed environment already
 * provisions the value and because per-deployment session invalidation is a
 * real capability worth having. This module wires it up.
 *
 * ## What it does
 *
 * A session token becomes `v1.<sid>.<mac>`, where
 *
 *   - `v1`  is a format marker so a future scheme can be introduced without
 *     ambiguity;
 *   - `sid` is the same 32-byte random value the table has always stored
 *     (so entropy and row identity are unchanged);
 *   - `mac` is `HMAC-SHA256(key = BETTER_AUTH_SECRET, message = "session.v1.<sid>")`,
 *     base64url-encoded.
 *
 * The MAC is verified **before** any database access, with constant-time
 * comparison. Rotating `BETTER_AUTH_SECRET` therefore invalidates every issued
 * session immediately, which is exactly what an operator rotating a signing
 * secret expects — and exactly what the docs already claimed.
 *
 * ## Migration of already-issued sessions
 *
 * Tokens written before this change are bare 64-hex `sid` values with no MAC.
 * They cannot be verified, and there is no way to distinguish an old-format
 * token from a forged string without the secret, so a legacy token is accepted
 * only when the row it names exists **and** the deployment has not opted into
 * strict mode. `SESSION_TOKEN_LEGACY_ACCEPT` defaults to accepting, and should
 * be set to `false` once the oldest session TTL (30 days) has elapsed after
 * deploying this change. After that, a legacy token is rejected outright.
 *
 * ## Why not JWT
 *
 * A JWT would need a claim set, an audience, a clock and a key id, and would
 * still need the `sessions` row to support revocation. Signing the existing
 * opaque token keeps revocation working (delete the row) while adding the
 * tamper-evidence and rotation semantics the docs already promised.
 */

export const SESSION_TOKEN_VERSION = "v1";

/** Domain separator: never reuse this key for anything else. */
const MESSAGE_PREFIX = `session.${SESSION_TOKEN_VERSION}.`;

export const SESSION_TOKEN_PATTERN = /^v1\.([0-9a-f]{64})\.([A-Za-z0-9_-]{43})$/;
const LEGACY_TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export class SessionSigningKeyMissingError extends Error {
  constructor() {
    super(
      "BETTER_AUTH_SECRET must be set to sign session tokens. Refusing to fall back to a constant: a guessable key makes every session forgeable.",
    );
    this.name = "SessionSigningKeyMissingError";
  }
}

/**
 * Test/dev fallback. Deliberately not a plausible-looking secret so it cannot
 * be mistaken for a provisioned value in a log or an audit.
 */
const DEVELOPMENT_KEY = "development-session-signing-key";

export interface SessionSigningEnv {
  BETTER_AUTH_SECRET?: string;
  NODE_ENV?: string;
  /** "false" turns legacy bare-hex tokens off. See the migration note above. */
  SESSION_TOKEN_LEGACY_ACCEPT?: string;
}

/**
 * Resolves the signing key. Fails closed in production: a deployment that
 * forgets the secret must break loudly at first login rather than sign with a
 * value that is printed in the source tree.
 */
export function resolveSigningKey(env: SessionSigningEnv = process.env): string {
  const value = env.BETTER_AUTH_SECRET?.trim();
  if (value && value.length > 0) return value;
  if (env.NODE_ENV === "production") throw new SessionSigningKeyMissingError();
  return DEVELOPMENT_KEY;
}

function mac(key: string, sid: string): string {
  return createHmac("sha256", key).update(`${MESSAGE_PREFIX}${sid}`, "utf8").digest("base64url");
}

/** Wraps a raw session id into a signed token. */
export function signSessionToken(sid: string, env: SessionSigningEnv = process.env): string {
  const key = resolveSigningKey(env);
  return `${SESSION_TOKEN_VERSION}.${sid}.${mac(key, sid)}`;
}

export type SessionTokenVerification =
  | { ok: true; sid: string; format: "signed" }
  | { ok: true; sid: string; format: "legacy" }
  | { ok: false; reason: "malformed" | "bad_signature" | "legacy_rejected" };

/**
 * Verifies a presented token and returns the `sid` to look up.
 *
 * Returns a discriminated result rather than `null` so a caller can log *why* a
 * token was refused without ever logging the token itself.
 */
export function verifySessionToken(
  token: string,
  env: SessionSigningEnv = process.env,
  options: { acceptLegacy?: boolean } = {},
): SessionTokenVerification {
  const acceptLegacy = options.acceptLegacy ?? env.SESSION_TOKEN_LEGACY_ACCEPT !== "false";

  const signed = SESSION_TOKEN_PATTERN.exec(token);
  if (signed) {
    const sid = signed[1]!;
    const presented = signed[2]!;
    const expected = mac(resolveSigningKey(env), sid);
    // Constant-time compare over equal-length base64url strings.
    const a = Buffer.from(presented, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false, reason: "bad_signature" };
    }
    return { ok: true, sid, format: "signed" };
  }

  if (LEGACY_TOKEN_PATTERN.test(token)) {
    if (!acceptLegacy) return { ok: false, reason: "legacy_rejected" };
    return { ok: true, sid: token, format: "legacy" };
  }

  return { ok: false, reason: "malformed" };
}
