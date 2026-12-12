import {
  GetBucketLifecycleConfigurationCommand,
  PutBucketLifecycleConfigurationCommand,
  S3Client,
  type LifecycleRule,
} from "@aws-sdk/client-s3";
import { storageService } from "../../src/modules/storage/service";

const IMPORT_LIFECYCLE_RULE_ID = "expire-catalog-imports-24h";

const IMPORT_LIFECYCLE_RULE: LifecycleRule = {
  ID: IMPORT_LIFECYCLE_RULE_ID,
  Status: "Enabled",
  Filter: { Prefix: "imports/" },
  Expiration: { Days: 1 },
  NoncurrentVersionExpiration: { NoncurrentDays: 1 },
};

function isMissingLifecycleError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    candidate.name === "NoSuchLifecycleConfiguration" ||
    candidate.Code === "NoSuchLifecycleConfiguration" ||
    candidate.$metadata?.httpStatusCode === 404
  );
}

async function main(): Promise<void> {
  const endpoint = process.env.S3_ENDPOINT || "http://localhost:9002";
  const region = process.env.S3_REGION || "us-east-1";
  const accessKeyId = process.env.S3_ACCESS_KEY_ID || "commerce";
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY || "commerce-dev";
  const forcePathStyle = process.env.S3_FORCE_PATH_STYLE !== "false";
  const bucket = process.env.S3_BUCKET_NAME || storageService.defaultBucket;

  await storageService.ensureBucketExists(bucket);

  const client = new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle,
  });

  let existingRules: LifecycleRule[] = [];
  try {
    const existing = await client.send(
      new GetBucketLifecycleConfigurationCommand({ Bucket: bucket }),
    );
    existingRules = existing.Rules ?? [];
  } catch (err) {
    if (!isMissingLifecycleError(err)) {
      throw err;
    }
  }

  const mergedRules: LifecycleRule[] = [
    ...existingRules.filter((rule) => rule.ID !== IMPORT_LIFECYCLE_RULE_ID),
    IMPORT_LIFECYCLE_RULE,
  ];

  await client.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket: bucket,
      LifecycleConfiguration: { Rules: mergedRules },
    }),
  );

  console.log(
    `[storage] ensured bucket '${bucket}' and imports/ lifecycle rule (${mergedRules.length} total rule(s))`,
  );
}

main().catch((err) => {
  console.error("[storage] failed to initialize bucket lifecycle:", err);
  process.exit(1);
});
