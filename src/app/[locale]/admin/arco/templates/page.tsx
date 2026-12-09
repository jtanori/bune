import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { PRIVACY_REQUEST_TYPES } from "@/modules/privacy/requests";
import { responseTemplatesFor } from "@/modules/privacy/response-templates";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { privacyTypeLabel } from "../privacy-labels";

export const dynamic = "force-dynamic";

interface AdminPrivacyTemplatesPageProps {
  params: Promise<{ locale: string }>;
}

export default async function AdminPrivacyTemplatesPage({
  params,
}: AdminPrivacyTemplatesPageProps) {
  const { locale } = await params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "privacy:manage")) redirect(`/${locale}/admin`);
  const t = await getTranslations({ locale, namespace: "Admin" });

  return (
    <AdminTemplate
      title={t("privacyTemplatesTitle")}
      description={t("privacyTemplatesSubtitle")}
      data-testid="admin-arco-templates"
      breadcrumbs={[
        { label: t("privacy"), href: `/${locale}/admin/arco` },
        { label: t("privacyTemplatesTitle") },
      ]}
    >
      <p className="text-sm">
        <Link className="underline" href={`/${locale}/admin/arco`}>
          {t("privacyTemplatesBack")}
        </Link>
      </p>

      {PRIVACY_REQUEST_TYPES.map((type) => (
        <AdminFormSection key={type} title={privacyTypeLabel(type, t)}>
          <div className="space-y-4">
            {responseTemplatesFor(type, locale).map((entry) => (
              <div key={entry.id} data-testid={`privacy-template-${entry.id}`}>
                <p className="text-sm font-semibold text-fg-default">{entry.title}</p>
                <pre className="mt-1 whitespace-pre-wrap rounded-control bg-surface-sunken p-3 text-sm text-fg-default">
                  {entry.body}
                </pre>
              </div>
            ))}
          </div>
        </AdminFormSection>
      ))}
    </AdminTemplate>
  );
}
