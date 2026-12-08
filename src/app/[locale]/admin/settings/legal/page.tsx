import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { readLegalEditor } from "@/modules/compliance/editor";
import { readComplianceReport } from "@/modules/compliance/repository";
import { resolveLegalIdentity } from "@/modules/compliance/identity";
import { enabledLegalPacks, getDefaultLegalDocument } from "@/modules/compliance/registry";
import {
  LEGAL_DOCUMENT_KEYS,
  LEGAL_IDENTITY_FIELDS,
  legalLocale,
} from "@/modules/compliance/types";
import { MX_REQUIRED_FIELDS } from "@/modules/compliance/packs/mx";
import {
  archiveLegalDocumentAction,
  initializeLegalAction,
  publishLegalDocumentAction,
  restoreLegalDocumentAction,
  saveLegalIdentityAction,
  saveLegalJurisdictionAction,
} from "@/app/actions/legal";
import { LegalActionForm } from "@/components/compliance/legal-action-form";
import { DocumentEditor } from "@/components/compliance/document-editor";
import { ReadinessPanel } from "@/components/compliance/readiness-panel";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { Alert } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  LegalDocumentsSection,
  LegalIdentitySection,
  LegalJurisdictionSection,
} from "./legal-sections";

export const dynamic = "force-dynamic";

export default async function LegalSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string; document?: string; key?: string; documentLocale?: string }>;
}) {
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "legal:manage")) notFound();
  const { locale } = await params;
  const query = await searchParams;
  const tabs = ["identity", "jurisdiction", "documents", "readiness"] as const;
  const tab = tabs.find((value) => value === query.tab) ?? "identity";
  const t = await getTranslations({ locale, namespace: "LegalAdmin" });
  const fieldLabels = {
    legalName: t("fields.legalName"),
    tradeName: t("fields.tradeName"),
    taxId: t("fields.taxId"),
    addressLine1: t("fields.addressLine1"),
    addressLine2: t("fields.addressLine2"),
    city: t("fields.city"),
    state: t("fields.state"),
    postalCode: t("fields.postalCode"),
    country: t("fields.country"),
    phone: t("fields.phone"),
    contactEmail: t("fields.contactEmail"),
    privacyEmail: t("fields.privacyEmail"),
    arcoEmail: t("fields.arcoEmail"),
    website: t("fields.website"),
    consumerAuthority: t("fields.consumerAuthority"),
    consumerAuthorityUrl: t("fields.consumerAuthorityUrl"),
  };
  const documentId = z.string().uuid().safeParse(query.document);
  const editor = await readLegalEditor(actor, documentId.success ? documentId.data : undefined);
  const { settings, documents } = editor;
  const base = `/${locale}/admin/settings/legal`;
  const required = enabledLegalPacks(settings?.jurisdictionPacks ?? []).flatMap(
    (pack) => pack.requiredIdentityFields,
  );
  const primaryLocale = settings?.jurisdictionPacks.includes("mx") ? "es-MX" : locale;
  const targetKey = LEGAL_DOCUMENT_KEYS.find((key) => key === query.key) ?? "privacy";
  const targetLocale =
    query.documentLocale === "en" || query.documentLocale === "es-MX"
      ? query.documentLocale
      : primaryLocale;
  // Resolve the pack per key, just like public pages: MX does not override
  // shipping/accessibility, whose readiness links must still open base copy.
  const targetPack = getDefaultLegalDocument(
    targetKey,
    targetLocale,
    settings?.jurisdictionPacks ?? [],
  ).pack;
  const selected =
    documents.find((document) => document.id === query.document) ??
    documents.find(
      (document) =>
        document.documentKey === targetKey &&
        document.locale === targetLocale &&
        document.pack === targetPack,
    ) ??
    documents[0];
  const history =
    selected && selected.id !== query.document
      ? (await readLegalEditor(actor, selected.id)).history
      : editor.history;

  return (
    <AdminTemplate
      title={t("title")}
      description={t("intro")}
      data-testid="legal-editor"
      toolbar={
        <AdminTabNav
          label={t("tabs")}
          items={tabs.map((name) => ({
            id: name,
            label: t(name),
            href: `${base}?tab=${name}`,
            current: tab === name,
          }))}
        />
      }
    >
      {!settings ? (
        <AdminFormSection>
          <p>{t("initializeHint")}</p>
          <LegalActionForm
            action={initializeLegalAction}
            label={t("initialize")}
            testId="legal-initialize-form"
          />
        </AdminFormSection>
      ) : (
        <>
          {tab === "identity" && (
            <LegalIdentitySection
              settings={settings}
              required={required}
              fieldLabels={fieldLabels}
              formKey={settings.revision}
              labels={{ identity: t("identity"), save: t("saveIdentity") }}
            />
          )}
          {tab === "jurisdiction" && (
            <LegalJurisdictionSection
              settings={settings}
              fieldLabels={fieldLabels}
              base={base}
              formKey={settings.revision}
              labels={{
                jurisdiction: t("jurisdiction"),
                baseAlways: t("baseAlways"),
                mexico: t("mexico"),
                packHint: t("packHint"),
                mode: t("mode"),
                demo: t("demo"),
                live: t("live"),
                modeHint: t("modeHint"),
                mxRequirements: t("mxRequirements"),
                save: t("saveJurisdiction"),
              }}
            />
          )}
          {tab === "documents" && (
            <LegalDocumentsSection
              documents={documents}
              selected={selected}
              history={history}
              identity={resolveLegalIdentity(settings, {}, "live")}
              locale={legalLocale(selected?.locale ?? "en")}
              base={base}
              labels={{
                documents: t("documents"),
                restoreHint: t("restoreHint"),
                restore: t("restore"),
                publication: t("publication"),
                publishHint: t("publishHint"),
                publish: t("publish"),
                reviewAttestation: t("reviewAttestation"),
                archiveHint: t("archiveHint"),
                archive: t("archive"),
                confirmArchive: t("confirmArchive"),
                history: t("history"),
                historyHint: t("historyHint"),
                noHistory: t("noHistory"),
              }}
            />
          )}
          {tab === "readiness" && (
            <ReadinessPanel locale={locale} report={await readComplianceReport()} />
          )}
        </>
      )}
    </AdminTemplate>
  );
}
