"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ImportCommitResult, ImportPreview } from "@/modules/catalog/import/types";

type Mode = "preview" | "commit";

/**
 * Admin catalog import wizard (ISS-213).
 *
 * The file is sent twice: once for the read-only preview and once for the
 * confirmed commit. The create-only backend re-validates before writing, so a
 * changed database between the two requests is caught rather than trusted.
 */
export function CatalogImportWizard() {
  const t = useTranslations("Admin");
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportCommitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const requestIdRef = useRef(0);
  const selectedFileRef = useRef<File | null>(null);

  async function send(mode: Mode) {
    const selected = file;
    if (!selected) {
      setError(t("importFileRequired"));
      return;
    }
    if (mode === "commit" && previewFile !== selected) {
      setError(t("importPreviewStale"));
      return;
    }
    const requestId = ++requestIdRef.current;
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      if (mode === "commit") {
        body.set("confirm", "1");
        body.set("previewToken", preview?.previewToken ?? "");
      }
      const response = await fetch(`/api/v1/admin/products/import?mode=${mode}`, {
        method: "POST",
        body,
      });
      const payload = (await response.json().catch(() => null)) as
        | { data?: ImportPreview | ImportCommitResult; error?: { message?: string } }
        | null;
      if (requestId !== requestIdRef.current || selectedFileRef.current !== selected) {
        return;
      }
      if (!response.ok || !payload?.data) {
        setError(payload?.error?.message ?? t("importError"));
        return;
      }
      if (mode === "preview") {
        setPreview(payload.data as ImportPreview);
        setPreviewFile(selected);
        setResult(null);
      } else {
        const committed = payload.data as ImportCommitResult;
        setResult(committed);
        if (committed.ok) {
          setPreview(null);
          setPreviewFile(null);
          router.refresh();
        }
      }
    } catch {
      if (requestId === requestIdRef.current) setError(t("importError"));
    } finally {
      if (requestId === requestIdRef.current) setBusy(false);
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
            setPreview(null);
            setPreviewFile(null);
            setResult(null);
            setError(null);
          }}
        />
        <p className="text-xs text-fg-muted">{t("importFileHint")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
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
          disabled={!preview?.ok || previewFile !== file}
          loading={busy}
          onClick={() => send("commit")}
        >
          {t("importCommit")}
        </Button>
      </div>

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

          {preview.products.length > 0 ? (
            <div>
              <h3 className="text-sm font-semibold text-fg-default">{t("importPreviewProducts")}</h3>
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
                : t("importSuccess", {
                    products: result.createdProducts,
                    variants: result.createdVariants,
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
