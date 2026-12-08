import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ComplianceReport } from "@/modules/compliance/report";
import { LEGAL_DOCUMENT_KEYS, LEGAL_IDENTITY_FIELDS } from "@/modules/compliance/types";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

export async function ReadinessPanel({
  report,
  locale,
  heading = true,
}: {
  report: ComplianceReport;
  locale: string;
  /** `false` when the surrounding page already renders the section title. */
  heading?: boolean;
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
    <AdminFormSection
      title={heading ? t("readiness") : undefined}
      description={t("readinessHint")}
      data-testid="legal-readiness"
    >
      <span className="block" data-testid="legal-release-status">
        <Alert
          tone={report.ready ? "success" : report.canRelease ? "warning" : "danger"}
          live="off"
        >
          {report.ready ? t("ready") : report.canRelease ? t("demoWarning") : t("blocked")}
        </Alert>
      </span>
      <ul className="divide-y divide-border-subtle rounded-card border-control border-border-subtle">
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
              className="flex flex-wrap items-start justify-between gap-3 p-card text-sm"
            >
              <div>
                <code>{check.check}</code>
                <p className="mt-1 text-fg-muted">{check.detail}</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {fields.map((field) => (
                    <Link
                      className="text-fg-link underline underline-offset-2 hover:text-fg-link-hover"
                      key={field}
                      href={`${base}?tab=identity#${field}`}
                    >
                      {fieldLabels[field]}
                    </Link>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Badge
                  tone={
                    check.status === "pass"
                      ? "success"
                      : check.severity === "block"
                        ? "danger"
                        : "warning"
                  }
                  size="sm"
                >
                  {check.severity.toUpperCase()} · {check.status.toUpperCase()}
                </Badge>
                <Link
                  href={edit}
                  className="text-fg-link underline underline-offset-2 hover:text-fg-link-hover"
                >
                  {t("edit")}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </AdminFormSection>
  );
}
