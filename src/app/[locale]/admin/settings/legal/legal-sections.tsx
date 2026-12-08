import Link from "next/link";
import type { LegalIdentity, LegalLocale } from "@/modules/compliance/types";
import { LEGAL_IDENTITY_FIELDS } from "@/modules/compliance/types";
import { MX_REQUIRED_FIELDS } from "@/modules/compliance/packs/mx";
import {
  archiveLegalDocumentAction,
  publishLegalDocumentAction,
  restoreLegalDocumentAction,
  saveLegalIdentityAction,
  saveLegalJurisdictionAction,
} from "@/app/actions/legal";
import type { LegalActionState } from "@/app/actions/legal";
import { DocumentEditor } from "@/components/compliance/document-editor";
import { LegalActionForm } from "@/components/compliance/legal-action-form";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { Alert } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

/**
 * Legal editor sections extracted from the route (ISS-203 AC-07).
 *
 * The route keeps `legal:manage`, the editor read, the tab resolution, and the
 * history lookup. These components render the three form tabs; every string —
 * including the statutory identity field labels — arrives translated, and the
 * document editor is the same one the public preview uses.
 */

type IdentityValues = Partial<Record<(typeof LEGAL_IDENTITY_FIELDS)[number], string | null>>;

type LegalFormAction = (previous: LegalActionState, form: FormData) => Promise<LegalActionState>;

export interface LegalFieldLabels {
  legalName: string;
  tradeName: string;
  taxId: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phone: string;
  contactEmail: string;
  privacyEmail: string;
  arcoEmail: string;
  website: string;
  consumerAuthority: string;
  consumerAuthorityUrl: string;
}

export function LegalIdentitySection({
  settings,
  required,
  fieldLabels,
  formKey,
  labels,
}: {
  settings: IdentityValues & { revision: number };
  required: readonly string[];
  fieldLabels: LegalFieldLabels;
  formKey: number;
  labels: { identity: string; save: string };
}) {
  return (
    <AdminFormSection title={labels.identity} className="max-w-content">
      <LegalActionForm
        key={formKey}
        action={saveLegalIdentityAction}
        label={labels.save}
        testId="legal-identity-form"
      >
        <input type="hidden" name="expectedRevision" value={settings.revision} />
        <div className="grid gap-4 sm:grid-cols-2">
          {LEGAL_IDENTITY_FIELDS.map((field) => (
            <Field
              key={field}
              label={fieldLabels[field]}
              required={required.includes(field)}
              htmlFor={field}
            >
              <Input
                id={field}
                name={field}
                defaultValue={settings[field] ?? ""}
                required={required.includes(field)}
                maxLength={field === "website" || field === "consumerAuthorityUrl" ? 2048 : 500}
                type={
                  field.endsWith("Email")
                    ? "email"
                    : field === "website" || field === "consumerAuthorityUrl"
                      ? "url"
                      : field === "phone"
                        ? "tel"
                        : "text"
                }
              />
            </Field>
          ))}
        </div>
      </LegalActionForm>
    </AdminFormSection>
  );
}

export function LegalJurisdictionSection({
  settings,
  fieldLabels,
  base,
  formKey,
  labels,
}: {
  settings: { jurisdictionPacks: string[]; complianceMode: string; revision: number };
  fieldLabels: LegalFieldLabels;
  base: string;
  formKey: number;
  labels: {
    jurisdiction: string;
    baseAlways: string;
    mexico: string;
    packHint: string;
    mode: string;
    demo: string;
    live: string;
    modeHint: string;
    mxRequirements: string;
    save: string;
  };
}) {
  return (
    <AdminFormSection title={labels.jurisdiction} className="max-w-content">
      <LegalActionForm
        key={formKey}
        action={saveLegalJurisdictionAction}
        label={labels.save}
        testId="legal-jurisdiction-form"
      >
        <input type="hidden" name="expectedRevision" value={settings.revision} />
        <span className="flex items-center gap-2">
          <Checkbox checked disabled readOnly aria-label={labels.baseAlways} />
          <span>{labels.baseAlways}</span>
        </span>
        <div className="flex items-center gap-2">
          <Checkbox
            id="jurisdiction-mx"
            name="mx"
            defaultChecked={settings.jurisdictionPacks.includes("mx")}
          />
          <Label htmlFor="jurisdiction-mx">{labels.mexico}</Label>
        </div>
        <p className="text-sm text-fg-muted">{labels.packHint}</p>
        <Field label={labels.mode}>
          <Select name="complianceMode" defaultValue={settings.complianceMode}>
            <option value="demo">{labels.demo}</option>
            <option value="live">{labels.live}</option>
          </Select>
        </Field>
        <Alert tone="warning" live="off">
          {labels.modeHint}
        </Alert>
      </LegalActionForm>
      <h3 className="font-semibold text-fg-default">{labels.mxRequirements}</h3>
      <ul className="list-inside list-disc text-sm">
        {MX_REQUIRED_FIELDS.map((field) => (
          <li key={field}>
            <Link
              className="text-fg-link underline underline-offset-2 hover:text-fg-link-hover"
              href={`${base}?tab=identity#${field}`}
            >
              {fieldLabels[field]}
            </Link>
          </li>
        ))}
      </ul>
    </AdminFormSection>
  );
}

export interface LegalDocumentView {
  id: string;
  pack: string;
  locale: string;
  documentKey: string;
  version: number;
  status: string;
  title: string;
  summary: string;
  sections: Array<{ id: string; title: string; body: string }>;
}

export interface LegalVersionView {
  id: string;
  version: number;
  status: string;
  title: string;
  summary: string;
  sections: Array<{ id: string; title: string; body: string }>;
  reviewedAt?: string | Date | null;
  createdAt: string | Date;
}

export function LegalDocumentsSection({
  documents,
  selected,
  history,
  identity,
  locale,
  base,
  labels,
}: {
  documents: readonly LegalDocumentView[];
  selected: LegalDocumentView | undefined;
  history: readonly LegalVersionView[];
  identity: LegalIdentity;
  locale: LegalLocale;
  base: string;
  labels: {
    documents: string;
    restoreHint: string;
    restore: string;
    publication: string;
    publishHint: string;
    publish: string;
    reviewAttestation: string;
    archiveHint: string;
    archive: string;
    confirmArchive: string;
    history: string;
    historyHint: string;
    noHistory: string;
  };
}) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[16rem_1fr]">
      <nav
        aria-label={labels.documents}
        className="flex flex-col gap-2 rounded-card border-control border-border-subtle bg-surface-card p-card"
      >
        {documents.map((document) => (
          <Link
            key={document.id}
            href={`${base}?tab=documents&document=${document.id}`}
            aria-current={selected?.id === document.id ? "page" : undefined}
            className={
              selected?.id === document.id
                ? "block rounded-control bg-surface-selected p-2 text-sm font-semibold text-fg-default"
                : "block rounded-control p-2 text-sm text-fg-muted hover:bg-surface-hover hover:text-fg-default"
            }
          >
            {document.pack} · {document.locale}
            <br />
            {document.documentKey} · v{document.version} · {document.status}
          </Link>
        ))}
      </nav>
      {selected ? (
        <AdminFormSection>
          <h2 className="text-lg font-semibold text-fg-default">
            {selected.pack}/{selected.documentKey}/{selected.locale}@{selected.version} ·{" "}
            {selected.status}
          </h2>
          {selected.status === "archived" ? (
            <div data-testid="legal-archived-content" className="flex flex-col gap-4">
              <p>{labels.restoreHint}</p>
              <LegalActionForm
                action={restoreLegalDocumentAction}
                label={labels.restore}
                testId="legal-restore-form"
              >
                <input type="hidden" name="documentId" value={selected.id} />
                <input type="hidden" name="expectedVersion" value={selected.version} />
              </LegalActionForm>
            </div>
          ) : (
            <DocumentEditor
              key={`${selected.id}-${selected.version}`}
              documentId={selected.id}
              version={selected.version}
              content={{
                title: selected.title,
                summary: selected.summary,
                sections: selected.sections,
              }}
              identity={identity}
              locale={locale}
            />
          )}
          <div className="border-t-control border-border-subtle pt-6">
            <h3 className="mb-3 font-semibold text-fg-default">{labels.publication}</h3>
            <p className="mb-4 text-sm text-fg-muted">{labels.publishHint}</p>
            {selected.status === "draft" ? (
              <LegalActionForm
                key={`publish-${selected.id}-${selected.version}`}
                action={publishLegalDocumentAction}
                label={labels.publish}
                testId="legal-publish-form"
              >
                <input type="hidden" name="documentId" value={selected.id} />
                <input type="hidden" name="expectedVersion" value={selected.version} />
                <div className="flex items-start gap-2 text-sm">
                  <Checkbox
                    id="legal-review-attestation"
                    name="reviewed"
                    required
                    className="mt-1"
                  />
                  <Label htmlFor="legal-review-attestation">{labels.reviewAttestation}</Label>
                </div>
              </LegalActionForm>
            ) : null}
          </div>
          {selected.status !== "archived" ? (
            <div className="border-t-control border-border-subtle pt-6">
              <Alert tone="danger" live="off" className="mb-4">
                {labels.archiveHint}
              </Alert>
              <LegalActionForm
                key={`archive-${selected.id}-${selected.version}`}
                action={archiveLegalDocumentAction}
                label={labels.archive}
                testId="legal-archive-form"
              >
                <input type="hidden" name="documentId" value={selected.id} />
                <input type="hidden" name="expectedVersion" value={selected.version} />
                <div className="flex items-center gap-2 text-sm">
                  <Checkbox id="legal-confirm-archive" required />
                  <Label htmlFor="legal-confirm-archive">{labels.confirmArchive}</Label>
                </div>
              </LegalActionForm>
            </div>
          ) : null}
          <section
            data-testid="legal-version-history"
            className="space-y-3 border-t-control border-border-subtle pt-6"
          >
            <h3 className="font-semibold text-fg-default">{labels.history}</h3>
            <p className="text-sm text-fg-muted">{labels.historyHint}</p>
            {!history.length ? <p className="text-sm">{labels.noHistory}</p> : null}
            {history.map((version) => (
              <details
                key={version.id}
                className="rounded-control border-control border-border-subtle p-3"
              >
                <summary className="cursor-pointer text-sm">
                  v{version.version} · {version.status} ·{" "}
                  {new Date(version.reviewedAt ?? version.createdAt).toISOString()}
                </summary>
                <div className="mt-3 flex flex-col gap-3">
                  <h4 className="font-bold">{version.title}</h4>
                  <p>{version.summary}</p>
                  {version.sections.map((section) => (
                    <section key={section.id}>
                      <h5 className="font-semibold">{section.title}</h5>
                      <p className="whitespace-pre-wrap">{section.body}</p>
                    </section>
                  ))}
                </div>
              </details>
            ))}
          </section>
        </AdminFormSection>
      ) : null}
    </div>
  );
}

export type { LegalFormAction };
