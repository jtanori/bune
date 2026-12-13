export interface UploadFileOptions {
  key: string;
  buffer: Buffer;
  contentType?: string;
  metadata?: Record<string, string>;
  bucket?: string;
}

export interface StorageObjectInfo {
  key: string;
  contentType?: string;
  contentLength?: number;
  lastModified?: Date;
}

export interface PresignedUploadInput {
  key: string;
  contentType: string;
  minBytes?: number;
  maxBytes: number;
  expiresInSeconds?: number;
  bucket?: string;
}

export interface PresignedUpload {
  url: string;
  fields: Record<string, string>;
  expiresAt: Date;
  bucket: string;
}
