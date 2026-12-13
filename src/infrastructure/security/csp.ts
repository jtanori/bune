/**
 * Content Security Policy construction (ISS-161 / G-SEC02, G-SEC05).
 *
 * The policy is built per request because `script-src` carries a nonce. Keeping
 * it a pure function makes the rules unit-testable and lets middleware, tests,
 * and documentation share one source of truth.
 *
 * The previous CSP lived in `next.config.ts` with `script-src 'self'
 * 'unsafe-inline' 'unsafe-eval'`: `unsafe-inline` nullified most XSS
 * protection, `unsafe-eval` is unnecessary in production, and `img-src`/
 * `connect-src` allowed any HTTPS origin. This builder keeps the additions
 * narrow and enumerates the hosts the app actually uses.
 */

export interface CspInput {
  /** Per-request nonce (base64-value characters only). */
  nonce: string;
  /** Production drops `unsafe-eval`, adds upgrade-insecure-requests. */
  production: boolean;
  /** Development-only allowances: `unsafe-eval` and HMR WebSockets. */
  development?: boolean;
  /** Emit `Content-Security-Policy-Report-Only` instead of enforcing. */
  reportOnly?: boolean;
  /** Report sink; defaults to the local `/api/csp-report` endpoint. */
  reportUri?: string;
  /** Jitsi origin used by booking links/embeds; defaults to meet.jit.si. */
  jitsiBaseUrl?: string;
  /** S3-compatible endpoint, when storage is configured. */
  s3Endpoint?: string;
  /** S3 bucket name, used to derive virtual-hosted upload origins. */
  s3BucketName?: string;
  /** Whether S3 path-style addressing is enabled (default true for MinIO). */
  s3ForcePathStyle?: boolean;
}

export interface CspPolicy {
  headerName: "Content-Security-Policy" | "Content-Security-Policy-Report-Only";
  value: string;
  nonce: string;
}

const DEFAULT_JITSI_ORIGIN = "https://meet.jit.si";
const DEFAULT_REPORT_URI = "/api/csp-report";
/** Demo/legacy product images allowed by next.config.ts remotePatterns. */
const DEMO_IMAGE_ORIGIN = "https://images.unsplash.com";

/** Return the origin for an http(s) URL, or null when it is absent/invalid. */
export function originFromUrl(value: string | undefined): string | null {
  const candidate = value?.trim();
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Derive the S3 upload origin from endpoint + addressing style.
 * Path-style keeps `<endpoint origin>/<bucket>`, while virtual-hosted style
 * (`s3ForcePathStyle === false`) sends browser POSTs to `https://<bucket>.<host>`.
 */
export function s3UploadOriginFromConfig(input: {
  s3Endpoint?: string;
  s3BucketName?: string;
  s3ForcePathStyle?: boolean;
}): string | null {
  const baseOrigin = originFromUrl(input.s3Endpoint);
  if (!baseOrigin) return null;
  const bucket = input.s3BucketName?.trim();
  if (
    input.s3ForcePathStyle === false &&
    bucket &&
    /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)
  ) {
    const url = new URL(baseOrigin);
    return `${url.protocol}//${bucket}.${url.host}`;
  }
  return baseOrigin;
}

/** CSP nonce source values are base64; UUID hex is a safe subset. */
export function createNonce(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

export function buildContentSecurityPolicy(input: CspInput): CspPolicy {
  const nonce = input.nonce;
  const reportOnly = input.reportOnly === true;
  const reportUri = input.reportUri?.trim() || DEFAULT_REPORT_URI;
  const jitsiOrigin = originFromUrl(input.jitsiBaseUrl) ?? DEFAULT_JITSI_ORIGIN;
  const s3Origin = originFromUrl(input.s3Endpoint);
  const s3UploadOrigin = s3UploadOriginFromConfig({
    s3Endpoint: input.s3Endpoint,
    s3BucketName: input.s3BucketName,
    s3ForcePathStyle: input.s3ForcePathStyle,
  });

  /**
   * `script-src` has no `unsafe-inline`. Next.js stamps its own bootstrap/
   * chunk scripts with the nonce from the `Content-Security-Policy` request
   * header; first-party inline scripts (JSON-LD) read the nonce from
   * `x-nonce`. `unsafe-eval` stays only for the development toolchain.
   */
  const scriptSrc = ["'self'", `'nonce-${nonce}'`];
  if (input.development) scriptSrc.push("'unsafe-eval'");

  const imgSrc = ["'self'", "data:", "blob:", DEMO_IMAGE_ORIGIN];
  if (s3Origin) imgSrc.push(s3Origin);
  if (s3UploadOrigin && s3UploadOrigin !== s3Origin) imgSrc.push(s3UploadOrigin);

  const connectSrc = ["'self'"];
  if (input.development) {
    // Next dev/HMR upgrades over a WebSocket; production does not need it.
    connectSrc.push("ws:", "wss:");
  }
  if (s3Origin) connectSrc.push(s3Origin);
  if (s3UploadOrigin && s3UploadOrigin !== s3Origin) connectSrc.push(s3UploadOrigin);

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSrc.join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(" ")}`,
    "media-src 'self' blob:",
    `frame-src 'self' ${jitsiOrigin}`,
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    `report-uri ${reportUri}`,
  ];

  if (input.production) directives.push("upgrade-insecure-requests");

  return {
    headerName: reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy",
    value: directives.join("; "),
    nonce,
  };
}
