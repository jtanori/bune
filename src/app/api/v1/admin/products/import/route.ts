import { ApiError, handleApi, json } from "@/app/api/v1/_lib/http";
import { requireApiUser, requireCapability } from "@/app/api/v1/_lib/auth";
import { recordAuditEvent } from "@/modules/authorization/owner-governance";
import {
  commitCatalogImport,
  hashImportFile,
  previewCatalogImport,
} from "@/modules/catalog/import/service";
import { createPreviewToken, decodePreviewToken } from "@/modules/catalog/import/preview-token";
import { detectFormat } from "@/modules/catalog/import/parser";
import { readBoundedRequestBytes } from "@/modules/catalog/image-upload";

export const runtime = "nodejs";

/** Hard cap for the v1 multipart transport; the presigned path is #213 follow-up. */
const MAX_IMPORT_BYTES = 10_000_000;
/** Bound the whole multipart body (file + boundaries) before parsing it. */
const MAX_IMPORT_REQUEST_BYTES = MAX_IMPORT_BYTES + 1_000_000;

export const POST = handleApi(async (request) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");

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

  const mode = new URL(request.url).searchParams.get("mode") ?? "preview";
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
      after: { fileHash: preview.fileHash, summary: preview.summary },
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
    });
    return json({ data: result });
  }

  throw new ApiError(400, "invalid_mode", "mode must be preview or commit");
});
