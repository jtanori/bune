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
