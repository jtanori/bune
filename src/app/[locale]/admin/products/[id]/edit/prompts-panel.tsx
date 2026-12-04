"use client";

import React, { useRef, useState } from "react";
import type { MarketingPromptDraft } from "@/modules/catalog/marketing-prompts";

interface PromptsPanelProps {
  drafts: MarketingPromptDraft[];
  labels: {
    heading: string;
    description: string;
    copy: string;
    copied: string;
    download: string;
    copyHintLabel: string;
  };
}

/**
 * Prompts tab (ISS-116 PRMPT-AC-01): renders the deterministic draft set with
 * per-draft copy-to-clipboard and download-.txt. Client-local only — no network,
 * no LLM (PRMPT-AC-03). Clipboard uses `navigator.clipboard` with a graceful
 * select-all fallback for non-secure contexts.
 */
export function PromptsPanel({ drafts, labels }: PromptsPanelProps) {
  return (
    <div className="space-y-4" data-testid="prompts-panel">
      <div>
        <h2 className="text-lg font-bold text-slate-900">{labels.heading}</h2>
        <p className="mt-1 text-xs text-slate-500">{labels.description}</p>
      </div>
      {drafts.map((draft) => (
        <PromptCard key={draft.id} draft={draft} labels={labels} />
      ))}
    </div>
  );
}

function PromptCard({
  draft,
  labels,
}: {
  draft: MarketingPromptDraft;
  labels: PromptsPanelProps["labels"];
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const text = draft.prompt;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        // Graceful fallback for non-secure contexts: select + execCommand.
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.select();
          document.execCommand("copy");
        }
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard denied — leave the text selected so the user can copy manually.
      textareaRef.current?.select();
    }
  }

  function handleDownload() {
    const blob = new Blob([draft.prompt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${draft.id}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{draft.title}</h3>
          {draft.copyHint && (
            <p className="mt-0.5 text-[11px] text-slate-500">
              {labels.copyHintLabel}: {draft.copyHint}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleCopy}
            data-testid={`copy-prompt-${draft.id}`}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copied ? labels.copied : labels.copy}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            data-testid={`download-prompt-${draft.id}`}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            {labels.download}
          </button>
        </div>
      </div>
      {/* Rendered as text (no dangerouslySetInnerHTML) — merchant-supplied
          product text is embedded verbatim in the prompt (ISS-116 security). */}
      <textarea
        ref={textareaRef}
        readOnly
        value={draft.prompt}
        data-testid={`prompt-text-${draft.id}`}
        rows={Math.min(10, Math.max(4, Math.ceil(draft.prompt.length / 80)))}
        className="mt-3 w-full resize-y rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none"
      />
    </div>
  );
}
