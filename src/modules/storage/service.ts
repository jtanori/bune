import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createPresignedPost, type PresignedPostOptions } from "@aws-sdk/s3-presigned-post";
import type {
  PresignedUpload,
  PresignedUploadInput,
  StorageObjectInfo,
  UploadFileOptions,
} from "./types";

const DEFAULT_UPLOAD_TTL_SECONDS = 600;

export class StorageObjectTooLargeError extends Error {
  readonly code = "object_too_large";
  readonly maxBytes: number;

  constructor(maxBytes: number) {
    super(`Stored object exceeds the ${maxBytes} byte limit`);
    this.name = "StorageObjectTooLargeError";
    this.maxBytes = maxBytes;
  }
}

export class StorageObjectNotFoundError extends Error {
  readonly code = "object_not_found";

  constructor() {
    super("Stored object was not found");
    this.name = "StorageObjectNotFoundError";
  }
}

export class StorageUnavailableError extends Error {
  readonly code = "storage_unavailable";

  constructor(message = "Object storage is unavailable", options?: ErrorOptions) {
    super(message, options);
    this.name = "StorageUnavailableError";
  }
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    candidate.name === "NotFound" ||
    candidate.name === "NoSuchKey" ||
    candidate.name === "NoSuchBucket" ||
    candidate.Code === "NotFound" ||
    candidate.Code === "NoSuchKey" ||
    candidate.Code === "NoSuchBucket" ||
    candidate.$metadata?.httpStatusCode === 404
  );
}

/** Pure policy parameter builder for unit testing without an S3 socket. */
export function buildPresignedUploadParams(
  input: PresignedUploadInput & { bucket: string },
): PresignedPostOptions {
  const minBytes = input.minBytes ?? 1;
  const expires = input.expiresInSeconds ?? DEFAULT_UPLOAD_TTL_SECONDS;
  if (!Number.isInteger(minBytes) || minBytes < 0 || minBytes > input.maxBytes) {
    throw new Error("Invalid presigned upload size bounds");
  }
  if (!Number.isInteger(expires) || expires <= 0) {
    throw new Error("Invalid presigned upload expiry");
  }

  return {
    Bucket: input.bucket,
    Key: input.key,
    Expires: expires,
    Fields: {
      "Content-Type": input.contentType,
    },
    Conditions: [
      ["content-length-range", minBytes, input.maxBytes],
      ["eq", "$Content-Type", input.contentType],
    ],
  };
}

export class StorageService {
  private client: S3Client;
  public readonly defaultBucket: string;

  constructor() {
    const endpoint = process.env.S3_ENDPOINT || "http://localhost:9002";
    const region = process.env.S3_REGION || "us-east-1";
    const accessKeyId = process.env.S3_ACCESS_KEY_ID || "commerce";
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY || "commerce-dev";
    const forcePathStyle = process.env.S3_FORCE_PATH_STYLE !== "false"; // Default true for MinIO

    this.defaultBucket = process.env.S3_BUCKET_NAME || "commerce-deliverables";

    this.client = new S3Client({
      endpoint,
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      forcePathStyle,
    });
  }

  /**
   * Ensures the target bucket exists, creating it idempotently if necessary.
   */
  async ensureBucketExists(bucket = this.defaultBucket): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch (err: unknown) {
      if (!isNotFoundError(err)) {
        throw err;
      }
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: bucket }));
      } catch (createErr: unknown) {
        // Ignore if already created or owned concurrently
        const errCode = (createErr as { name?: string })?.name;
        if (errCode !== "BucketAlreadyOwnedByYou" && errCode !== "BucketAlreadyExists") {
          throw createErr;
        }
      }
    }
  }

  /**
   * Generates a short-lived presigned POST policy scoped to one key, content type,
   * and content-length-range.
   */
  async createPresignedUpload(input: PresignedUploadInput): Promise<PresignedUpload> {
    const bucket = input.bucket || this.defaultBucket;
    const expiresInSeconds = input.expiresInSeconds ?? DEFAULT_UPLOAD_TTL_SECONDS;
    const params = buildPresignedUploadParams({ ...input, bucket, expiresInSeconds });

    try {
      await this.ensureBucketExists(bucket);
      const post = await createPresignedPost(this.client, params);
      return {
        url: post.url,
        fields: post.fields,
        expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
        bucket,
      };
    } catch (err: unknown) {
      throw new StorageUnavailableError("Unable to create presigned upload policy", { cause: err });
    }
  }

  /**
   * Uploads a raw buffer to S3 storage.
   */
  async uploadFile(options: UploadFileOptions): Promise<{ key: string; bucket: string }> {
    const bucket = options.bucket || this.defaultBucket;
    await this.ensureBucketExists(bucket);

    await this.client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: options.key,
        Body: options.buffer,
        ContentType: options.contentType || "application/octet-stream",
        Metadata: options.metadata,
      }),
    );

    return { key: options.key, bucket };
  }

  /**
   * Downloads a stored object and returns its raw Buffer.
   */
  async downloadFile(key: string, bucket = this.defaultBucket): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );

    if (!response.Body) {
      // Do not embed the object key: callers must not be able to surface
      // storage paths through an error message or log line.
      throw new Error("Storage object returned an empty body");
    }

    const byteArray = await response.Body.transformToByteArray();
    return Buffer.from(byteArray);
  }

  /**
   * Downloads a stored object while enforcing a strict byte ceiling.
   */
  async downloadFileBounded(
    key: string,
    maxBytes: number,
    bucket = this.defaultBucket,
  ): Promise<Buffer> {
    let response;
    try {
      response = await this.client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
    } catch (err: unknown) {
      if (isNotFoundError(err)) {
        throw new StorageObjectNotFoundError();
      }
      throw new StorageUnavailableError("Unable to read object from storage", { cause: err });
    }

    if (typeof response.ContentLength === "number" && response.ContentLength > maxBytes) {
      throw new StorageObjectTooLargeError(maxBytes);
    }

    if (!response.Body) {
      throw new StorageObjectNotFoundError();
    }

    const body = response.Body as {
      transformToWebStream?: () => ReadableStream<Uint8Array>;
      [Symbol.asyncIterator]?: () => AsyncIterator<Uint8Array>;
    };

    const chunks: Uint8Array[] = [];
    let total = 0;

    if (typeof body.transformToWebStream === "function") {
      const reader = body.transformToWebStream().getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new StorageObjectTooLargeError(maxBytes);
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      return Buffer.concat(chunks, total);
    }

    if (typeof body[Symbol.asyncIterator] === "function") {
      for await (const value of body as AsyncIterable<Uint8Array>) {
        if (!value || value.byteLength === 0) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          throw new StorageObjectTooLargeError(maxBytes);
        }
        chunks.push(value);
      }
      return Buffer.concat(chunks, total);
    }

    throw new StorageUnavailableError("Unsupported storage response body stream");
  }

  /**
   * Generates a time-limited presigned URL for secure download.
   */
  async getSignedDownloadUrl(
    key: string,
    expiresInSeconds = 3600,
    bucket = this.defaultBucket,
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  /**
   * Checks metadata of an object without downloading its body.
   * Returns `null` only when the object does not exist; connectivity/auth errors propagate.
   */
  async getObjectInfo(key: string, bucket = this.defaultBucket): Promise<StorageObjectInfo | null> {
    try {
      const res = await this.client.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );

      return {
        key,
        contentType: res.ContentType,
        contentLength: res.ContentLength,
        lastModified: res.LastModified,
      };
    } catch (err: unknown) {
      if (isNotFoundError(err)) {
        return null;
      }
      throw new StorageUnavailableError("Unable to inspect object in storage", { cause: err });
    }
  }

  /**
   * Deletes an object from storage.
   */
  async deleteFile(key: string, bucket = this.defaultBucket): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
  }
}

export const storageService = new StorageService();
