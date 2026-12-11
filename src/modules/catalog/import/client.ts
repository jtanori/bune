import type { ImportCommitResult, ImportPreview } from "./contract";

/** API-originated error; transport failures stay generic and localized by the UI. */
export class CatalogImportRequestError extends Error {}

/** Browser transport for the admin import route; the component owns no fetch. */
async function send<T>(
  file: File,
  mode: "preview" | "commit",
  previewToken?: string,
  confirmDeactivations = false,
): Promise<T> {
  const body = new FormData();
  body.set("file", file);
  if (mode === "commit") {
    body.set("confirm", "1");
    body.set("previewToken", previewToken ?? "");
    body.set("confirmDeactivations", confirmDeactivations ? "1" : "0");
  }

  const response = await fetch(`/api/v1/admin/products/import?mode=${mode}`, {
    method: "POST",
    body,
  });
  const payload = (await response.json().catch(() => null)) as {
    data?: T;
    error?: { message?: string };
  } | null;
  if (!response.ok || !payload?.data) {
    throw new CatalogImportRequestError(payload?.error?.message ?? "");
  }
  return payload.data;
}

export function previewCatalogFile(file: File): Promise<ImportPreview> {
  return send<ImportPreview>(file, "preview");
}

export function commitCatalogFile(
  file: File,
  previewToken: string,
  confirmDeactivations = false,
): Promise<ImportCommitResult> {
  return send<ImportCommitResult>(file, "commit", previewToken, confirmDeactivations);
}
