/**
 * Product-image drop zone rules (state 10 — drop zone).
 *
 * Pure and framework-free on purpose: the component in `image-dropzone.tsx`
 * only wires DOM events to these functions, so every limit can be exercised in
 * a Node unit test without a browser, a database, or storage.
 *
 * The rules mirror the write path, which is the point — a drop zone that
 * accepts a file the API then rejects is worse than no drop zone:
 *
 * | Rule                | Ceiling                          | Mirrors                                       |
 * | ------------------- | -------------------------------- | --------------------------------------------- |
 * | MIME type           | `ProductImageMime`               | route allowlist (`admin-product-images`)       |
 * | File size           | `PRODUCT_IMAGE_MAX_BYTES`        | route + `CreateProductImageSchema`             |
 * | Product image count | `PRODUCT_IMAGE_MAX_COUNT`        | `product_images` per-product budget            |
 * | Alt text length     | 255                              | `product_images.alt_text` is `varchar(255)`    |
 *
 * The browser's `File.type` is advisory — a client can send anything — so the
 * server re-checks bytes (magic numbers) before writing. This module is the
 * *pre-flight*: it stops the obvious mistake before a request is made, and it
 * never pretends to be a security boundary.
 */

/** Accepted image types, keyed by the MIME value a browser reports. */
export const PRODUCT_IMAGE_TYPES = {
  "image/png": { extension: "png", label: "PNG" },
  "image/jpeg": { extension: "jpg", label: "JPEG" },
  "image/webp": { extension: "webp", label: "WebP" },
  "image/avif": { extension: "avif", label: "AVIF" },
} as const;

export type ProductImageMime = keyof typeof PRODUCT_IMAGE_TYPES;

export const PRODUCT_IMAGE_MIME_TYPES = Object.keys(PRODUCT_IMAGE_TYPES) as ProductImageMime[];

/** 5 MiB — matches the route's `MAX_UPLOAD_BYTES`. */
export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** 10 images per product: enough for a gallery, small enough to stay reviewable. */
export const PRODUCT_IMAGE_MAX_COUNT = 10;

/** `product_images.alt_text` is `varchar(255)`. */
export const PRODUCT_IMAGE_ALT_MAX_LENGTH = 255;

export type RejectReason =
  "type" | "size" | "count" | "empty" | "duplicate" | "alt_length" | "upload_failed";

export interface CandidateFile {
  name: string;
  type: string;
  size: number;
}

export interface AcceptedFile<File> {
  file: File;
  /** Normalized MIME the browser reported. */
  mime: ProductImageMime;
}

export interface RejectedFile<File> {
  file: File;
  reason: RejectReason;
}

export interface PartitionOptions {
  /** Images the product already has (or has staged) — counts against the cap. */
  existingCount: number;
  /** Names already present, so the same file dropped twice is not uploaded twice. */
  existingNames?: ReadonlySet<string>;
  maxCount?: number;
  maxBytes?: number;
}

export interface PartitionResult<File> {
  accepted: Array<AcceptedFile<File>>;
  rejected: Array<RejectedFile<File>>;
}

export function isProductImageMime(value: string): value is ProductImageMime {
  return Object.prototype.hasOwnProperty.call(PRODUCT_IMAGE_TYPES, value);
}

/**
 * First-byte signatures for the accepted formats.
 *
 * `File.type` is whatever the client decided to send, so the server checks the
 * bytes it actually received. This is a *shape* check (does the payload start
 * like a PNG?), not a full image parser: it stops a renamed `.exe`, and it makes
 * no claim to detect a malformed-but-signed image.
 */
const MAGIC_NUMBERS: Record<ProductImageMime, (bytes: Uint8Array) => boolean> = {
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) =>
    // RIFF....WEBP
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50,
  "image/avif": (b) =>
    // ....ftypavif
    b[4] === 0x66 &&
    b[5] === 0x74 &&
    b[6] === 0x79 &&
    b[7] === 0x70 &&
    b[8] === 0x61 &&
    b[9] === 0x76 &&
    b[10] === 0x69 &&
    b[11] === 0x66,
};

export function matchesMagicNumber(mime: string, bytes: Uint8Array): boolean {
  if (!isProductImageMime(mime)) return false;
  return MAGIC_NUMBERS[mime](bytes);
}

const ACCEPT_ATTRIBUTE = PRODUCT_IMAGE_MIME_TYPES.join(",");

/** Value for the native `accept` attribute — also the browser-side filter. */
export function productImageAcceptAttribute(): string {
  return ACCEPT_ATTRIBUTE;
}

/**
 * Splits a drop/paste/selection into what will be uploaded and what will not,
 * keeping the reason for every rejection so the UI can name it.
 *
 * Order is preserved. The count cap is applied last so a person who drops five
 * files into two remaining slots sees three named rejections with the right
 * reason instead of a silently truncated list.
 */
export function partitionProductImageFiles<File extends CandidateFile>(
  files: readonly File[],
  options: PartitionOptions,
): PartitionResult<File> {
  const maxCount = options.maxCount ?? PRODUCT_IMAGE_MAX_COUNT;
  const maxBytes = options.maxBytes ?? PRODUCT_IMAGE_MAX_BYTES;
  const seenNames = new Set<string>(options.existingNames ?? []);

  const accepted: Array<AcceptedFile<File>> = [];
  const rejected: Array<RejectedFile<File>> = [];
  let slots = Math.max(maxCount - options.existingCount, 0);

  for (const file of files) {
    if (file.size === 0) {
      rejected.push({ file, reason: "empty" });
      continue;
    }
    if (!isProductImageMime(file.type)) {
      rejected.push({ file, reason: "type" });
      continue;
    }
    if (file.size > maxBytes) {
      rejected.push({ file, reason: "size" });
      continue;
    }
    if (seenNames.has(file.name)) {
      rejected.push({ file, reason: "duplicate" });
      continue;
    }
    if (slots <= 0) {
      rejected.push({ file, reason: "count" });
      continue;
    }
    seenNames.add(file.name);
    slots -= 1;
    accepted.push({ file, mime: file.type });
  }

  return { accepted, rejected };
}

/** Human-readable size, e.g. `4.7 MB`, for limit copy and file rows. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Alt-text validation the server will apply; returns a reason or `null`. */
export function validateAltText(value: string): RejectReason | null {
  return value.length > PRODUCT_IMAGE_ALT_MAX_LENGTH ? "alt_length" : null;
}

/**
 * Storage key for one product image.
 *
 * Purpose-scoped prefix (`products/<id>/…`) so a presigned URL can never be
 * reused to overwrite a deliverable doc, and a timestamp keeps versions
 * distinct without deleting the previous object (immutability, PRODUCT-CONTRACT
 * invariant 3).
 */
export function productImageStorageKey(
  productId: string,
  fileName: string,
  mime: ProductImageMime,
  now: number = Date.now(),
  /**
   * Collision breaker. Timestamps alone are not unique: two uploads of the same
   * file for the same product in the same millisecond would produce one key,
   * and the second `PutObject` would overwrite the first while both database
   * rows pointed at it. Callers pass a random id; the default keeps the
   * function pure and deterministic for tests.
   */
  uniqueId: string = "0",
): string {
  const base = fileName
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const safeBase = base.length > 0 ? base : "image";
  return `products/${productId}/${now}-${uniqueId}-${safeBase}.${PRODUCT_IMAGE_TYPES[mime].extension}`;
}

/**
 * Multipart framing (boundaries, headers, alt text) is small but not zero.
 * The request body bound allows this overhead; the extracted file is still
 * checked against `PRODUCT_IMAGE_MAX_BYTES` after parsing.
 */
export const PRODUCT_IMAGE_MULTIPART_ALLOWANCE_BYTES = 64 * 1024;
export const PRODUCT_IMAGE_MAX_REQUEST_BYTES =
  PRODUCT_IMAGE_MAX_BYTES + PRODUCT_IMAGE_MULTIPART_ALLOWANCE_BYTES;

export class ProductImageBodyTooLargeError extends Error {
  constructor(public readonly maxBytes: number) {
    super(`Request body exceeds ${maxBytes} bytes`);
    this.name = "ProductImageBodyTooLargeError";
  }
}

/**
 * Read a request body without buffering an unbounded stream.
 *
 * `Content-Length` is checked first as a cheap rejection, but the stream count
 * is authoritative: a chunked request or a forged length still stops at the
 * limit. The caller parses multipart or treats the bytes as a raw image only
 * after this returns.
 */
export async function readBoundedRequestBytes(
  request: Request,
  maxBytes: number = PRODUCT_IMAGE_MAX_REQUEST_BYTES,
): Promise<Uint8Array> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new ProductImageBodyTooLargeError(maxBytes);
    }
  }

  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new ProductImageBodyTooLargeError(maxBytes);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/** Stable public path for an image; the bucket key is never exposed to readers. */
export function productImagePublicPath(productId: string, imageId: string): string {
  return `/api/v1/products/${productId}/images/${imageId}`;
}

/** Legacy create-form rows can contain external URLs; keep them working. */
export function isExternalImageUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

/**
 * The reader-facing URL for a stored row. New uploads store private keys and
 * resolve through the stable image route; legacy external URLs pass through.
 */
export function productImageUrl(productId: string, imageId: string, storedValue: string): string {
  return isExternalImageUrl(storedValue)
    ? storedValue
    : productImagePublicPath(productId, imageId);
}

const EXTENSION_MIME: Record<string, ProductImageMime> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
};

/** Derive the response type from the immutable storage extension. */
export function productImageMimeFromKey(key: string): ProductImageMime | null {
  const extension = key.split(".").pop()?.toLowerCase();
  return extension ? (EXTENSION_MIME[extension] ?? null) : null;
}
