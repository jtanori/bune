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

export const dynamic = "force-dynamic";
const inputClass = "mt-1 block w-full rounded-lg border border-zinc-300 bg-white p-2.5 text-sm";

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
    <div className="space-y-6" data-testid="legal-editor">
      <header>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="mt-2 max-w-3xl text-sm text-zinc-600">{t("intro")}</p>
      </header>
      <nav aria-label={t("tabs")} className="flex flex-wrap gap-2 border-b pb-4">
        {tabs.map((name) => (
          <Link
            key={name}
            href={`${base}?tab=${name}`}
            aria-current={tab === name ? "page" : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === name ? "bg-zinc-900 text-white" : "border bg-white"}`}
          >
            {t(name)}
          </Link>
        ))}
      </nav>
      {!settings ? (
        <div className="rounded-xl border bg-white p-6">
          <p className="mb-4">{t("initializeHint")}</p>
          <LegalActionForm
            action={initializeLegalAction}
            label={t("initialize")}
            testId="legal-initialize-form"
          />
        </div>
      ) : (
        <>
          {tab === "identity" && (
            <section className="max-w-3xl rounded-xl border bg-white p-6">
              <h2 className="mb-4 text-xl font-semibold">{t("identity")}</h2>
              <LegalActionForm
                key={settings.revision}
                action={saveLegalIdentityAction}
                label={t("saveIdentity")}
                testId="legal-identity-form"
              >
                <input type="hidden" name="expectedRevision" value={settings.revision} />
                <div className="grid gap-4 sm:grid-cols-2">
                  {LEGAL_IDENTITY_FIELDS.map((field) => (
                    <label className="block text-sm font-medium" key={field} htmlFor={field}>
                      {fieldLabels[field]}{" "}
                      {required.includes(field) && <span aria-hidden="true">*</span>}
                      <input
                        id={field}
                        name={field}
                        defaultValue={settings[field] ?? ""}
                        required={required.includes(field)}
                        maxLength={
                          field === "website" || field === "consumerAuthorityUrl" ? 2048 : 500
                        }
                        type={
                          field.endsWith("Email")
                            ? "email"
                            : field === "website" || field === "consumerAuthorityUrl"
                              ? "url"
                              : field === "phone"
                                ? "tel"
                                : "text"
                        }
                        className={inputClass}
                      />
                    </label>
                  ))}
                </div>
              </LegalActionForm>
            </section>
          )}
          {tab === "jurisdiction" && (
            <section className="max-w-3xl space-y-5 rounded-xl border bg-white p-6">
              <h2 className="text-xl font-semibold">{t("jurisdiction")}</h2>
              <LegalActionForm
                key={settings.revision}
                action={saveLegalJurisdictionAction}
                label={t("saveJurisdiction")}
                testId="legal-jurisdiction-form"
              >
                <input type="hidden" name="expectedRevision" value={settings.revision} />
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked disabled readOnly />
                  {t("baseAlways")}
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="mx"
                    defaultChecked={settings.jurisdictionPacks.includes("mx")}
                  />
                  {t("mexico")}
                </label>
                <p className="text-sm text-zinc-600">{t("packHint")}</p>
                <label className="block text-sm font-medium">
                  {t("mode")}
                  <select
                    name="complianceMode"
                    defaultValue={settings.complianceMode}
                    className={inputClass}
                  >
                    <option value="demo">{t("demo")}</option>
                    <option value="live">{t("live")}</option>
                  </select>
                </label>
                <p className="text-sm text-amber-800">{t("modeHint")}</p>
              </LegalActionForm>
              <h3 className="font-semibold">{t("mxRequirements")}</h3>
              <ul className="list-inside list-disc text-sm">
                {MX_REQUIRED_FIELDS.map((field) => (
                  <li key={field}>
                    <Link className="underline" href={`${base}?tab=identity#${field}`}>
                      {fieldLabels[field]}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {tab === "documents" && (
            <div className="grid items-start gap-6 lg:grid-cols-[16rem_1fr]">
              <nav aria-label={t("documents")} className="space-y-2 rounded-xl border bg-white p-4">
                {documents.map((document) => (
                  <Link
                    key={document.id}
                    href={`${base}?tab=documents&document=${document.id}`}
                    aria-current={selected?.id === document.id ? "page" : undefined}
                    className={`block rounded-lg p-2 text-sm ${selected?.id === document.id ? "bg-zinc-100 font-bold" : "hover:bg-zinc-50"}`}
                  >
                    {document.pack} · {document.locale}
                    <br />
                    {document.documentKey} · v{document.version} · {document.status}
                  </Link>
                ))}
              </nav>
              {selected && (
                <section className="space-y-6 rounded-xl border bg-white p-6">
                  <h2 className="text-lg font-semibold">
                    {selected.pack}/{selected.documentKey}/{selected.locale}@{selected.version} ·{" "}
                    {selected.status}
                  </h2>
                  {selected.status === "archived" ? (
                    <div data-testid="legal-archived-content" className="space-y-4">
                      <p>{t("restoreHint")}</p>
                      <LegalActionForm
                        action={restoreLegalDocumentAction}
                        label={t("restore")}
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
                      identity={resolveLegalIdentity(settings, {}, "live")}
                      locale={legalLocale(selected.locale)}
                    />
                  )}
                  <div className="border-t pt-6">
                    <h3 className="mb-3 font-semibold">{t("publication")}</h3>
                    <p className="mb-4 text-sm text-zinc-600">{t("publishHint")}</p>
                    {selected.status === "draft" && (
                      <LegalActionForm
                        key={`publish-${selected.id}-${selected.version}`}
                        action={publishLegalDocumentAction}
                        label={t("publish")}
                        testId="legal-publish-form"
                      >
                        <input type="hidden" name="documentId" value={selected.id} />
                        <input type="hidden" name="expectedVersion" value={selected.version} />
                        <label className="flex items-start gap-2 text-sm">
                          <input type="checkbox" name="reviewed" required className="mt-1" />
                          {t("reviewAttestation")}
                        </label>
                      </LegalActionForm>
                    )}
                  </div>
                  {selected.status !== "archived" && (
                    <div className="border-t pt-6">
                      <p className="mb-4 text-sm text-red-700">{t("archiveHint")}</p>
                      <LegalActionForm
                        key={`archive-${selected.id}-${selected.version}`}
                        action={archiveLegalDocumentAction}
                        label={t("archive")}
                        testId="legal-archive-form"
                      >
                        <input type="hidden" name="documentId" value={selected.id} />
                        <input type="hidden" name="expectedVersion" value={selected.version} />
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" required />
                          {t("confirmArchive")}
                        </label>
                      </LegalActionForm>
                    </div>
                  )}
                  <section data-testid="legal-version-history" className="space-y-3 border-t pt-6">
                    <h3 className="font-semibold">{t("history")}</h3>
                    <p className="text-sm text-zinc-600">{t("historyHint")}</p>
                    {!history.length && <p className="text-sm">{t("noHistory")}</p>}
                    {history.map((version) => (
                      <details key={version.id} className="rounded border p-3">
                        <summary className="cursor-pointer text-sm">
                          v{version.version} · {version.status} ·{" "}
                          {(version.reviewedAt ?? version.createdAt).toISOString()}
                        </summary>
                        <div className="mt-3 space-y-3">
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
                </section>
              )}
            </div>
          )}
          {tab === "readiness" && (
            <ReadinessPanel locale={locale} report={await readComplianceReport()} />
          )}
        </>
      )}
    </div>
  );
}
