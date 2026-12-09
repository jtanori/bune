/**
 * CSP violation reports (ISS-161).
 *
 * Browsers send either the legacy `{ "csp-report": { ... } }` shape or the
 * Reporting API array. Reports contain full document/blocked URLs, which can
 * include order tokens or search terms, so only the directive, the source line,
 * and the *origin* of each URL leave this module. Paths, queries, script
 * samples, and fragments are dropped before logging (SECURITY.md: no PII in logs).
 */

export interface CspViolation {
  directive: string;
  blockedOrigin: string;
  documentOrigin: string;
  /** Browser-reported source line, useful when a script lacks the nonce. */
  line?: number;
}

const SAFE_TOKENS = new Set(["inline", "eval", "self", "none", "data", "blob"]);

function originOf(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) return "unknown";
  const candidate = value.trim();
  if (SAFE_TOKENS.has(candidate)) return candidate;
  try {
    return new URL(candidate).origin;
  } catch {
    return "unknown";
  }
}

function directiveOf(value: unknown): string {
  if (typeof value !== "string") return "unknown";
  // "script-src-elem" / "script-src" only; strip anything unexpected.
  return /^[a-z-]{1,40}$/i.test(value) ? value : "unknown";
}

function lineOf(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 1_000_000 ? parsed : undefined;
}

/** Normalize both report shapes into loggable, PII-free violations. */
export function normalizeCspReports(payload: unknown): CspViolation[] {
  const entries: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && "csp-report" in payload
      ? [(payload as { "csp-report": unknown })["csp-report"]]
      : [];

  const violations: CspViolation[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const legacy =
      record["csp-report"] && typeof record["csp-report"] === "object"
        ? (record["csp-report"] as Record<string, unknown>)
        : record;
    const body =
      legacy.body && typeof legacy.body === "object"
        ? (legacy.body as Record<string, unknown>)
        : legacy;

    const directive = directiveOf(
      body["effective-directive"] ?? body["violated-directive"] ?? body.effectiveDirective,
    );
    const blockedOrigin = originOf(
      body["blocked-uri"] ?? body.blockedURL ?? body["blocked-url"],
    );
    const documentUri = body["document-uri"] ?? body.documentURL ?? body["document-url"];
    const documentOrigin = originOf(documentUri);
    const line = lineOf(body["line-number"] ?? body.lineNumber);

    violations.push({
      directive,
      blockedOrigin,
      documentOrigin,
      ...(line !== undefined ? { line } : {}),
    });
  }
  return violations;
}

/**
 * Collapse identical violations inside a short window so a hostile page cannot
 * turn the public endpoint into a log-flood amplifier. Per-process state is
 * enough: it limits burst noise, not a security boundary.
 */
const DEDUPE_WINDOW_MS = 60_000;
const MAX_TRACKED_KEYS = 1_000;
const recent = new Map<string, number>();

export function shouldLogViolation(violation: CspViolation, now = Date.now()): boolean {
  const key = `${violation.directive}|${violation.blockedOrigin}|${violation.documentOrigin}`;
  const last = recent.get(key);
  if (last !== undefined && now - last < DEDUPE_WINDOW_MS) return false;

  if (recent.size >= MAX_TRACKED_KEYS) {
    for (const [candidate, timestamp] of recent) {
      if (now - timestamp >= DEDUPE_WINDOW_MS) recent.delete(candidate);
    }
    if (recent.size >= MAX_TRACKED_KEYS) recent.clear();
  }
  recent.set(key, now);
  return true;
}

/** Test hook: reset the dedupe window. */
export function resetCspReportDedupe(): void {
  recent.clear();
}
