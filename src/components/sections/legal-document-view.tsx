import React from "react";
import { needsDraftBanner } from "@/modules/compliance/bundle";
import { interpolateLegalDocument } from "@/modules/compliance/interpolate";
import { legalVersionId } from "@/modules/compliance/versions";
import type { LegalBundle, LegalDocumentKey } from "@/modules/compliance/types";
import { CommerceScreen } from "@/themes/screen-registry";
import { LegalPageLayout } from "./legal-page-layout";

export interface LegalLabels {
  lastUpdated: string;
  onThisPage: string;
  version: string;
  draftNotice: string;
  draftExplanation: string;
  integrityNotice?: string;
  integrityExplanation?: string;
}

/** Plain React text rendering escapes all DB content; no HTML/MDX evaluation. */
export function LegalDocumentView({
  bundle,
  documentKey,
  labels,
  children,
}: {
  bundle: LegalBundle;
  documentKey: LegalDocumentKey;
  labels: LegalLabels;
  children?: React.ReactNode;
}) {
  const original = bundle.documents[documentKey];
  const { document } = interpolateLegalDocument(original, bundle.identity);
  const content = (
    <LegalPageLayout
      title={document.title}
      subtitle={document.summary}
      lastUpdatedLabel={labels.lastUpdated}
      lastUpdated={document.updatedAt}
      versionLabel={labels.version}
      version={legalVersionId(document)}
      onThisPageLabel={labels.onThisPage}
      sections={document.sections}
    >
      {children}
    </LegalPageLayout>
  );
  const screen =
    documentKey === "privacy" ? "PrivacyScreen" : documentKey === "terms" ? "TermsScreen" : null;
  return (
    <div
      data-testid="legal-document"
      data-legal-key={documentKey}
      data-legal-pack={document.pack}
      data-legal-source={document.source}
    >
      {needsDraftBanner(bundle, original) && (
        // Deliberately outside the replaceable screen: a theme cannot omit the warning.
        <aside
          role="note"
          data-testid="legal-draft-banner"
          className="mx-auto mt-8 max-w-5xl rounded-lg border-2 border-status-warning bg-status-warning-bg p-5 text-status-warning-fg"
        >
          <p className="font-bold">
            {original.publicationMismatch
              ? (labels.integrityNotice ?? labels.draftNotice)
              : labels.draftNotice}
          </p>
          <p className="mt-1 text-sm">
            {original.publicationMismatch
              ? (labels.integrityExplanation ?? labels.draftExplanation)
              : labels.draftExplanation}
          </p>
        </aside>
      )}
      {screen ? (
        <CommerceScreen
          name={screen}
          props={{
            locale: bundle.locale,
            title: document.title,
            description: document.summary,
            children: content,
          }}
          fallback={content}
        />
      ) : (
        content
      )}
    </div>
  );
}
