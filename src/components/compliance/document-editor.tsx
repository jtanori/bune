"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { saveLegalDraftAction } from "@/app/actions/legal";
import { interpolateLegalText } from "@/modules/compliance/interpolate";
import type { LegalContent, LegalIdentity, LegalLocale } from "@/modules/compliance/types";
import { LegalActionForm } from "./legal-action-form";

const inputClass = "mt-1 block w-full rounded-lg border border-zinc-300 bg-white p-2 text-sm";

export function DocumentEditor({
  documentId,
  version,
  content,
  identity,
  locale,
}: {
  documentId: string;
  version: number;
  content: Omit<LegalContent, "requiredIdentityFields">;
  identity: LegalIdentity;
  locale: LegalLocale;
}) {
  const t = useTranslations("LegalAdmin");
  const [title, setTitle] = useState(content.title);
  const [summary, setSummary] = useState(content.summary);
  const [sections, setSections] = useState(content.sections);
  const preview = (text: string) => interpolateLegalText(text, identity, locale).text;
  return (
    <LegalActionForm action={saveLegalDraftAction} label={t("saveDraft")} testId="legal-draft-form">
      <input type="hidden" name="documentId" value={documentId} />
      <input type="hidden" name="expectedVersion" value={version} />
      <input type="hidden" name="sections" value={JSON.stringify(sections)} />
      <label className="block text-sm font-medium">
        {t("documentTitle")}
        <input
          className={inputClass}
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={255}
        />
      </label>
      <div>
        <label className="block text-sm font-medium" htmlFor="legal-summary">
          {t("summary")}
        </label>
        <textarea
          id="legal-summary"
          className={inputClass}
          name="summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          required
          maxLength={2000}
          rows={3}
        />
      </div>
      <p className="text-sm text-zinc-600">{t("sectionsHint")}</p>
      {sections.map((section, index) => (
        <fieldset
          key={index}
          data-testid="legal-section-editor"
          className="space-y-3 rounded-lg border p-4"
        >
          <legend className="px-1 text-sm font-semibold">
            {t("section")} {index + 1}
          </legend>
          <label className="block text-sm">
            {t("sectionId")}
            <input
              className={inputClass}
              value={section.id}
              required
              pattern="[a-z][a-z0-9-]*"
              maxLength={80}
              onChange={(event) =>
                setSections(
                  sections.map((entry, i) =>
                    i === index ? { ...entry, id: event.target.value } : entry,
                  ),
                )
              }
            />
          </label>
          <label className="block text-sm">
            {t("documentTitle")}
            <input
              className={inputClass}
              value={section.title}
              required
              maxLength={255}
              onChange={(event) =>
                setSections(
                  sections.map((entry, i) =>
                    i === index ? { ...entry, title: event.target.value } : entry,
                  ),
                )
              }
            />
          </label>
          <div>
            <label className="block text-sm" htmlFor={`legal-body-${index}`}>
              {t("body")}
            </label>
            <textarea
              id={`legal-body-${index}`}
              className={inputClass}
              value={section.body}
              required
              maxLength={20000}
              rows={5}
              onChange={(event) =>
                setSections(
                  sections.map((entry, i) =>
                    i === index ? { ...entry, body: event.target.value } : entry,
                  ),
                )
              }
            />
          </div>
          <button
            type="button"
            className="text-sm text-red-700 underline disabled:opacity-50"
            disabled={sections.length <= 1}
            onClick={() => setSections(sections.filter((_, i) => i !== index))}
          >
            {t("removeSection")}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="text-sm underline"
        disabled={sections.length >= 40}
        onClick={() =>
          setSections([...sections, { id: `section-${sections.length + 1}`, title: "", body: "" }])
        }
      >
        {t("addSection")}
      </button>
      <details
        data-testid="legal-draft-preview"
        className="rounded-lg border border-amber-300 bg-amber-50 p-4"
      >
        <summary className="cursor-pointer font-semibold">{t("preview")}</summary>
        <div className="mt-4 space-y-4">
          <p className="text-sm font-semibold">{t("previewNotice")}</p>
          <h2 className="text-xl font-bold">{preview(title)}</h2>
          <p>{preview(summary)}</p>
          {sections.map((section, index) => (
            <section key={index}>
              <h3 className="font-bold">{preview(section.title)}</h3>
              <p className="whitespace-pre-wrap">{preview(section.body)}</p>
            </section>
          ))}
        </div>
      </details>
    </LegalActionForm>
  );
}
