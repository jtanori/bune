import { notFound } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { readComplianceReport } from "@/modules/compliance/repository";
import { getTranslations } from "next-intl/server";
import { ReadinessPanel } from "@/components/compliance/readiness-panel";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";

export const dynamic = "force-dynamic";

export default async function CompliancePage({ params }: { params: Promise<{ locale: string }> }) {
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "legal:manage")) notFound();
  const { locale } = await params;
  const report = await readComplianceReport();
  const t = await getTranslations({ locale, namespace: "LegalAdmin" });
  return (
    <AdminTemplate
      title={t("readiness")}
      description={t("readinessHint")}
      data-testid="admin-compliance"
    >
      <ReadinessPanel report={report} locale={locale} heading={false} />
    </AdminTemplate>
  );
}
