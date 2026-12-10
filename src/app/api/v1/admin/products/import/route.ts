import { ApiError, handleApi, json } from "@/app/api/v1/_lib/http";
import { requireApiUser, requireCapability } from "@/app/api/v1/_lib/auth";
import { recordAuditEvent } from "@/modules/authorization/owner-governance";
import { commitCatalogImport, previewCatalogImport } from "@/modules/catalog/import/service";

export const runtime = "nodejs";

/** Hard cap for the v1 multipart transport; the presigned path is #213 follow-up. */
const MAX_IMPORT_BYTES = 10_000_000;

export const POST = handleApi(async (request) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");

  const form = await request.formData();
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
    await recordAuditEvent({
      actorUserId: user.id,
      action: "catalog.import.preview",
      entityType: "catalog_import",
      entityId: null,
      before: null,
      after: { fileHash: preview.fileHash, summary: preview.summary },
    });
    return json({ data: preview });
  }

  if (mode === "commit") {
    if (form.get("confirm") !== "1") {
      throw new ApiError(400, "confirm_required", "Confirm the preview before committing");
    }
    const result = await commitCatalogImport({
      text,
      filename: file.name,
      contentType: file.type,
      actorId: user.id,
    });
    return json({ data: result });
  }

  throw new ApiError(400, "invalid_mode", "mode must be preview or commit");
});
