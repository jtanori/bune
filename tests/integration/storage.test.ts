import { describe, it, expect } from "vitest";
import {
  StorageObjectNotFoundError,
  StorageObjectTooLargeError,
  storageService,
} from "../../src/modules/storage/service";

describe("Integration: S3-Compatible Object Storage (MinIO)", () => {
  const testKey = `test-artifacts/test-${Date.now()}.txt`;
  const testPayload = "Hello MinIO S3 Storage from Commerce Starter!";

  it("uploads, inspects, downloads, and deletes an object from local MinIO", async () => {
    // 1. Upload
    const uploadResult = await storageService.uploadFile({
      key: testKey,
      buffer: Buffer.from(testPayload, "utf-8"),
      contentType: "text/plain",
      metadata: { environment: "test" },
    });
    expect(uploadResult.key).toBe(testKey);

    // 2. Head / Inspect metadata
    const info = await storageService.getObjectInfo(testKey);
    expect(info).not.toBeNull();
    expect(info?.contentType).toBe("text/plain");
    expect(info?.contentLength).toBe(Buffer.byteLength(testPayload));

    // 3. Download and verify byte parity
    const downloadedBuffer = await storageService.downloadFile(testKey);
    expect(downloadedBuffer.toString("utf-8")).toBe(testPayload);

    // 4. Generate presigned download URL and verify it can be fetched
    const signedUrl = await storageService.getSignedDownloadUrl(testKey, 60);
    expect(signedUrl).toContain("http");
    expect(signedUrl).toContain(testKey);

    const httpResponse = await fetch(signedUrl);
    expect(httpResponse.ok).toBe(true);
    const fetchedText = await httpResponse.text();
    expect(fetchedText).toBe(testPayload);

    // 5. Delete and verify removal
    await storageService.deleteFile(testKey);
    const postDeleteInfo = await storageService.getObjectInfo(testKey);
    expect(postDeleteInfo).toBeNull();
  });

  it("enforces byte caps in downloadFileBounded and maps missing objects", async () => {
    const boundedKey = `test-artifacts/bounded-${Date.now()}.csv`;
    const payload = "slug,title,sku,variantName,price\na,A,SKU-1,Default,10.00\n";
    const byteLength = Buffer.byteLength(payload, "utf8");

    await storageService.uploadFile({
      key: boundedKey,
      buffer: Buffer.from(payload, "utf8"),
      contentType: "text/csv",
    });

    try {
      const exact = await storageService.downloadFileBounded(boundedKey, byteLength);
      expect(exact.toString("utf8")).toBe(payload);

      await expect(
        storageService.downloadFileBounded(boundedKey, byteLength - 1),
      ).rejects.toBeInstanceOf(StorageObjectTooLargeError);

      await expect(
        storageService.downloadFileBounded(`test-artifacts/missing-${Date.now()}.csv`, 1024),
      ).rejects.toBeInstanceOf(StorageObjectNotFoundError);
    } finally {
      await storageService.deleteFile(boundedKey).catch(() => {});
    }
  });
});
