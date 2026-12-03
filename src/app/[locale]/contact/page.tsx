import { getTranslations } from "next-intl/server";
import { ContactContent } from "@/components/sections/contact-content";
import { CommerceScreen } from "@/themes/screen-registry";
import { toInstitutionalScreenProps } from "@/themes/screen-props";

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Pages" });

  const content = <ContactContent />;

  return (
    <CommerceScreen
      name="ContactScreen"
      props={toInstitutionalScreenProps({
        locale,
        title: t("contactTitle"),
        description: t("contactSubtitle"),
      })}
      fallback={content}
    />
  );
}
