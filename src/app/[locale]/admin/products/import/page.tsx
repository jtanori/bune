import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { CatalogImportWizard } from "@/components/catalog/catalog-import-wizard";

export default async function ImportProductsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const user = await getCurrentUser();
  if (!user || !can(user.role, "catalog:manage")) {
    redirect(`/${locale}/login`);
  }
  const t = await getTranslations({ locale, namespace: "Admin" });

  return (
    <AdminTemplate title={t("importProducts")} description={t("importSubtitle")}>
      <CatalogImportWizard />
    </AdminTemplate>
  );
}
