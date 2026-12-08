"use client";

import * as React from "react";
import { ImageDropzone, type StagedImage } from "@/components/catalog/image-dropzone";
import type { ImageDropzoneLabels } from "@/components/catalog/image-dropzone";
import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_COUNT,
  formatFileSize,
} from "@/modules/catalog/image-upload";

/**
 * ProductImagesPanel — the admin product gallery editor (state 10).
 *
 * The route owns authorization and the data; this file owns only the upload
 * lifecycle, because a `File` cannot cross the server/client boundary. It posts
 * to `POST /api/v1/admin/products/[id]/images`, which re-checks `catalog:manage`
 * and re-validates the bytes — the drop zone's checks are a courtesy, never the
 * boundary.
 *
 * State names are deliberate:
 * - `pending`   — accepted locally, not yet sent
 * - `uploading` — request in flight
 * - `done`      — the server returned an id and a storage URL
 * - `failed`    — the server (or the network) said no; the row keeps its reason
 *                 so the operator can fix the file instead of guessing
 *
 * A failure never removes the row: silently dropping a rejected file is how
 * people conclude "the drop zone is broken" and stop reading the limits.
 */

export interface ExistingProductImage {
  id: string;
  url: string;
  altText: string | null;
  sortOrder: number;
}

export interface ProductImagesPanelLabels extends ImageDropzoneLabels {
  sectionTitle: string;
  sectionHint: string;
  savedBanner: string;
}

export function ProductImagesPanel({
  productId,
  initialImages,
  labels,
}: {
  productId: string;
  initialImages: readonly ExistingProductImage[];
  labels: ProductImagesPanelLabels;
}) {
  const [existing, setExisting] = React.useState<ExistingProductImage[]>([...initialImages]);
  const [staged, setStaged] = React.useState<StagedImage[]>([]);
  const [notice, setNotice] = React.useState<string | null>(null);

  const labelFromHttpStatus = (status: number, detail?: string): string => {
    if (status === 413) return labels.rejectSize;
    if (status === 422) return labels.rejectType;
    if (status === 503) return detail || labels.rejectUploadFailed;
    return labels.rejectUploadFailed;
  };

  const uploadOne = React.useCallback(
    async (id: string, file: File, altText: string) => {
      setStaged((current) =>
        current.map((item) =>
          item.id === id ? { ...item, status: "uploading", error: undefined } : item,
        ),
      );

      const body = new FormData();
      body.append("file", file);
      if (altText) body.append("altText", altText);

      try {
        const response = await fetch(`/api/v1/admin/products/${productId}/images`, {
          method: "POST",
          body,
        });
        const payload = (await response.json().catch(() => null)) as {
          data?: { id: string; url: string; altText: string | null; sortOrder: number };
          error?: { message?: string };
        } | null;

        if (!response.ok || !payload?.data) {
          setStaged((current) =>
            current.map((item) =>
              item.id === id
                ? {
                    ...item,
                    status: "failed",
                    error: labelFromHttpStatus(response.status, payload?.error?.message),
                  }
                : item,
            ),
          );
          return;
        }

        const data = payload.data;
        setStaged((current) => current.filter((item) => item.id !== id));
        setExisting((current) => [
          ...current,
          { id: data.id, url: data.url, altText: data.altText, sortOrder: data.sortOrder },
        ]);
        setNotice(labels.savedBanner);
      } catch {
        // A network failure is not a validation failure; say so.
        setStaged((current) =>
          current.map((item) =>
            item.id === id ? { ...item, status: "failed", error: labels.rejectUploadFailed } : item,
          ),
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      productId,
      labels.rejectSize,
      labels.rejectType,
      labels.rejectUploadFailed,
      labels.savedBanner,
    ],
  );

  const handleUpload = React.useCallback(
    async (file: File, altText: string) => {
      const id = `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const stagedItem: StagedImage = {
        id,
        name: file.name,
        size: file.size,
        altText,
        status: "pending",
      };
      // Show the row immediately: a slow upload with no feedback is the same to
      // the operator as a dropped file.
      setStaged((current) => [...current, stagedItem]);
      await uploadOne(id, file, altText);
    },
    [uploadOne],
  );

  const retry = React.useCallback((id: string) => {
    // The original File object is gone after the failed request; the row stays
    // so the person can remove it, and the reason stays visible. Retrying a
    // server-side rejection would just fail again.
    setStaged((current) =>
      current.map((item) => (item.id === id ? { ...item, status: "failed" } : item)),
    );
  }, []);

  const removeExisting = React.useCallback((id: string) => {
    // The images tab is additive for now: unlinking an image is a product-save
    // concern, so removal here only hides it for this session and the page says so.
    setExisting((current) => current.filter((image) => image.id !== id));
  }, []);

  return (
    <div className="flex flex-col gap-4" data-testid="product-images-panel">
      <div>
        <h2 className="text-base font-bold text-fg-default">{labels.sectionTitle}</h2>
        <p className="mt-1 text-sm text-fg-muted">{labels.sectionHint}</p>
      </div>

      {notice ? (
        <p
          role="status"
          className="text-sm font-medium text-status-success-fg"
          data-testid="image-saved"
        >
          {notice}
        </p>
      ) : null}

      <ImageDropzone
        existing={existing.map((image) => ({
          id: image.id,
          name: image.url.split("/").pop() ?? image.url,
          url: image.url,
          altText: image.altText ?? "",
        }))}
        staged={staged}
        labels={labels}
        onUpload={handleUpload}
        onRetry={retry}
        onRemoveStaged={(id) => setStaged((current) => current.filter((item) => item.id !== id))}
        onRemoveExisting={removeExisting}
      />

      <p className="text-2xs text-fg-subtle">
        {labels.limits} · {formatFileSize(PRODUCT_IMAGE_MAX_BYTES)} · {PRODUCT_IMAGE_MAX_COUNT}
      </p>
    </div>
  );
}
