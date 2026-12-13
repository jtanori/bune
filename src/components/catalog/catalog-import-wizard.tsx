"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { ImportCommitResult, ImportPreview } from "@/modules/catalog/import/contract";
import {
  CatalogImportRequestError,
  CatalogImportStorageError,
  MAX_MULTIPART_FALLBACK_BYTES,
  commitCatalogFile,
  commitCatalogObject,
  previewCatalogFile,
  previewCatalogObject,
  requestImportUpload,
  uploadImportFile,
} from "@/modules/catalog/import/client";

type Mode = "preview" | "commit";
type Transport = "presigned" | "multipart";

/**
 * Admin catalog import wizard (ISS-213 / GH-213b).
 *
 * Files upload directly to S3/MinIO through a short-lived presigned POST policy
 * and pass only `{ objectKey }` to preview/commit. When storage is unavailable,
 * files <= 4 MB fall back to the multipart endpoint automatically.
 */
export function CatalogImportWizard() {
  const t = useTranslations("Admin");
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [uploadedObjectKey, setUploadedObjectKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewTransport, setPreviewTransport] = useState<Transport | null>(null);
  const [previewObjectKey, setPreviewObjectKey] = useState<string | null>(null);
  const [result, setResult] = useState<ImportCommitResult | null>(null);
  const [confirmDeactivations, setConfirmDeactivations] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const requestIdRef = useRef(0);
  const selectedFileRef = useRef<File | null>(null);

  function isStaleRequest(requestId: number, selected: File): boolean {
    return requestId !== requestIdRef.current || selectedFileRef.current !== selected;
  }

  function canFallbackToMultipart(selected: File, caught: unknown): boolean {
    if (selected.size > MAX_MULTIPART_FALLBACK_BYTES) return false;
    if (caught instanceof CatalogImportStorageError) return true;
    return (
      caught instanceof CatalogImportRequestError &&
      (caught.code === "storage_unavailable" || caught.status === 503)
    );
  }

  function mapErrorMessage(caught: unknown): string {
    if (caught instanceof CatalogImportStorageError) {
      return t("importStorageUnavailable");
    }
    if (caught instanceof CatalogImportRequestError) {
      switch (caught.code) {
        case "object_not_found":
          return t("importObjectExpired");
        case "object_too_large":
          return t("importObjectTooLarge");
        case "storage_unavailable":
          return t("importStorageUnavailable");
        case "invalid_size":
          return t("importInvalidSize");
        case "invalid_filename":
          return t("importInvalidFilename");
        case "invalid_content_type":
          return t("importInvalidContentType");
        case "invalid_encoding":
          return t("importInvalidEncoding");
        default:
          return caught.message || t("importError");
      }
    }
    return t("importError");
  }

  async function runPresignedOrFallbackPreview(selected: File, requestId: number): Promise<void> {
    let objectKey = uploadedObjectKey;

    if (!objectKey) {
      setStatusMessage(t("importUploading"));
      try {
        const intent = await requestImportUpload(selected);
        if (isStaleRequest(requestId, selected)) return;
        await uploadImportFile(intent, selected);
        if (isStaleRequest(requestId, selected)) return;
        objectKey = intent.objectKey;
        setUploadedObjectKey(objectKey);
      } catch (caught) {
        if (isStaleRequest(requestId, selected)) return;
        if (canFallbackToMultipart(selected, caught)) {
          setStorageWarning(t("importFallbackWarning"));
          setStatusMessage(t("importPreviewing"));
          const fallbackPreview = await previewCatalogFile(selected);
          if (isStaleRequest(requestId, selected)) return;
          setPreview(fallbackPreview);
          setPreviewFile(selected);
          setPreviewTransport("multipart");
          setPreviewObjectKey(null);
          setConfirmDeactivations(false);
          setResult(null);
          return;
        }
        throw caught;
      }
    }

    setStatusMessage(t("importPreviewing"));
    try {
      const nextPreview = await previewCatalogObject(objectKey);
      if (isStaleRequest(requestId, selected)) return;
      setPreview(nextPreview);
      setPreviewFile(selected);
      setPreviewTransport("presigned");
      setPreviewObjectKey(objectKey);
      setConfirmDeactivations(false);
      setResult(null);
    } catch (caught) {
      if (isStaleRequest(requestId, selected)) return;
      if (caught instanceof CatalogImportRequestError && caught.code === "object_not_found") {
        setUploadedObjectKey(null);
        setPreview(null);
        setPreviewFile(null);
        setPreviewTransport(null);
        setPreviewObjectKey(null);
        throw caught;
      }
      if (canFallbackToMultipart(selected, caught)) {
        setUploadedObjectKey(null);
        setStorageWarning(t("importFallbackWarning"));
        const fallbackPreview = await previewCatalogFile(selected);
        if (isStaleRequest(requestId, selected)) return;
        setPreview(fallbackPreview);
        setPreviewFile(selected);
        setPreviewTransport("multipart");
        setPreviewObjectKey(null);
        setConfirmDeactivations(false);
        setResult(null);
        return;
      }
      throw caught;
    }
  }

  async function refreshStalePreview(
    selected: File,
    transport: Transport,
    objectKey: string | null,
    requestId: number,
  ): Promise<void> {
    setStatusMessage(t("importPreviewing"));
    const refreshed =
      transport === "presigned" && objectKey
        ? await previewCatalogObject(objectKey)
        : await previewCatalogFile(selected);
    if (isStaleRequest(requestId, selected)) return;
    setPreview(refreshed);
    setPreviewFile(selected);
    setPreviewTransport(transport);
    setPreviewObjectKey(objectKey);
    setConfirmDeactivations(false);
    setResult(null);
    setError(t("importPreviewStaleRefreshed"));
  }

  async function send(mode: Mode) {
    const selected = file;
    if (!selected) {
      setError(t("importFileRequired"));
      return;
    }
    if (selected.size === 0) {
      setError(t("importFileEmpty"));
      return;
    }
    if (mode === "commit") {
      if (
        previewFile !== selected ||
        !previewTransport ||
        (previewTransport === "presigned" && !previewObjectKey)
      ) {
        setError(t("importPreviewStale"));
        return;
      }
    }

    const requestId = ++requestIdRef.current;
    setBusy(true);
    setError(null);
    if (mode === "preview") {
      setStorageWarning(null);
    }

    try {
      if (mode === "preview") {
        await runPresignedOrFallbackPreview(selected, requestId);
        return;
      }

      let activeTransport: Transport = previewTransport!;
      let activeObjectKey = previewObjectKey;
      let committed: ImportCommitResult;
      try {
        committed =
          activeTransport === "presigned"
            ? await commitCatalogObject({
                objectKey: activeObjectKey!,
                previewToken: preview?.previewToken ?? "",
                confirmDeactivations,
              })
            : await commitCatalogFile(selected, preview?.previewToken ?? "", confirmDeactivations);
      } catch (commitCaught) {
        if (isStaleRequest(requestId, selected)) return;
        if (
          activeTransport === "presigned" &&
          !(
            commitCaught instanceof CatalogImportRequestError &&
            (commitCaught.code === "object_not_found" || commitCaught.code === "preview_stale")
          ) &&
          canFallbackToMultipart(selected, commitCaught)
        ) {
          setStorageWarning(t("importFallbackWarning"));
          setUploadedObjectKey(null);
          setPreviewTransport("multipart");
          setPreviewObjectKey(null);
          activeTransport = "multipart";
          activeObjectKey = null;
          committed = await commitCatalogFile(
            selected,
            preview?.previewToken ?? "",
            confirmDeactivations,
          );
        } else {
          throw commitCaught;
        }
      }

      if (isStaleRequest(requestId, selected)) return;

      if (!committed.ok && committed.issues.some((issue) => issue.code === "preview_stale")) {
        await refreshStalePreview(selected, activeTransport, activeObjectKey, requestId);
        return;
      }

      setResult(committed);
      if (committed.ok) {
        setPreview(null);
        setPreviewFile(null);
        setPreviewTransport(null);
        setPreviewObjectKey(null);
        setUploadedObjectKey(null);
        router.refresh();
      }
    } catch (caught) {
      if (isStaleRequest(requestId, selected)) return;
      if (caught instanceof CatalogImportRequestError) {
        if (caught.code === "preview_stale" && previewTransport) {
          try {
            await refreshStalePreview(selected, previewTransport, previewObjectKey, requestId);
            return;
          } catch (refreshCaught) {
            if (!isStaleRequest(requestId, selected)) {
              setError(mapErrorMessage(refreshCaught));
            }
            return;
          }
        }
        if (caught.code === "object_not_found") {
          setUploadedObjectKey(null);
          setPreview(null);
          setPreviewFile(null);
          setPreviewTransport(null);
          setPreviewObjectKey(null);
        }
      }
      setError(mapErrorMessage(caught));
    } finally {
      if (requestId === requestIdRef.current) {
        setBusy(false);
        setStatusMessage(null);
      }
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor="catalog-import-file" className="text-sm font-semibold text-fg-default">
          {t("importFileLabel")}
        </label>
        <input
          id="catalog-import-file"
          type="file"
          accept=".csv,.tsv,.json,.ndjson,.jsonl,text/csv,application/json"
          className="block w-full rounded-control border border-border-default bg-surface-card px-3 py-2 text-sm text-fg-default file:mr-3 file:rounded-control file:border-0 file:bg-surface-muted file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-fg-default"
          data-testid="catalog-import-file"
          disabled={busy}
          onChange={(event) => {
            const nextFile = event.target.files?.[0] ?? null;
            selectedFileRef.current = nextFile;
            requestIdRef.current += 1;
            setBusy(false);
            setFile(nextFile);
            setUploadedObjectKey(null);
            setPreview(null);
            setPreviewFile(null);
            setPreviewTransport(null);
            setPreviewObjectKey(null);
            setConfirmDeactivations(false);
            setStorageWarning(null);
            setStatusMessage(null);
            setResult(null);
            setError(null);
          }}
        />
        <p className="text-xs text-fg-muted">{t("importFileHint")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!file}
          loading={busy}
          onClick={() => send("preview")}
        >
          {t("importPreview")}
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={
            !preview?.ok ||
            previewFile !== file ||
            (preview.deactivations.length > 0 && !confirmDeactivations)
          }
          loading={busy}
          onClick={() => send("commit")}
        >
          {t("importCommit")}
        </Button>
        {statusMessage ? (
          <span className="text-sm text-fg-muted" role="status" data-testid="catalog-import-status">
            {statusMessage}
          </span>
        ) : null}
      </div>

      {storageWarning ? (
        <Alert tone="warning" live="polite" data-testid="catalog-import-fallback-warning">
          {storageWarning}
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="danger" live="assertive">
          {error}
        </Alert>
      ) : null}

      {preview ? (
        <div className="flex flex-col gap-3" data-testid="catalog-import-preview">
          <Alert
            tone={preview.ok ? "success" : "warning"}
            live="polite"
            title={t("importSummary", {
              products: preview.summary.products,
              variants: preview.summary.variants,
              errors: preview.summary.errors,
            })}
          >
            {preview.ok ? t("importNoIssues") : t("importIssuesTitle")}
          </Alert>

          <p className="text-sm text-fg-muted" data-testid="catalog-import-actions">
            {t("importActionSummary", {
              create: preview.summary.create,
              update: preview.summary.update,
              deactivate: preview.summary.deactivate,
            })}
          </p>

          {preview.deactivations.length > 0 ? (
            <div
              className="rounded-card border border-status-warning-border bg-status-warning-bg p-4"
              data-testid="catalog-import-deactivations"
            >
              <h3 className="text-sm font-semibold text-fg-default">
                {t("importDeactivationsTitle")}
              </h3>
              <ul className="mt-2 flex flex-col gap-1 text-sm text-fg-muted">
                {preview.deactivations.map((deactivation) => (
                  <li key={deactivation.variantId}>
                    {t("importDeactivationRow", {
                      sku: deactivation.sku,
                      slug: deactivation.slug,
                    })}
                  </li>
                ))}
              </ul>
              <label
                htmlFor="catalog-import-confirm-deactivations"
                className="mt-3 flex items-start gap-2 text-sm text-fg-default"
              >
                <Checkbox
                  id="catalog-import-confirm-deactivations"
                  checked={confirmDeactivations}
                  onChange={(event) => setConfirmDeactivations(event.target.checked)}
                  disabled={busy}
                />
                <span>{t("importDeactivationsConfirm")}</span>
              </label>
            </div>
          ) : null}

          {preview.products.length > 0 ? (
            <div>
              <h3 className="text-sm font-semibold text-fg-default">
                {t("importPreviewProducts")}
              </h3>
              <ul className="mt-2 flex flex-col gap-1 text-sm text-fg-muted">
                {preview.products.map((product) => (
                  <li key={`${product.row}-${product.slug}`}>
                    <span className="font-medium text-fg-default">{product.slug}</span> —{" "}
                    {product.title} ({product.variants} {t("importVariants")})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {preview.issues.length > 0 ? (
            <div data-testid="catalog-import-issues">
              <h3 className="text-sm font-semibold text-fg-default">{t("importIssues")}</h3>
              <ul className="mt-2 flex flex-col gap-1 text-sm text-status-error-fg">
                {preview.issues.map((issue, index) => (
                  <li key={`${issue.row ?? "file"}-${issue.field ?? "issue"}-${index}`}>
                    {issue.row ? `${t("importRow", { row: issue.row })}: ` : null}
                    {issue.field ? `${issue.field}: ` : null}
                    {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {result ? (
        <Alert
          tone={result.ok ? (result.replayed ? "info" : "success") : "danger"}
          live={result.ok ? "polite" : "assertive"}
          title={
            result.ok
              ? result.replayed
                ? t("importReplayed", {
                    products: result.createdProducts,
                    variants: result.createdVariants,
                  })
                : t("importCommitResult", {
                    created: result.createdProducts,
                    updated: result.updatedProducts,
                    deactivated: result.deactivatedVariants,
                    stock: result.stockChanges,
                  })
              : t("importError")
          }
        >
          {result.issues.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-1">
              {result.issues.map((issue, index) => (
                <li key={`${issue.row ?? "file"}-${index}`}>{issue.message}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}
    </div>
  );
}
