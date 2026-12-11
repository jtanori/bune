import type { ImportCommitResult, ImportPreview } from "./contract";

/** Browser transport for the admin import route; the component owns no fetch. */
async function send<T>(
  file: File,
  mode: "preview" | "commit",
  previewToken?: string,
): Promise<T> {
  const body = new FormData();
  body.set("file", file);
  if (mode === "commit") {
    body.set("confirm", "1");
    body.set("previewToken", previewToken ?? "");
  }

  const response = await fetch(`/api/v1/admin/products/import?mode=${mode}`, {
    method: "POST",
    body,
  });
  const payload = (await response.json().catch(() => null)) as
    | { data?: T; error?: { message?: string } }
    | null;
  if (!response.ok || !payload?.data) {
    throw new Error(payload?.error?.message ?? "The import request failed.");
  }
  return payload.data;
}

export function previewCatalogFile(file: File): Promise<ImportPreview> {
  return send<ImportPreview>(file, "preview");
}

export function commitCatalogFile(
  file: File,
  previewToken: string,
): Promise<ImportCommitResult> {
  return send<ImportCommitResult>(file, "commit", previewToken);
}
