import { notFound } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { readComplianceReport } from "@/modules/compliance/repository";
import { ReadinessPanel } from "@/components/compliance/readiness-panel";

export const dynamic = "force-dynamic";

export default async function CompliancePage({ params }: { params: Promise<{ locale: string }> }) {
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "legal:manage")) notFound();
  const { locale } = await params;
  const report = await readComplianceReport();
  return <ReadinessPanel report={report} locale={locale} />;
}
