import { getTranslations } from "next-intl/server";
import { AdminStateRegion } from "@/components/surfaces/admin/admin-state";

// Next streams this boundary while an admin route's authorized query is pending.
export default async function AdminLoading() {
  const t = await getTranslations("Admin");
  return <AdminStateRegion state="loading" labels={{ loading: t("listLoading") }} />;
}
