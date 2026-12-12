import { afterEach, describe, expect, it, vi } from "vitest";
import { S3Client } from "@aws-sdk/client-s3";
import { StorageService, buildPresignedUploadParams } from "@/modules/storage/service";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("storage presigned upload policy (GH-213b)", () => {
  it("builds POST policy conditions for size range, content type, and TTL", () => {
    const params = buildPresignedUploadParams({
      bucket: "commerce-deliverables",
      key: "imports/actor/uuid/catalog.csv",
      contentType: "text/csv",
      maxBytes: 10_000_000,
    });

    expect(params).toEqual({
      Bucket: "commerce-deliverables",
      Key: "imports/actor/uuid/catalog.csv",
      Expires: 600,
      Fields: { "Content-Type": "text/csv" },
      Conditions: [
        ["content-length-range", 1, 10_000_000],
        ["eq", "$Content-Type", "text/csv"],
      ],
    });
  });

  it("rejects invalid size bounds or non-positive TTL", () => {
    expect(() =>
      buildPresignedUploadParams({
        bucket: "commerce-deliverables",
        key: "imports/a/b/c.csv",
        contentType: "text/csv",
        minBytes: 100,
        maxBytes: 50,
      }),
    ).toThrow();

    expect(() =>
      buildPresignedUploadParams({
        bucket: "commerce-deliverables",
        key: "imports/a/b/c.csv",
        contentType: "text/csv",
        maxBytes: 100,
        expiresInSeconds: 0,
      }),
    ).toThrow();
  });

  it("signs a presigned POST without exposing the secret access key", async () => {
    const sentinelSecret = "test-super-secret-signing-key-value";
    vi.stubEnv("S3_ENDPOINT", "https://storage.example.com");
    vi.stubEnv("S3_REGION", "us-east-1");
    vi.stubEnv("S3_BUCKET_NAME", "commerce-deliverables");
    vi.stubEnv("S3_ACCESS_KEY_ID", "test-access-key");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", sentinelSecret);
    vi.stubEnv("S3_FORCE_PATH_STYLE", "true");

    vi.spyOn(S3Client.prototype, "send").mockResolvedValue({} as never);

    const service = new StorageService();
    const upload = await service.createPresignedUpload({
      key: "imports/actor/uuid/catalog.csv",
      contentType: "text/csv",
      maxBytes: 10_000_000,
      expiresInSeconds: 600,
    });

    expect(upload.url).toBe("https://storage.example.com/commerce-deliverables");
    expect(upload.bucket).toBe("commerce-deliverables");
    expect(upload.fields.key).toBe("imports/actor/uuid/catalog.csv");
    expect(upload.fields["Content-Type"]).toBe("text/csv");
    expect(upload.fields.Policy).toBeTruthy();
    expect(upload.fields["X-Amz-Signature"]).toBeTruthy();
    expect(upload.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(JSON.stringify(upload)).not.toContain(sentinelSecret);

    const decodedPolicy = JSON.parse(
      Buffer.from(upload.fields.Policy!, "base64").toString("utf8"),
    ) as { conditions: unknown[] };
    expect(decodedPolicy.conditions).toContainEqual(["content-length-range", 1, 10_000_000]);
    expect(decodedPolicy.conditions).toContainEqual(["eq", "$Content-Type", "text/csv"]);
  });
});
