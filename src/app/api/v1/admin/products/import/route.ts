import { ApiError, handleApi, json, readJson } from "@/app/api/v1/_lib/http";
import { requireApiUser, requireCapability, type ApiUser } from "@/app/api/v1/_lib/auth";
import { recordAuditEvent } from "@/modules/authorization/owner-governance";
import {
  commitCatalogImport,
  hashImportFile,
  previewCatalogImport,
  recoverCommittedImport,
} from "@/modules/catalog/import/service";
import { createPreviewToken, decodePreviewToken } from "@/modules/catalog/import/preview-token";
import { detectFormat } from "@/modules/catalog/import/parser";
import { readBoundedRequestBytes } from "@/modules/catalog/image-upload";
import {
  MAX_IMPORT_BYTES,
  canonicalizeImportContentType,
  hashObjectKey,
  isImportKeyForActor,
  parseImportObjectKey,
} from "@/modules/catalog/import/object-key";
import {
  StorageObjectNotFoundError,
  StorageObjectTooLargeError,
  storageService,
} from "@/modules/storage/service";

export const runtime = "nodejs";

/** Bound the whole multipart body (file + boundaries) before parsing it. */
const MAX_IMPORT_REQUEST_BYTES = MAX_IMPORT_BYTES + 1_000_000;

function mediaType(request: Request): string {
  return (request.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
}

async function handleMultipart(request: Request, user: ApiUser, mode: string) {
  let bytes: Uint8Array;
  try {
    bytes = await readBoundedRequestBytes(request, MAX_IMPORT_REQUEST_BYTES);
  } catch {
    throw new ApiError(413, "file_too_large", "The import request must be 10 MB or smaller");
  }
  if (bytes.byteLength === 0) {
    throw new ApiError(400, "file_required", "A CSV, TSV, JSON, or NDJSON file is required");
  }
  const body = new Uint8Array(bytes.byteLength);
  body.set(bytes);
  const form = await new Request(request.url, {
    method: "POST",
    headers: request.headers,
    body,
  }).formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    throw new ApiError(400, "file_required", "A CSV, TSV, JSON, or NDJSON file is required");
  }
  if (file.size > MAX_IMPORT_BYTES) {
    throw new ApiError(413, "file_too_large", "The import file must be 10 MB or smaller");
  }

  const text = await file.text();

  if (mode === "preview") {
    const preview = await previewCatalogImport({
      text,
      filename: file.name,
      contentType: file.type,
    });
    if (preview.requiresInventoryCapability) {
      requireCapability(user, "inventory:manage");
    }
    await recordAuditEvent({
      actorUserId: user.id,
      action: "catalog.import.preview",
      entityType: "catalog_import",
      entityId: null,
      before: null,
      after: {
        fileHash: preview.fileHash,
        summary: preview.summary,
        transport: "multipart",
      },
    });
    return json({
      data: {
        ...preview,
        previewToken: createPreviewToken({
          actorId: user.id,
          fileHash: preview.fileHash,
          format: preview.format,
          planHash: preview.planHash,
          requiresInventory: preview.requiresInventoryCapability,
        }),
      },
    });
  }

  if (mode === "commit") {
    if (form.get("confirm") !== "1") {
      throw new ApiError(400, "confirm_required", "Confirm the preview before committing");
    }
    const previewToken = form.get("previewToken");
    const format = detectFormat(file.name, file.type);
    const token = typeof previewToken === "string" ? decodePreviewToken(previewToken) : null;
    if (
      !token ||
      token.actorId !== user.id ||
      token.fileHash !== hashImportFile(text) ||
      token.format !== format ||
      !token.planHash
    ) {
      throw new ApiError(
        400,
        "preview_required",
        "Preview this exact file before committing the import",
      );
    }
    if (token.requiresInventory) {
      requireCapability(user, "inventory:manage");
    }
    const result = await commitCatalogImport({
      text,
      filename: file.name,
      contentType: file.type,
      actorId: user.id,
      previewId: token.jti,
      expectedPlanHash: token.planHash,
      confirmDeactivations: form.get("confirmDeactivations") === "1",
      transport: "multipart",
    });
    return json({ data: result });
  }

  throw new ApiError(400, "invalid_mode", "mode must be preview or commit");
}

async function handleJsonObject(
  request: Parameters<typeof readJson>[0],
  user: ApiUser,
  mode: string,
) {
  if (mode !== "preview" && mode !== "commit") {
    throw new ApiError(400, "invalid_mode", "mode must be preview or commit");
  }

  const raw = await readJson(request);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ApiError(400, "invalid_request", "Expected a JSON object");
  }
  const body = raw as Record<string, unknown>;

  if (typeof body.objectKey !== "string" || body.objectKey.trim().length === 0) {
    throw new ApiError(400, "object_key_required", "objectKey is required");
  }
  const objectKey = body.objectKey;
  const parsedKey = parseImportObjectKey(objectKey);
  if (!parsedKey) {
    throw new ApiError(400, "invalid_object_key", "objectKey is malformed or unsupported");
  }
  // Another actor's key is reported as 404, not 403. AC-03 only requires rejection with a
  // documented code; 404 is chosen so a caller cannot probe for the existence of another
  // actor's import object. Do not "fix" this to 403 - that would reintroduce the probe.
  if (!isImportKeyForActor(objectKey, user.id)) {
    throw new ApiError(404, "object_not_found", "Import object was not found");
  }
  const keyHash = hashObjectKey(objectKey);

  let decodedToken: ReturnType<typeof decodePreviewToken> = null;
  async function tryReplayCommit() {
    if (!decodedToken) return null;
    return recoverCommittedImport({
      actorId: user.id,
      fileHash: decodedToken.fileHash,
      format: decodedToken.format,
      previewId: decodedToken.jti,
    });
  }

  if (mode === "commit") {
    if (body.confirm !== true) {
      throw new ApiError(400, "confirm_required", "Confirm the preview before committing");
    }
    const previewToken = typeof body.previewToken === "string" ? body.previewToken : "";
    decodedToken = previewToken ? decodePreviewToken(previewToken) : null;
    if (
      !decodedToken ||
      decodedToken.actorId !== user.id ||
      decodedToken.format !== parsedKey.format ||
      !decodedToken.planHash
    ) {
      throw new ApiError(
        400,
        "preview_required",
        "Preview this exact file before committing the import",
      );
    }
    if (decodedToken.requiresInventory) {
      requireCapability(user, "inventory:manage");
    }

    // Check committed audit replay BEFORE requiring the S3 object so a
    // lost-response retry succeeds even after commit cleanup deleted the object.
    const replayed = await tryReplayCommit();
    if (replayed) {
      return json({ data: replayed });
    }
  }

  let info;
  try {
    info = await storageService.getObjectInfo(objectKey);
  } catch {
    throw new ApiError(503, "storage_unavailable", "Object storage is temporarily unavailable");
  }
  if (!info) {
    if (mode === "commit") {
      const replayed = await tryReplayCommit();
      if (replayed) {
        return json({ data: replayed });
      }
    }
    throw new ApiError(404, "object_not_found", "Import object was not found");
  }
  if (typeof info.contentLength === "number" && info.contentLength > MAX_IMPORT_BYTES) {
    throw new ApiError(413, "object_too_large", "The import file must be 10 MB or smaller");
  }

  let buffer: Buffer;
  try {
    buffer = await storageService.downloadFileBounded(objectKey, MAX_IMPORT_BYTES);
  } catch (err) {
    if (err instanceof StorageObjectTooLargeError) {
      throw new ApiError(413, "object_too_large", "The import file must be 10 MB or smaller");
    }
    if (err instanceof StorageObjectNotFoundError) {
      if (mode === "commit") {
        const replayed = await tryReplayCommit();
        if (replayed) {
          return json({ data: replayed });
        }
      }
      throw new ApiError(404, "object_not_found", "Import object was not found");
    }
    throw new ApiError(503, "storage_unavailable", "Object storage is temporarily unavailable");
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new ApiError(400, "invalid_encoding", "Import file must be valid UTF-8 text");
  }

  // The stored object's type must agree with the key's extension. The upload policy pinned
  // the type at signing time, so a mismatch means the object was written by something other
  // than this flow (or the key was hand-assembled). Coercing the `null` to "" and parsing on
  // extension alone would discard the only check that notices - a text/csv object behind a
  // .json key would import as JSON.
  const contentType = canonicalizeImportContentType(info.contentType, parsedKey.extension);
  if (!contentType) {
    throw new ApiError(
      400,
      "invalid_content_type",
      "The uploaded file's content type does not match its extension",
    );
  }

  if (mode === "preview") {
    const preview = await previewCatalogImport({
      text,
      filename: parsedKey.filename,
      contentType,
    });
    if (preview.requiresInventoryCapability) {
      requireCapability(user, "inventory:manage");
    }
    await recordAuditEvent({
      actorUserId: user.id,
      action: "catalog.import.preview",
      entityType: "catalog_import",
      entityId: null,
      before: null,
      after: {
        fileHash: preview.fileHash,
        summary: preview.summary,
        transport: "presigned",
        objectKeyHash: keyHash,
      },
    });
    return json({
      data: {
        ...preview,
        previewToken: createPreviewToken({
          actorId: user.id,
          fileHash: preview.fileHash,
          format: preview.format,
          planHash: preview.planHash,
          requiresInventory: preview.requiresInventoryCapability,
        }),
      },
    });
  }

  // mode === "commit"
  if (!decodedToken || decodedToken.fileHash !== hashImportFile(text)) {
    throw new ApiError(
      400,
      "preview_required",
      "Preview this exact file before committing the import",
    );
  }

  const result = await commitCatalogImport({
    text,
    filename: parsedKey.filename,
    contentType,
    actorId: user.id,
    previewId: decodedToken.jti,
    expectedPlanHash: decodedToken.planHash,
    confirmDeactivations: body.confirmDeactivations === true,
    transport: "presigned",
    objectKeyHash: keyHash,
  });

  if (result.ok && !result.replayed) {
    // Best-effort cleanup within the request lifetime; keep the object on validation/commit failure for retry.
    await storageService.deleteFile(objectKey).catch(() => {});
  }

  return json({ data: result });
}

export const POST = handleApi(async (request) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");

  const mode = new URL(request.url).searchParams.get("mode") ?? "preview";
  const type = mediaType(request);

  if (type === "multipart/form-data") {
    return handleMultipart(request, user, mode);
  }
  if (type === "application/json") {
    return handleJsonObject(request, user, mode);
  }

  throw new ApiError(
    415,
    "unsupported_media_type",
    "Content-Type must be multipart/form-data or application/json",
  );
});
