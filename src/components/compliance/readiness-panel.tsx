import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ComplianceReport } from "@/modules/compliance/report";
import { LEGAL_DOCUMENT_KEYS, LEGAL_IDENTITY_FIELDS } from "@/modules/compliance/types";

export async function ReadinessPanel({
  report,
  locale,
}: {
  report: ComplianceReport;
  locale: string;
}) {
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
  const base = `/${locale}/admin/settings/legal`;
  return (
    <section data-testid="legal-readiness" className="space-y-5">
      <h2 className="text-xl font-bold">{t("readiness")}</h2>
      <p className="rounded-lg border bg-white p-4" data-testid="legal-release-status">
        {report.ready ? t("ready") : report.canRelease ? t("demoWarning") : t("blocked")}
      </p>
      <p className="text-sm text-zinc-600">{t("readinessHint")}</p>
      <ul className="divide-y rounded-lg border bg-white">
        {report.checks.map((check) => {
          const [documentLocale, name] = check.check.split("/");
          const key = LEGAL_DOCUMENT_KEYS.find((candidate) =>
            ["publication", "identity", "tokens", "copy"].some(
              (suffix) => name === `legal-${candidate}-${suffix}`,
            ),
          );
          const fields = LEGAL_IDENTITY_FIELDS.filter((field) => check.detail.includes(field));
          const edit = key
            ? `${base}?tab=documents&key=${key}&documentLocale=${documentLocale}`
            : name === "legal-packs" || name === "legal-settings" || name === "legal-mode"
              ? `${base}?tab=jurisdiction`
              : `${base}?tab=identity`;
          return (
            <li
              key={check.check}
              className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm"
            >
              <div>
                <code>{check.check}</code>
                <p className="mt-1 text-zinc-600">{check.detail}</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {fields.map((field) => (
                    <Link className="underline" key={field} href={`${base}?tab=identity#${field}`}>
                      {fieldLabels[field]}
                    </Link>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={
                    check.status === "pass"
                      ? "text-emerald-700"
                      : check.severity === "block"
                        ? "font-bold text-red-700"
                        : "text-amber-800"
                  }
                >
                  {check.severity.toUpperCase()} · {check.status.toUpperCase()}
                </span>
                <Link href={edit} className="underline">
                  {t("edit")}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
