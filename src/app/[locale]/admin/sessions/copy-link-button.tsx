"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";

interface CopyLinkButtonProps {
  url: string;
  label: string;
  copyLabel: string;
  copiedLabel: string;
  testId?: string;
}

/**
 * Renders an external link plus a copy-to-clipboard button (ISS-117
 * DASH-P2-AC-01: Jitsi link + voice-only fallback copyable). Uses the async
 * clipboard API in secure contexts with a textarea fallback otherwise.
 */
export function CopyLinkButton({
  url,
  label,
  copyLabel,
  copiedLabel,
  testId,
}: CopyLinkButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = url;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard denied — the link itself remains clickable.
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="text-xs font-semibold text-fg-link underline-offset-2 hover:text-fg-link-hover hover:underline"
      >
        {label} ↗
      </a>
      <Button type="button" variant="outline" size="sm" onClick={handleCopy} data-testid={testId}>
        {copied ? copiedLabel : copyLabel}
      </Button>
    </span>
  );
}
