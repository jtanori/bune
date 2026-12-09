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
import { StorageObjectInfo, UploadFileOptions } from "./types";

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
    } catch {
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: bucket }));
      } catch (err: unknown) {
        // Ignore if already created or owned
        const errCode = (err as { name?: string })?.name;
        if (errCode !== "BucketAlreadyOwnedByYou" && errCode !== "BucketAlreadyExists") {
          throw err;
        }
      }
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
      })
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
      })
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
   * Generates a time-limited presigned URL for secure download.
   */
  async getSignedDownloadUrl(
    key: string,
    expiresInSeconds = 3600,
    bucket = this.defaultBucket
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  /**
   * Checks metadata of an object without downloading its body.
   */
  async getObjectInfo(key: string, bucket = this.defaultBucket): Promise<StorageObjectInfo | null> {
    try {
      const res = await this.client.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );

      return {
        key,
        contentType: res.ContentType,
        contentLength: res.ContentLength,
        lastModified: res.LastModified,
      };
    } catch {
      return null;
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
      })
    );
  }
}

export const storageService = new StorageService();
