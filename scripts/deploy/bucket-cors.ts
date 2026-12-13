#!/usr/bin/env npx tsx
/**
 * Apply or verify the production object-storage CORS policy.
 *
 * The presigned catalog upload only needs a browser POST from the configured
 * app origin. This script derives that origin from APP_URL/NEXT_PUBLIC_APP_URL,
 * writes a narrow rule, and verifies the live bucket policy. It never prints
 * credentials.
 */
import fs from "node:fs";
import {
  GetBucketCorsCommand,
  PutBucketCorsCommand,
  S3Client,
  type CORSRule,
} from "@aws-sdk/client-s3";
import { parseEnvFile } from "./push-env";
import { expectedProductionHosts } from "./vercel";

export interface BucketCorsPolicy {
  CORSRules: CORSRule[];
}

export interface BucketCorsEvaluation {
  ok: boolean;
  failures: string[];
}

const EXPECTED_METHODS = ["POST"];
const EXPECTED_HEADERS = ["*"];
const EXPECTED_EXPOSE = ["ETag"];
const MAX_AGE_SECONDS = 3000;

function normalizeOrigin(value: string): string {
  const candidate = value.includes("://") ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error(`Invalid production origin: ${value}`);
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search ||
    url.hash
  ) {
    throw new Error(`Production origin must be a bare HTTPS origin: ${value}`);
  }
  return url.origin;
}

export function configuredBucketOrigins(...values: Array<string | undefined>): string[] {
  const present = values.filter((value): value is string => Boolean(value?.trim()));
  if (!present.length) {
    throw new Error("At least one production origin is required (APP_URL or NEXT_PUBLIC_APP_URL)");
  }
  for (const value of present) normalizeOrigin(value);
  return [...new Set(expectedProductionHosts(...present).map((host) => `https://${host}`))];
}

export function buildBucketCorsPolicy(origins: string[]): BucketCorsPolicy {
  const normalized = [...new Set(origins.map(normalizeOrigin))];
  if (!normalized.length) throw new Error("At least one production origin is required");
  return {
    CORSRules: [
      {
        AllowedOrigins: normalized,
        AllowedMethods: [...EXPECTED_METHODS],
        AllowedHeaders: [...EXPECTED_HEADERS],
        ExposeHeaders: [...EXPECTED_EXPOSE],
        MaxAgeSeconds: MAX_AGE_SECONDS,
      },
    ],
  };
}

function normalizedOriginSet(values: string[] | undefined): Set<string> {
  return new Set(
    (values ?? []).map((value) => {
      try {
        return normalizeOrigin(value);
      } catch {
        return value.toLowerCase();
      }
    }),
  );
}

function lowerSet(values: string[] | undefined): Set<string> {
  return new Set((values ?? []).map((value) => value.toLowerCase()));
}

export function evaluateBucketCors(
  current: CORSRule[] | undefined,
  expected: BucketCorsPolicy,
): BucketCorsEvaluation {
  const failures: string[] = [];
  if (!current?.length) {
    return { ok: false, failures: ["No bucket CORS policy is configured."] };
  }

  const desired = expected.CORSRules[0];
  if (!desired) {
    return { ok: false, failures: ["Expected policy has no rule."] };
  }
  const desiredOrigins = normalizedOriginSet(desired.AllowedOrigins);
  const desiredMethods = new Set((desired.AllowedMethods ?? []).map((m) => m.toUpperCase()));
  const desiredExpose = desired.ExposeHeaders ?? [];

  current.forEach((rule, index) => {
    const label = `Rule ${index + 1}`;
    const origins = rule.AllowedOrigins ?? [];
    if (!origins.length) failures.push(`${label} has no AllowedOrigins.`);

    origins.forEach((origin) => {
      if (origin === "*") {
        failures.push(`${label} allows "*"; configure the production origin(s) explicitly.`);
        return;
      }
      const normalized = normalizedOriginSet([origin]).values().next().value;
      if (normalized && !desiredOrigins.has(normalized)) {
        failures.push(`${label} allows unexpected origin ${origin}.`);
      }
    });

    const methods = (rule.AllowedMethods ?? []).map((method) => method.toUpperCase());
    if (!methods.length) failures.push(`${label} has no AllowedMethods.`);
    methods.forEach((method) => {
      if (!desiredMethods.has(method)) {
        failures.push(`${label} allows method ${method}; expected POST only.`);
      }
    });

    const headers = lowerSet(rule.AllowedHeaders);
    if (!headers.has("*")) {
      failures.push(`${label} AllowedHeaders must include "*" for the presigned form.`);
    }

    const expose = lowerSet(rule.ExposeHeaders);
    desiredExpose.forEach((header) => {
      if (!expose.has(header.toLowerCase())) failures.push(`${label} does not expose ${header}.`);
    });
  });

  const covers = current.some((rule) => {
    const origins = normalizedOriginSet(rule.AllowedOrigins);
    const methods = new Set((rule.AllowedMethods ?? []).map((method) => method.toUpperCase()));
    return (
      [...desiredOrigins].every((origin) => origins.has(origin)) &&
      [...desiredMethods].every((method) => methods.has(method))
    );
  });
  if (!covers) {
    failures.push("No rule covers every configured origin with POST.");
  }

  return { ok: failures.length === 0, failures: [...new Set(failures)] };
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function loadEnvFile(file: string): void {
  const parsed = parseEnvFile(fs.readFileSync(file, "utf8"));
  if (parsed.errors.length) {
    throw new Error(`Cannot parse ${file}: ${parsed.errors.join("; ")}`);
  }
  for (const [key, value] of Object.entries(parsed.values)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

/**
 * The application defaults to path style unless it is explicitly disabled
 * (`S3_FORCE_PATH_STYLE=false`), so the verifier must resolve it the same way.
 * Neon object storage and MinIO both need path style: virtual-hosted style
 * puts the bucket in the hostname, which the wildcard certificate does not
 * cover.
 */
export function resolveForcePathStyle(
  value: string | undefined = process.env.S3_FORCE_PATH_STYLE,
): boolean {
  return value !== "false";
}

function createClient(): { client: S3Client; bucket: string } {
  const endpoint = process.env.S3_ENDPOINT;
  const bucket = process.env.S3_BUCKET_NAME;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "S3_ENDPOINT, S3_BUCKET_NAME, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required",
    );
  }
  return {
    bucket,
    client: new S3Client({
      endpoint,
      region: process.env.S3_REGION || "us-east-1",
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: resolveForcePathStyle(),
    }),
  };
}

async function main(): Promise<void> {
  const envFile = argValue("--env-file");
  if (envFile) loadEnvFile(envFile);

  const origins = configuredBucketOrigins(
    process.env.APP_URL ?? process.env.PROD_APP_URL,
    process.env.NEXT_PUBLIC_APP_URL ?? process.env.PROD_NEXT_PUBLIC_APP_URL,
  );
  const policy = buildBucketCorsPolicy(origins);

  if (process.argv.includes("--dry-run")) {
    console.log(JSON.stringify(policy, null, 2));
    return;
  }

  const { client, bucket } = createClient();
  if (process.argv.includes("--apply")) {
    await client.send(new PutBucketCorsCommand({ Bucket: bucket, CORSConfiguration: policy }));
    console.log(`[bucket-cors] applied to ${bucket}`);
  }

  let current: CORSRule[] | undefined;
  try {
    const response = await client.send(new GetBucketCorsCommand({ Bucket: bucket }));
    current = response.CORSRules;
  } catch (error) {
    if ((error as { name?: string }).name !== "NoSuchCORSConfiguration") throw error;
  }

  const evaluation = evaluateBucketCors(current, policy);
  if (!evaluation.ok) {
    for (const failure of evaluation.failures) console.error(`[bucket-cors] FAIL: ${failure}`);
    process.exit(1);
  }
  console.log(`[bucket-cors] passed: ${origins.join(", ")}; POST; ETag exposed`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[bucket-cors] error:", error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
