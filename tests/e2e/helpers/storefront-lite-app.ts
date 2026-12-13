import { randomUUID } from "node:crypto";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Sql } from "postgres";
import { test as isolated } from "../../helpers/legal-app";
import { assertLocalTestDatabase } from "./db-target";

// legalApp owns the migrated DB, Next process, cache and baseURL. This automatic
// worker fixture runs before that process starts, and tears down after it stops.
// Never point a second SQL client at the normal E2E database to clean up a pin.
export const test = isolated.extend<{ db: Sql }, { uploadKeys: () => Promise<string[]> }>({
  db: async ({ baseURL, legalApp }, provide) => {
    if (baseURL !== legalApp.url) throw new Error("Lite must run against its own test app");
    const db = legalApp.database.$client;
    // The outage scenario renames a table. Fail closed if the disposable fixture changes.
    const [target] = await db<{ name: string }[]>`select current_database() as name`;
    if (!target || !/^iss126_test_[a-f0-9]{32}$/.test(target.name)) {
      throw new Error("Lite requires a test-owned database");
    }
    await provide(db);
  },
  uploadKeys: [
    async ({}, provide) => {
      assertLocalTestDatabase("storefront-lite.spec.ts");
      const endpoint = new URL(process.env.S3_ENDPOINT || "http://localhost:9002");
      if (
        process.env.NODE_ENV === "production" ||
        !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname) ||
        endpoint.protocol !== "http:" ||
        endpoint.href !== `${endpoint.origin}/` ||
        process.env.S3_FORCE_PATH_STYLE === "false"
      ) {
        throw new Error("Lite needs a local path-style S3 test endpoint");
      }

      const client = new S3Client({
        endpoint: endpoint.origin,
        region: process.env.S3_REGION || "us-east-1",
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID || "commerce",
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "commerce-dev",
        },
      });
      const Bucket = `bune-lite-${randomUUID()}`;
      const keys = async () => {
        const { Contents = [] } = await client.send(new ListObjectsV2Command({ Bucket }));
        return Contents.map((entry) => entry.Key!);
      };
      const originalBucket = process.env.S3_BUCKET_NAME;
      try {
        await client.send(new CreateBucketCommand({ Bucket }));
        process.env.S3_BUCKET_NAME = Bucket;
        try {
          await provide(keys);
        } finally {
          if (originalBucket === undefined) delete process.env.S3_BUCKET_NAME;
          else process.env.S3_BUCKET_NAME = originalBucket;
          // A lost POST response or early assertion can leave an object without
          // an image ID. Sweep only this worker's newly created bucket.
          for (const Key of await keys())
            await client.send(new DeleteObjectCommand({ Bucket, Key }));
          await client.send(new DeleteBucketCommand({ Bucket }));
        }
      } finally {
        client.destroy();
      }
    },
    { scope: "worker", auto: true },
  ],
});
