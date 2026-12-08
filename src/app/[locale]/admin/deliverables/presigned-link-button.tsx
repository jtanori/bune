"use client";

import React, { useState } from "react";
import { getDeliverableDownloadUrlAction } from "@/app/actions/deliverables";
import { Button } from "@/components/ui/button";

interface PresignedLinkButtonProps {
  deliverableId: string;
  label: string;
  openLabel: string;
  loadingLabel: string;
}

/**
 * Fetches a short-lived presigned download URL on demand (ISS-117
 * DASH-P3-AC-02) via the existing `getDeliverableDownloadUrlAction`, which
 * re-checks ownership server-side (admins pass). The URL is never baked into
 * server-rendered HTML because it expires.
 */
export function PresignedLinkButton({
  deliverableId,
  label,
  openLabel,
  loadingLabel,
}: PresignedLinkButtonProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    setLoading(true);
    setError(null);
    try {
      const result = await getDeliverableDownloadUrlAction(deliverableId);
      if (result.success && result.downloadUrl) {
        setUrl(result.downloadUrl);
      } else {
        setError(result.error ?? "error");
      }
    } catch {
      setError("error");
    } finally {
      setLoading(false);
    }
  }

  if (url) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        data-testid={`deliverable-link-${deliverableId}`}
        className="text-xs font-semibold text-fg-link underline-offset-2 hover:text-fg-link-hover hover:underline"
      >
        {openLabel} ↗
      </a>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleClick}
        loading={loading}
        data-testid={`deliverable-presign-${deliverableId}`}
      >
        {loading ? loadingLabel : label}
      </Button>
      {error && (
        <span role="alert" className="text-xs text-status-error">
          {error}
        </span>
      )}
    </span>
  );
}
