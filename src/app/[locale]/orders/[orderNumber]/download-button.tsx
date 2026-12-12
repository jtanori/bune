"use client";

import { useState, useTransition } from "react";
import { getDeliverableDownloadUrlAction } from "@/app/actions/deliverables";

export default function DeliverableDownloadButton({ deliverableId }: { deliverableId: string }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleDownload = () => {
    setError(null);
    startTransition(async () => {
      const result = await getDeliverableDownloadUrlAction(deliverableId);
      if (result.success && result.downloadUrl) {
        window.open(result.downloadUrl, "_blank");
      } else {
        setError(result.error || "Failed to download");
      }
    });
  };

  return (
    <div>
      <button
        onClick={handleDownload}
        disabled={isPending}
        className="rounded-md bg-brand-primary px-4 py-2 text-xs font-semibold text-fg-on-brand shadow-sm hover:bg-brand-primary-hover disabled:opacity-50"
      >
        {isPending ? "Generating..." : "Download File"}
      </button>
      {error && <p className="mt-1 text-xs text-status-error-fg">{error}</p>}
    </div>
  );
}
