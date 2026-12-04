"use client";

import React, { useState } from "react";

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
export function CopyLinkButton({ url, label, copyLabel, copiedLabel, testId }: CopyLinkButtonProps) {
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
    <span className="inline-flex items-center gap-1.5">
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="text-xs font-semibold text-sky-600 hover:underline"
      >
        {label} ↗
      </a>
      <button
        type="button"
        onClick={handleCopy}
        data-testid={testId}
        className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50"
      >
        {copied ? copiedLabel : copyLabel}
      </button>
    </span>
  );
}
