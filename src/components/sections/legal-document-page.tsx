import "server-only";
import { getTranslations } from "next-intl/server";
import { getLegalBundle } from "@/config/legal";
import type { LegalDocumentKey } from "@/modules/compliance/types";
import { CookiePreferencesButton } from "@/components/consent/cookie-preferences-button";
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
      {documentKey === "cookies" && <CookiePreferencesButton />}
    </LegalDocumentView>
  );
}
