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
  name: string;
  altText: string | null;
  sortOrder: number;
}

export interface ProductImagesPanelLabels extends ImageDropzoneLabels {
  sectionTitle: string;
  sectionHint: string;
  savedBanner: string;
  removedBanner: string;
  removeFailed: string;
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
  const [error, setError] = React.useState<string | null>(null);
  // A `File` cannot be recovered from a rendered row, so failed uploads keep
  // their original object here. Without it "Retry" can only re-announce the
  // failure, which is what an earlier version of this panel did.
  const retryableFiles = React.useRef(new Map<string, File>());

  // The status alone cannot distinguish "too many images" from "not an image":
  // both are 422. The code can, and it matters because the operator's fix
  // differs (remove one vs. pick another file).
  const labelFromError = (status: number, code?: string, detail?: string): string => {
    if (code === "image_limit_reached") return labels.rejectCount;
    if (code === "file_too_large" || status === 413) return labels.rejectSize;
    if (code === "unsupported_media_type" || code === "content_type_mismatch" || status === 422) {
      return labels.rejectType;
    }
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
          data?: { id: string; url: string; name?: string; altText: string | null; sortOrder: number };
          error?: { code?: string; message?: string };
        } | null;

        if (!response.ok || !payload?.data) {
          setStaged((current) =>
            current.map((item) =>
              item.id === id
                ? {
                    ...item,
                    status: "failed",
                    error: labelFromError(
                      response.status,
                      payload?.error?.code,
                      payload?.error?.message,
                    ),
                  }
                : item,
            ),
          );
          return;
        }

        const data = payload.data;
        retryableFiles.current.delete(id);
        setStaged((current) => current.filter((item) => item.id !== id));
        setExisting((current) => [
          ...current,
          {
            id: data.id,
            url: data.url,
            name: data.name ?? data.url.split("/").pop() ?? data.url,
            altText: data.altText,
            sortOrder: data.sortOrder,
          },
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
      retryableFiles.current.set(id, file);
      await uploadOne(id, file, altText);
    },
    [uploadOne],
  );

  const retry = React.useCallback(
    (id: string) => {
      const file = retryableFiles.current.get(id);
      const altText = staged.find((item) => item.id === id)?.altText ?? "";
      // A validation rejection will simply fail again with the same reason; a
      // network failure is the case worth retrying, and it needs the bytes.
      if (!file) return;
      void uploadOne(id, file, altText);
    },
    // `staged` is read only for the row's alt text, which the upload re-reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uploadOne, staged],
  );

  const removeExisting = React.useCallback(
    async (id: string) => {
      setError(null);
      try {
        const response = await fetch(`/api/v1/admin/products/${productId}/images/${id}`, {
          method: "DELETE",
        });
        if (!response.ok) {
          setError(labels.removeFailed);
          return;
        }
        setExisting((current) => current.filter((image) => image.id !== id));
        setNotice(labels.removedBanner);
      } catch {
        setError(labels.removeFailed);
      }
    },
    [productId, labels.removeFailed, labels.removedBanner],
  );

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
      {error ? (
        <p
          role="alert"
          className="text-sm font-medium text-status-error-fg"
          data-testid="image-remove-error"
        >
          {error}
        </p>
      ) : null}

      <ImageDropzone
        existing={existing.map((image) => ({
          id: image.id,
          name: image.name,
          url: image.url,
          altText: image.altText ?? "",
        }))}
        staged={staged}
        labels={labels}
        onUpload={handleUpload}
        onRetry={retry}
        onRemoveStaged={(id) => {
          retryableFiles.current.delete(id);
          setStaged((current) => current.filter((item) => item.id !== id));
        }}
        onRemoveExisting={removeExisting}
      />

      <p className="text-2xs text-fg-subtle">
        {labels.limits} · {formatFileSize(PRODUCT_IMAGE_MAX_BYTES)} · {PRODUCT_IMAGE_MAX_COUNT}
      </p>
    </div>
  );
}
