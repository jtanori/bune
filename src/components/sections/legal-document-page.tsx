import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getLegalBundle } from "@/config/legal";
import type { LegalDocumentKey } from "@/modules/compliance/types";
import { CookiePreferencesButton } from "@/components/consent/cookie-preferences-button";
import { Button } from "@/components/ui/button";
import { LegalDocumentView } from "./legal-document-view";

export async function LegalDocumentPage({
  locale,
  documentKey,
}: {
  locale: string;
  documentKey: LegalDocumentKey;
}) {
  const [bundle, t] = await Promise.all([
    getLegalBundle(locale),
    getTranslations({ locale, namespace: "Legal" }),
  ]);
  return (
    <LegalDocumentView
      bundle={bundle}
      documentKey={documentKey}
      labels={{
        lastUpdated: t("lastUpdated"),
        onThisPage: t("onThisPage"),
        version: t("version"),
        draftNotice: t("draftNotice"),
        draftExplanation: t("draftExplanation"),
        integrityNotice: t("integrityNotice"),
        integrityExplanation: t("integrityExplanation"),
      }}
    >
      {documentKey === "privacy" && (
        <section
          className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface-muted p-card-padding"
          data-testid="privacy-rights-links"
        >
          <h2 className="text-lg font-semibold text-fg-default">{t("rightsTitle")}</h2>
          <p className="text-sm text-fg-muted">{t("rightsBody")}</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="primary" size="sm">
              <Link href={`/${locale}/account?tab=security`}>{t("rightsManage")}</Link>
            </Button>
            {bundle.identity.arcoEmail ? (
              <Button asChild variant="outline" size="sm">
                <a href={`mailto:${bundle.identity.arcoEmail}`}>{t("rightsContact")}</a>
              </Button>
            ) : null}
          </div>
        </section>
      )}
      {documentKey === "cookies" && <CookiePreferencesButton />}
    </LegalDocumentView>
  );
}
