"use client";

import React, { useRef, useState } from "react";
import type { MarketingPromptDraft } from "@/modules/catalog/marketing-prompts";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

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
    <div className="flex flex-col gap-4" data-testid="prompts-panel">
      <div>
        <h2 className="text-base font-semibold text-fg-default">{labels.heading}</h2>
        <p className="mt-1 text-xs text-fg-muted">{labels.description}</p>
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
    <AdminFormSection
      title={draft.title}
      description={draft.copyHint ? `${labels.copyHintLabel}: ${draft.copyHint}` : undefined}
      actions={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopy}
            data-testid={`copy-prompt-${draft.id}`}
          >
            {copied ? labels.copied : labels.copy}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleDownload}
            data-testid={`download-prompt-${draft.id}`}
          >
            {labels.download}
          </Button>
        </>
      }
    >
      {/* Rendered as text (no dangerouslySetInnerHTML) — merchant-supplied
          product text is embedded verbatim in the prompt (ISS-116 security). */}
      <Textarea
        ref={textareaRef}
        readOnly
        value={draft.prompt}
        data-testid={`prompt-text-${draft.id}`}
        aria-label={draft.title}
        rows={Math.min(10, Math.max(4, Math.ceil(draft.prompt.length / 80)))}
        className="resize-y font-mono text-xs leading-relaxed"
      />
    </AdminFormSection>
  );
}
