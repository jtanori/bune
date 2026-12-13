import { randomUUID } from "node:crypto";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { expect, type Page } from "@playwright/test";
import type { Sql } from "postgres";
import { hashPassword } from "@/modules/identity/password";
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

export function product(name: string, price: number, was: number | null, stock = 8) {
  const id = randomUUID();
  return { id, slug: `lite-${name}-${id}`, title: `Lite ${name}`, price, was, stock };
}

export async function addOffers(db: Sql, items: ReturnType<typeof product>[]) {
  await db.begin(async (tx) => {
    for (const item of items) {
      await tx`insert into products (id, title, slug, description)
        values (${item.id}, ${item.title}, ${item.slug}, ${`Description of ${item.slug}`})`;
      const [variant] = await tx`insert into product_variants
        (product_id, sku, name, price_in_cents, compare_at_price_in_cents, currency)
        values (${item.id}, ${item.slug}, 'Default', ${item.price}, ${item.was}, 'MXN') returning id`;
      await tx`insert into inventory_levels (variant_id, total_stock, available_stock)
        values (${variant!.id}, ${item.stock}, ${item.stock})`;
    }
  });
}

export async function signInAdmin(page: Page, db: Sql) {
  const id = randomUUID();
  const email = `lite-${id}@example.test`;
  const secret = randomUUID();
  const hash = await hashPassword(secret);
  await db`insert into users (id, email, role, password_hash) values (${id}, ${email}, 'admin', ${hash})`;
  await page.goto("/en/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(secret);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/en\/admin/);
  return id;
}

export async function uploadPhoto(page: Page, item: ReturnType<typeof product>) {
  const uploads = `/api/v1/admin/products/${item.id}/images`;
  const alt = `Photo ${item.slug}`;
  const upload = await page.request.post(uploads, {
    data: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAABAAAAAMCAIAAADkharWAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQokWPQCC4iCTGMaggeDSUNbGEAAPkxscEHcm9oAAAAAElFTkSuQmCC",
      "base64",
    ),
    headers: { "content-type": "image/png", "x-alt-text": alt },
  });
  expect(upload.status()).toBe(201);
  const { data: image } = await upload.json();
  const photoPath = `/api/v1/products/${item.id}/images/${image.id}`;
  return {
    alt,
    photoPath,
    remove: async () => {
      expect((await page.request.delete(`${uploads}/${image.id}`)).status()).toBe(204);
    },
  };
}
