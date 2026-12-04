"use client";

import React, { useState } from "react";
import { getDeliverableDownloadUrlAction } from "@/app/actions/deliverables";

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
        className="text-xs font-semibold text-sky-600 hover:underline"
      >
        {openLabel} ↗
      </a>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        data-testid={`deliverable-presign-${deliverableId}`}
        className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
      >
        {loading ? loadingLabel : label}
      </button>
      {error && <span className="text-[11px] text-red-600">{error}</span>}
    </span>
  );
}
