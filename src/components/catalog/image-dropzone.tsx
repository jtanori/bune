"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_COUNT,
  formatFileSize,
  partitionProductImageFiles,
  productImageAcceptAttribute,
  PRODUCT_IMAGE_ALT_MAX_LENGTH,
  type RejectReason,
} from "@/modules/catalog/image-upload";

/**
 * ImageDropzone — the product-image drop zone (state 10).
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §4.3 names `FileUpload` as "dropzone + file
 * list + errors". This is that molecule for the one upload the product has, and
 * it follows the §4.10 rule that an existing role is extended, not duplicated:
 * it composes the catalogs `Button`, `IconButton`, `Field`, `Input` and `Alert`
 * rather than inventing controls.
 *
 * What makes this a real drop zone rather than a styled `<input type="file">`:
 *
 * 1. **Drag events are counted.** `dragenter`/`dragleave` fire for every child
 *    element the pointer crosses, so a naive `onDragLeave` flickers the
 *    highlight as the cursor moves over the label. A depth counter fixes it, and
 *    the highlight is a token state, never a colour literal.
 * 2. **Keyboard parity.** The drop surface is a `<label>` bound to the real
 *    file input, so Enter/Space/double-click all open the picker, and the native
 *    input stays in the accessibility tree (visually hidden, not `display:none`).
 * 3. **Paste works.** Screenshot-then-paste is the most common flow for product
 *    photos; a drop-only zone quietly loses it.
 * 4. **Every rejection is named.** "That file is not an image", "That file is
 *    6.2 MB; the limit is 5 MB", "This product already has 10 images" — a silent
 *    no-op is the reason people retry the same file five times.
 * 5. **The limit copy is shown before the drop**, so the person is not
 *    negotiating with an invisible rule.
 * 6. **Nothing is claimed until the server confirms.** Upload state is
 *    `pending → uploading → done | failed`; a failed upload keeps the row and the
 *    reason, and the API re-validates type and size server-side (the browser's
 *    `File.type` is advisory).
 *
 * The component performs no fetch of its own; the route supplies
 * `onUpload(file, altText)` and decides what storage and authorization mean.
 */

export interface ImageDropzoneLabels {
  dropHere: string;
  browse: string;
  /** e.g. "PNG, JPEG, WebP or AVIF · up to 5 MB · up to 10 images" */
  limits: string;
  altLabel: string;
  altPlaceholder: string;
  upload: string;
  uploading: string;
  remove: string;
  removeLabel: string;
  retry: string;
  emptyTitle: string;
  emptyHint: string;
  rejectType: string;
  rejectSize: string;
  rejectCount: string;
  rejectEmpty: string;
  rejectDuplicate: string;
  rejectAltLength: string;
  rejectUploadFailed: string;
}

export type UploadStatus = "pending" | "uploading" | "done" | "failed";

export interface StagedImage {
  /** Stable client id; the server id arrives once the upload succeeds. */
  id: string;
  name: string;
  size: number;
  altText: string;
  status: UploadStatus;
  /** Storage URL once the server accepted the file. */
  url?: string;
  error?: string;
}

export interface ImageDropzoneProps {
  /** Images already attached to the product (rendered, not re-uploaded). */
  existing: ReadonlyArray<{ id: string; name: string; url: string; altText: string }>;
  staged: readonly StagedImage[];
  labels: ImageDropzoneLabels;
  /** Called per accepted file. The route owns storage and auth. */
  onUpload: (file: File, altText: string) => Promise<void>;
  onRetry?: (id: string) => void;
  onRemoveStaged?: (id: string) => void;
  onRemoveExisting?: (id: string) => void | Promise<void>;
  disabled?: boolean;
  className?: string;
  "data-testid"?: string;
}

const reasonKey: Record<RejectReason, keyof ImageDropzoneLabels> = {
  type: "rejectType",
  size: "rejectSize",
  count: "rejectCount",
  empty: "rejectEmpty",
  duplicate: "rejectDuplicate",
  alt_length: "rejectAltLength",
  upload_failed: "rejectUploadFailed",
};

export function ImageDropzone({
  existing,
  staged,
  labels,
  onUpload,
  onRetry,
  onRemoveStaged,
  onRemoveExisting,
  disabled = false,
  className,
  "data-testid": testId = "image-dropzone",
}: ImageDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [isDragActive, setIsDragActive] = React.useState(false);
  // `dragenter`/`dragleave` fire per child; counting is the only reliable way to
  // know when the pointer has actually left the zone.
  const dragDepth = React.useRef(0);
  const [rejections, setRejections] = React.useState<RejectReason[]>([]);
  const [altText, setAltText] = React.useState("");

  const usedCount = existing.length + staged.filter((item) => item.status !== "failed").length;
  const atCapacity = usedCount >= PRODUCT_IMAGE_MAX_COUNT;

  const acceptFiles = React.useCallback(
    async (files: FileList | File[]) => {
      if (disabled) return;
      const list = Array.from(files);
      if (list.length === 0) return;

      const { accepted, rejected } = partitionProductImageFiles(list, {
        existingCount: usedCount,
        existingNames: new Set([
          ...existing.map((item) => item.name),
          ...staged.map((item) => item.name),
        ]),
      });

      setRejections(rejected.map((entry) => entry.reason));
      // Sequential, not parallel: each upload is the same product's revision, and
      // the server assigns a sortOrder. Parallel uploads would race that order.
      for (const entry of accepted) {
        await onUpload(entry.file, altText.trim());
      }
      setAltText("");
    },
    [altText, disabled, existing, onUpload, staged, usedCount],
  );

  const handleDrop = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragActive(false);
    void acceptFiles(event.dataTransfer.files);
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLLabelElement>) => {
    const files = Array.from(event.clipboardData?.files ?? []);
    if (files.length === 0) return;
    event.preventDefault();
    void acceptFiles(files);
  };

  const openPicker = () => {
    if (disabled || atCapacity) return;
    inputRef.current?.click();
  };

  return (
    <div className={cn("flex flex-col gap-3", className)} data-testid={testId}>
      {altText.length > PRODUCT_IMAGE_ALT_MAX_LENGTH ? (
        <Alert tone="danger" live="assertive" data-testid="image-alt-error">
          {labels.rejectAltLength}
        </Alert>
      ) : null}

      <Field
        htmlFor={`${testId}-alt`}
        label={labels.altLabel}
        hint={`${altText.length}/${PRODUCT_IMAGE_ALT_MAX_LENGTH}`}
      >
        {(control) => (
          <Input
            {...control}
            type="text"
            value={altText}
            maxLength={PRODUCT_IMAGE_ALT_MAX_LENGTH}
            placeholder={labels.altPlaceholder}
            onChange={(event) => setAltText(event.target.value)}
            disabled={disabled}
          />
        )}
      </Field>

      <label
        // A `<label>` bound to the file input is what gives the zone keyboard and
        // assistive-tech parity: it opens the picker on click, Enter, and Space
        // without a synthetic dialog of our own.
        htmlFor={`${testId}-input`}
        data-testid={`${testId}-surface`}
        data-drag-active={isDragActive ? "true" : "false"}
        data-disabled={disabled || atCapacity ? "true" : "false"}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openPicker();
          }
        }}
        onDragEnter={(event) => {
          event.preventDefault();
          dragDepth.current += 1;
          if (!disabled && !atCapacity) setIsDragActive(true);
        }}
        onDragOver={(event) => {
          // Required: without preventDefault the browser opens the file instead.
          event.preventDefault();
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          dragDepth.current = Math.max(dragDepth.current - 1, 0);
          if (dragDepth.current === 0) setIsDragActive(false);
        }}
        onDrop={handleDrop}
        onPaste={handlePaste}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-card border-control border-dashed border-border-default bg-surface-muted px-card py-8 text-center transition-colors duration-fast ease-standard",
          "data-[drag-active=true]:border-brand-primary data-[drag-active=true]:bg-surface-selected",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset",
          "data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-60",
        )}
      >
        <UploadGlyph />
        <p className="text-sm font-semibold text-fg-default">{labels.dropHere}</p>
        <p className="text-xs text-fg-muted">{labels.limits}</p>
        <span className="mt-1 text-xs font-semibold text-fg-link underline underline-offset-2">
          {labels.browse}
        </span>
        <input
          ref={inputRef}
          id={`${testId}-input`}
          type="file"
          multiple
          accept={productImageAcceptAttribute()}
          className="sr-only"
          disabled={disabled || atCapacity}
          onChange={(event) => {
            if (event.target.files) void acceptFiles(event.target.files);
            // Reset so re-selecting the same file after a fix still fires change.
            event.target.value = "";
          }}
        />
      </label>

      {rejections.length > 0 ? (
        <Alert
          tone="warning"
          live="assertive"
          data-testid="image-rejections"
          action={
            <Button type="button" variant="ghost" size="sm" onClick={() => setRejections([])}>
              {labels.removeLabel}
            </Button>
          }
        >
          <ul className="list-disc ps-4 text-sm">
            {rejections.map((reason, index) => (
              <li key={`${reason}-${index}`}>{labels[reasonKey[reason]]}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {existing.length === 0 && staged.length === 0 ? (
        // The "no files" state belongs here, not only in the surrounding page:
        // an uploader with nothing in it must say so rather than showing a bare
        // frame, and it must say what will fill it.
        <p className="text-xs text-fg-muted" data-testid={`${testId}-empty`}>
          <span className="font-semibold text-fg-default">{labels.emptyTitle}</span>{" "}
          {labels.emptyHint}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid={`${testId}-files`}>
          {existing.map((image) => (
            <li
              key={image.id}
              className="flex items-center justify-between gap-inline rounded-control border-control border-border-subtle bg-surface-card px-card py-2"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-fg-default">
                  {image.name}
                </span>
                <span className="block truncate text-xs text-fg-muted">{image.altText}</span>
              </span>
              {onRemoveExisting ? (
                <IconButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`${labels.remove} ${image.name}`}
                  onClick={() => void onRemoveExisting(image.id)}
                >
                  <span aria-hidden="true">×</span>
                </IconButton>
              ) : null}
            </li>
          ))}

          {staged.map((item) => (
            <li
              key={item.id}
              data-testid={`${testId}-staged-${item.id}`}
              data-status={item.status}
              className="flex items-center justify-between gap-inline rounded-control border-control border-border-subtle bg-surface-card px-card py-2"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-fg-default">
                  {item.name}
                </span>
                <span className="block text-xs text-fg-muted">
                  {formatFileSize(item.size)}
                  {item.status === "uploading" ? ` · ${labels.uploading}` : ""}
                  {item.status === "failed" && item.error ? ` · ${item.error}` : ""}
                </span>
              </span>
              <span className="flex items-center gap-1">
                {item.status === "failed" && onRetry ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onRetry(item.id)}
                  >
                    {labels.retry}
                  </Button>
                ) : null}
                {onRemoveStaged && item.status !== "uploading" ? (
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`${labels.remove} ${item.name}`}
                    onClick={() => onRemoveStaged(item.id)}
                  >
                    <span aria-hidden="true">×</span>
                  </IconButton>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="text-2xs text-fg-subtle" aria-live="polite">
        {usedCount}/{PRODUCT_IMAGE_MAX_COUNT} · {formatFileSize(PRODUCT_IMAGE_MAX_BYTES)}
      </p>
    </div>
  );
}

function UploadGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className="h-8 w-8 text-fg-subtle"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 16V4m0 0L8 8m4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" />
    </svg>
  );
}
