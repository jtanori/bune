import { createHash, randomUUID } from "node:crypto";
import type { ImportFormat } from "./types";

export const MAX_IMPORT_BYTES = 10_000_000;
export const MAX_IMPORT_FILENAME_LENGTH = 120;
const MAX_RAW_IMPORT_FILENAME_LENGTH = 255;

export const ALLOWED_IMPORT_EXTENSIONS = ["csv", "tsv", "json", "ndjson", "jsonl"] as const;
export type ImportExtension = (typeof ALLOWED_IMPORT_EXTENSIONS)[number];

export const ALLOWED_IMPORT_CONTENT_TYPES = [
  "text/csv",
  "text/tab-separated-values",
  "application/json",
  "application/x-ndjson",
  "application/jsonl",
] as const;

const CANONICAL_CONTENT_TYPE_BY_EXTENSION: Record<ImportExtension, string> = {
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  json: "application/json",
  ndjson: "application/x-ndjson",
  jsonl: "application/x-ndjson",
};

const COMPATIBLE_CONTENT_TYPES_BY_EXTENSION: Record<ImportExtension, ReadonlySet<string>> = {
  csv: new Set(["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"]),
  tsv: new Set(["text/tab-separated-values", "text/tsv", "text/plain"]),
  json: new Set(["application/json", "text/json"]),
  ndjson: new Set([
    "application/x-ndjson",
    "application/jsonl",
    "application/ndjson",
    "text/plain",
  ]),
  jsonl: new Set(["application/x-ndjson", "application/jsonl", "application/ndjson", "text/plain"]),
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMPORT_KEY_REGEX =
  /^imports\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([A-Za-z0-9][A-Za-z0-9._-]{0,119}\.(csv|tsv|json|ndjson|jsonl))$/i;

function trimEdgeDelimiters(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && "._-".includes(value[start]!)) start += 1;
  while (end > start && "._-".includes(value[end - 1]!)) end -= 1;
  return value.slice(start, end);
}

function trimTrailingDelimiters(value: string): string {
  let end = value.length;
  while (end > 0 && "._-".includes(value[end - 1]!)) end -= 1;
  return value.slice(0, end);
}

export interface ImportObjectKey {
  actorId: string;
  uuid: string;
  filename: string;
  extension: ImportExtension;
  format: ImportFormat;
}

export function extensionToImportFormat(extension: ImportExtension): ImportFormat {
  return extension === "jsonl" ? "ndjson" : extension;
}

export function isAllowedImportExtension(value: string): value is ImportExtension {
  return (ALLOWED_IMPORT_EXTENSIONS as readonly string[]).includes(value);
}

/**
 * Sanitizes a user-supplied filename into a safe single-segment basename with a
 * supported import extension. Rejects path separators, traversal sequences,
 * NUL/control characters, leading dots, and empty stems.
 */
export function sanitizeImportFilename(
  rawFilename: string,
): { filename: string; extension: ImportExtension; format: ImportFormat } | null {
  if (typeof rawFilename !== "string") return null;
  const trimmed = rawFilename.trim();
  if (!trimmed || trimmed.length > MAX_RAW_IMPORT_FILENAME_LENGTH) return null;
  if (
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    trimmed.startsWith(".") ||
    /[\x00-\x1f\x7f]/.test(trimmed) ||
    /%2e/i.test(trimmed) ||
    /%2f/i.test(trimmed) ||
    /%5c/i.test(trimmed)
  ) {
    return null;
  }

  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return null;
  }

  const rawStem = trimmed.slice(0, lastDot);
  const rawExt = trimmed.slice(lastDot + 1).toLowerCase();
  if (!isAllowedImportExtension(rawExt)) {
    return null;
  }
  if (rawStem.trim().length === 0) {
    return null;
  }

  const collapsed = rawStem.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-");
  let safeStem = trimEdgeDelimiters(collapsed);

  if (!safeStem) {
    safeStem = "catalog";
  }

  const maxStemLength = MAX_IMPORT_FILENAME_LENGTH - rawExt.length - 1;
  if (safeStem.length > maxStemLength) {
    safeStem = trimTrailingDelimiters(safeStem.slice(0, maxStemLength));
    if (!safeStem) {
      safeStem = "catalog";
    }
  }

  const filename = `${safeStem}.${rawExt}`;
  if (filename.length > MAX_IMPORT_FILENAME_LENGTH) {
    return null;
  }

  return {
    filename,
    extension: rawExt,
    format: extensionToImportFormat(rawExt),
  };
}

/**
 * Canonicalizes a browser/client Content-Type against a validated extension.
 * Empty or `application/octet-stream` values derive the extension's canonical
 * MIME type; OS aliases (such as `application/vnd.ms-excel` for `.csv`)
 * canonicalize cleanly; mismatched or disallowed types return `null`.
 */
export function canonicalizeImportContentType(
  contentType: string | undefined,
  extension: ImportExtension,
): string | null {
  const normalized = contentType?.split(";")[0]?.trim().toLowerCase() ?? "";
  const canonical = CANONICAL_CONTENT_TYPE_BY_EXTENSION[extension];

  if (!normalized || normalized === "application/octet-stream") {
    return canonical;
  }

  if (!COMPATIBLE_CONTENT_TYPES_BY_EXTENSION[extension].has(normalized)) {
    return null;
  }

  if ((ALLOWED_IMPORT_CONTENT_TYPES as readonly string[]).includes(normalized)) {
    return normalized;
  }

  return canonical;
}

export function buildImportObjectKey(
  actorId: string,
  rawFilename: string,
  uuid: string = randomUUID(),
): string {
  if (!UUID_REGEX.test(actorId)) {
    throw new Error("Invalid actor id for import object key");
  }
  if (!UUID_REGEX.test(uuid)) {
    throw new Error("Invalid uuid for import object key");
  }
  const sanitized = sanitizeImportFilename(rawFilename);
  if (!sanitized) {
    throw new Error("Invalid catalog import filename");
  }
  return `imports/${actorId.toLowerCase()}/${uuid.toLowerCase()}/${sanitized.filename}`;
}

export function parseImportObjectKey(key: string): ImportObjectKey | null {
  if (typeof key !== "string" || key.length === 0) return null;
  if (key.includes("..") || key.includes("\\") || /[\x00-\x1f\x7f]/.test(key) || /%2e/i.test(key)) {
    return null;
  }

  const match = key.match(IMPORT_KEY_REGEX);
  if (!match) return null;

  const actorId = match[1]!.toLowerCase();
  const uuid = match[2]!.toLowerCase();
  const filename = match[3]!;
  const extension = match[4]!.toLowerCase();

  if (filename.length > MAX_IMPORT_FILENAME_LENGTH || !isAllowedImportExtension(extension)) {
    return null;
  }
  // Ensure the extension in the key is lowercase canonical.
  if (!filename.endsWith(`.${extension}`)) {
    return null;
  }

  return {
    actorId,
    uuid,
    filename,
    extension,
    format: extensionToImportFormat(extension),
  };
}

export function isImportKeyForActor(key: string, actorId: string): boolean {
  const parsed = parseImportObjectKey(key);
  if (!parsed) return false;
  return parsed.actorId === actorId.toLowerCase();
}

export function hashObjectKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}
