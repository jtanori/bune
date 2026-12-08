"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { saveLegalDraftAction } from "@/app/actions/legal";
import { interpolateLegalText } from "@/modules/compliance/interpolate";
import type { LegalContent, LegalIdentity, LegalLocale } from "@/modules/compliance/types";
import { LegalActionForm } from "./legal-action-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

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
      <Field label={t("documentTitle")} htmlFor="legal-title" required>
        <Input
          id="legal-title"
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={255}
        />
      </Field>
      <Field label={t("summary")} htmlFor="legal-summary" required>
        <Textarea
          id="legal-summary"
          name="summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          required
          maxLength={2000}
          rows={3}
        />
      </Field>
      <p className="text-sm text-fg-muted">{t("sectionsHint")}</p>
      {sections.map((section, index) => (
        <fieldset
          key={index}
          data-testid="legal-section-editor"
          className="flex flex-col gap-3 rounded-control border-control border-border-subtle p-card"
        >
          <legend className="px-1 text-sm font-semibold text-fg-default">
            {t("section")} {index + 1}
          </legend>
          <Field label={t("sectionId")} htmlFor={`legal-section-id-${index}`} required>
            <Input
              id={`legal-section-id-${index}`}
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
          </Field>
          <Field label={t("documentTitle")} htmlFor={`legal-section-title-${index}`} required>
            <Input
              id={`legal-section-title-${index}`}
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
          </Field>
          <Field label={t("body")} htmlFor={`legal-body-${index}`} required>
            <Textarea
              id={`legal-body-${index}`}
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
          </Field>
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-status-error"
              disabled={sections.length <= 1}
              onClick={() => setSections(sections.filter((_, i) => i !== index))}
            >
              {t("removeSection")}
            </Button>
          </div>
        </fieldset>
      ))}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={sections.length >= 40}
          onClick={() =>
            setSections([
              ...sections,
              { id: `section-${sections.length + 1}`, title: "", body: "" },
            ])
          }
        >
          {t("addSection")}
        </Button>
      </div>
      <details
        data-testid="legal-draft-preview"
        className="rounded-control border-control border-status-warning-border bg-status-warning-bg p-card text-status-warning-fg"
      >
        <summary className="cursor-pointer font-semibold">{t("preview")}</summary>
        <div className="mt-4 flex flex-col gap-4">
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
